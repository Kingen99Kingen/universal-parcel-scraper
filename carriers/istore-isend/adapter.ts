import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, RateLimitedError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded } from '../../core/transport/boundedFetch.js';
import { userAgentOf } from '../../core/transport/userAgent.js';
import { courierNumber, ISTORE_ISEND_MAX_BYTES, ISTORE_ISEND_SERVICE, istoreIsendOrders, normalizeIstoreIsendNumber, parseIstoreIsend, PROVIDER } from './parser.js';

const CHALLENGE = /_cf_chl_opt|cf-turnstile|<title>\s*(?:Just a moment|Attention Required|Access Denied)|verify (?:that )?you are human/i;
// The service's answer when it holds no courier file for the number: PHP's warning about the file, then `false`.
const NO_COURIER_FILE = /^(?:\s*<br \/>\s*<b>Warning<\/b>:[\s\S]*?<br \/>)?\s*false\s*$/;

export class IstoreIsendTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; userAgent?: string; recorder?: StepRecorder } = {}) {}

  private async ask(query: Record<string, string>, signal: AbortSignal, timeoutMs: number): Promise<string> {
    const { response, bytes } = await fetchBounded(`${ISTORE_ISEND_SERVICE}?${new URLSearchParams(query).toString()}`, { signal, headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01', 'User-Agent': userAgentOf(this.options.userAgent),
      Referer: 'https://istoreisend.com/tracking-page/', 'X-Requested-With': 'XMLHttpRequest',
    } }, { provider: PROVIDER, fetcher: this.options.fetcher, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: ISTORE_ISEND_MAX_BYTES,
      redirect: 'manual', allowHttpStatuses: [301, 302, 303, 307, 308, 403, 404, 410, 429] });
    signal.throwIfAborted();
    const text = decodeText(bytes).replace(/^\uFEFF/, '');
    if (response.status === 429) throw new RateLimitedError(PROVIDER);
    if (response.status === 403 || CHALLENGE.test(text.slice(0, 64_000))) throw new ChallengeError(PROVIDER, 'iStore iSend refused the lookup', { status: response.status });
    if (response.status !== 200) throw new TransportError(PROVIDER, 'iStore iSend tracking is unavailable', { status: response.status });
    return text;
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const number = normalizeIstoreIsendNumber(raw);
    const read = async (signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> => {
      const started = Date.now();
      const orders = json(await this.ask({ get_general_info: '1', ordernumber: number }, signal, timeoutMs / 2));
      // The page asks for the courier's scans under the number of the order's last record.
      const courier = courierNumber(istoreIsendOrders(orders, number).at(-1)!, number);
      if (!courier) return parseIstoreIsend(orders, number);
      const reply = await this.ask({ get_tracking_info: '1', trackingcode: courier }, signal, timeoutMs - (Date.now() - started));
      return parseIstoreIsend(orders, number, NO_COURIER_FILE.test(reply) ? null : json(reply));
    };
    return runSteps({ carrier: 'istore-isend', budgetMs: context.budgetMs ?? 20_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => read(signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => read(signal, remainingMs)),
    ]);
  }
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new SchemaError(PROVIDER, 'iStore iSend returned a reply that is not JSON', { cause });
  }
}

export const adapter: AdapterFactory = environment => {
  const tracker = new IstoreIsendTracker({ fetcher: environment.fetcher, userAgent: environment.userAgent, recorder: environment.recorder });
  return { id: 'istore-isend', recordsSteps: true, steps: ['direct', 'retry'], track: (input, context) => tracker.fetch(input.number, context) };
};
