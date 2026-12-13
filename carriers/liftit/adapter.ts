import { accepted, recognizeFromLookup, type AdapterFactory, type TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, NotFoundError, RateLimitedError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { isLiftitNotFound, LIFTIT_MAX_BYTES, normalizeLiftitNumber, parseLiftitReply, PROVIDER } from './parser.js';

/** Liftit's tracker, over HTTPS. */
export const PAGE = 'https://lms-tracking.liftit.co/';
export const API = 'https://orders-domain.liftit.co/api/v2/tracking';

/** The tracking page's search for a code, which needs no CAPTCHA, unlike its search by a shop's order number. */
export const lookupUrl = (number: string): string =>
  `${API}?${new URLSearchParams({ uuid: number, validate_parameters: 'view_pod_in_web_tracking' }).toString()}`;

class Tracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  private async read(number: string, signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> {
    const { response, bytes } = await fetchBounded(lookupUrl(number), {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json', 'client-type': 'Web', language: 'es', Origin: 'https://lms-tracking.liftit.co', Referer: PAGE,
        'User-Agent': userAgentOf(this.options.userAgent) },
    }, { provider: PROVIDER, fetcher: this.options.fetcher, maxBytes: LIFTIT_MAX_BYTES, timeoutMs, redirect: 'manual',
      allowHttpStatuses: [301, 302, 303, 307, 308, 400, 401, 403, 404, 405, 410, 422, 429] });
    if (response.status === 429) throw new RateLimitedError(PROVIDER);
    if (response.status === 403) throw new ChallengeError(PROVIDER, `${PROVIDER} refused the lookup`, { status: 403 });
    const body = decodeText(bytes, 'utf-8');
    // An unknown code gets HTTP 404 with the tracker's own error; another 404, a redirect or another answer is a moved service.
    if (response.status === 404 && isLiftitNotFound(body)) throw new NotFoundError(PROVIDER);
    if (response.status !== 200) throw new TransportError(PROVIDER, `${PROVIDER} tracker is unavailable`, { status: response.status });
    return parseLiftitReply(body, number);
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const number = normalizeLiftitNumber(raw);
    // A lookup that fails to reach the tracker, or hangs, gets one more try: the first gets half of the budget.
    return runSteps({ carrier: 'liftit', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => this.read(number, signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => this.read(number, signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new Tracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'liftit', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
    recognize: (number, context) => recognizeFromLookup(() => tracker.fetch(number, context),
      () => accepted(() => normalizeLiftitNumber(number))),
  };
};
