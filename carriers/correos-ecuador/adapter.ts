import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import {
  CORREOS_ECUADOR_MAX_BYTES, correosEcuadorEndpoint, correosEcuadorReply, isCorreosEcuadorBlocked, normalizeCorreosEcuadorNumber,
  parseCorreosEcuador, PROVIDER,
} from './parser.js';

export { CORREOS_ECUADOR_TRACKING, correosEcuadorEndpoint } from './parser.js';

const REDIRECTS = [301, 302, 303, 307, 308];
const DEFAULT_BUDGET_MS = 20_000;

export class CorreosEcuadorTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = normalizeCorreosEcuadorNumber(raw);
    // One attempt asks the public route the tracking page reads, as the page
    // does; no cookie, token or CAPTCHA is needed.
    const attempt = async (signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> => {
      const { response, bytes } = await fetchBounded(correosEcuadorEndpoint(number), { method: 'GET', signal, headers: {
        Accept: 'application/json', 'Accept-Language': 'es-EC,es;q=0.9', 'User-Agent': userAgentOf(this.options.userAgent),
      } }, { provider: PROVIDER, timeoutMs, maxBytes: CORREOS_ECUADOR_MAX_BYTES, redirect: 'manual', fetcher: this.options.fetcher,
        allowHttpStatuses: [...REDIRECTS, 403, 404, 410, 503] });
      const text = decodeText(bytes);
      if (response.status === 403 || response.status === 503) {
        if (isCorreosEcuadorBlocked(text)) throw new ChallengeError(PROVIDER, 'Servicios Postales del Ecuador answered with a block page', { status: response.status });
        if (response.status === 403) throw new ChallengeError(PROVIDER, 'Servicios Postales del Ecuador refused the lookup', { status: 403 });
      }
      // The route answers a known and an unknown code alike with HTTP 200; a redirect or a 404 is a moved route.
      if (response.status !== 200) throw new TransportError(PROVIDER, 'Servicios Postales del Ecuador tracking is unavailable', { status: response.status });
      return parseCorreosEcuador(correosEcuadorReply(text), number);
    };
    // An attempt that fails to reach the tracker, or hangs, gets one more: the
    // first gets half of the budget, so the retry fits in the rest. An HTTP
    // status, a rate limit included, is never sent again.
    return runSteps({ carrier: 'correos-ecuador', budgetMs: context.budgetMs ?? DEFAULT_BUDGET_MS, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => attempt(signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => attempt(signal, remainingMs)),
    ]);
  }
}

// No recognition: no detection rule offers Servicios Postales del Ecuador for
// a number, so preflight never asks it.
export const adapter: AdapterFactory = (environment) => {
  const tracker = new CorreosEcuadorTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'correos-ecuador', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
  };
};
