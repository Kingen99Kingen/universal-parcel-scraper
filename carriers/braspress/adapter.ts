import makeFetchCookie from 'fetch-cookie';
import { CookieJar } from 'tough-cookie';
import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded } from '../../core/transport/boundedFetch.js';
import { sendsThrough } from '../../core/transport/transportOf.js';
import { userAgentOf } from '../../core/transport/userAgent.js';
import { BRASPRESS_MAX_BYTES, normalizeBraspressCpf, parseBraspress, PROVIDER } from './parser.js';

/**
 * Braspress's tracker, which its site's "Rastreie sua encomenda" form opens in a
 * frame: the frame's page for the CPF typed in, which sends the browser on to
 * the search of the same CPF.
 */
export const BRASPRESS_TRACKER = 'https://blue.braspress.com/w/tracking/';
const SITE = 'https://www.braspress.com/';
const REDIRECTS = [301, 302, 303, 307, 308];
// A missing route is not a missing shipment: the search answers an unknown CPF with a notice.
const GONE = [404, 405, 410];
// The frame's page answers at once; the search can take half a minute.
const FRAME_MS = 15_000;
const SEARCH_MS = 45_000;

/** The frame's page (`route` empty) or the search, for one CPF alone, without an order or invoice number. */
export function braspressTrackerUrl(route: '' | 'find', cpf: string): string {
  return `${BRASPRESS_TRACKER}${route}?${new URLSearchParams({ cpfCnpj: cpf, pedidoNf: '' })}`;
}

export class BraspressTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  private async get(url: string, referer: string, fetcher: typeof fetch, userAgent: string, signal: AbortSignal, timeoutMs: number): Promise<string> {
    const { response, bytes } = await fetchBounded(url, { method: 'GET', signal, headers: {
      Accept: 'text/html,application/xhtml+xml', 'User-Agent': userAgent, Referer: referer,
    } }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: BRASPRESS_MAX_BYTES,
      redirect: 'manual', fetcher, allowHttpStatuses: [...REDIRECTS, ...GONE, 403] });
    signal.throwIfAborted();
    if (response.status === 403) throw new ChallengeError(PROVIDER, 'Braspress refused the lookup', { status: 403 });
    if (REDIRECTS.includes(response.status) || GONE.includes(response.status)) {
      throw new TransportError(PROVIDER, 'Braspress tracking lookup is unavailable', { status: response.status });
    }
    return decodeText(bytes).replace(/^\uFEFF/, '');
  }

  /**
   * The frame's page, which opens the session and names the search it sends the
   * browser to, then that search. A search for another CPF, or none, is not followed.
   * `cpf` is eleven digits, checked or not: Braspress's own check answers one
   * whose check digits are wrong, as a control does.
   */
  async search(cpf: string, signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> {
    const deadline = performance.now() + timeoutMs;
    const jar = new CookieJar(), userAgent = userAgentOf(this.options.userAgent);
    const fetcher = sendsThrough(makeFetchCookie(this.options.fetcher ?? fetch, jar), this.options.fetcher);
    try {
      const frameUrl = braspressTrackerUrl('', cpf);
      const frame = await this.get(frameUrl, SITE, fetcher, userAgent, signal, Math.min(FRAME_MS, timeoutMs));
      const search = /window\.location\.href\s*=\s*"([^"]{1,200})"/.exec(frame)?.[1];
      if (!search) return parseBraspress(frame);
      const searchUrl = braspressTrackerUrl('find', cpf);
      if (new URL(search, BRASPRESS_TRACKER).href !== searchUrl) throw new SchemaError(PROVIDER, 'Braspress sent the lookup to another search');
      const left = Math.min(SEARCH_MS, deadline - performance.now());
      if (left <= 1) throw new TransportError(PROVIDER, 'Braspress tracking lookup ran out of time');
      return parseBraspress(await this.get(searchUrl, frameUrl, fetcher, userAgent, signal, left));
    } finally { await jar.removeAllCookies(); }
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const cpf = normalizeBraspressCpf(raw);
    // A lookup that fails to reach the tracker, or hangs, gets one more try in what is left.
    return runSteps({ carrier: 'braspress', budgetMs: context.budgetMs ?? 60_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => this.search(cpf, signal, firstAttemptMs(remainingMs, FRAME_MS + SEARCH_MS)) },
      networkRetryStep(({ signal, remainingMs }) => this.search(cpf, signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new BraspressTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return { id: 'braspress', recordsSteps: true, steps: ['direct', 'retry'], track: (input, context) => tracker.fetch(input.number, context) };
};
