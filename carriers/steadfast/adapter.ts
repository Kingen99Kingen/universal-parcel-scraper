import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, InputRequiredError, MaintenanceError, RateLimitedError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { retryAfterMs } from '../../core/transport/retryAfter.js';
import { CARRIER, isSteadfastBlocked, parseSteadfastPage, PROVIDER, STEADFAST_MAX_BYTES, steadfastLink, type SteadfastLink } from './parser.js';

export { parseSteadfastPage, steadfastLink } from './parser.js';

const REDIRECTS = [301, 302, 303, 307, 308];
const HTML_TYPE = /^text\/html\b/i;
const DEFAULT_BUDGET_MS = 15_000;

export class SteadfastTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  /** The parcel's page, as the link in the recipient's text message opens it. No session, form or CAPTCHA. */
  private async read(link: SteadfastLink, signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> {
    const { response, bytes } = await fetchBounded(link.url, {
      method: 'GET', signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en', 'User-Agent': userAgentOf(this.options.userAgent) },
    }, {
      provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: STEADFAST_MAX_BYTES, redirect: 'manual',
      fetcher: this.options.fetcher, allowHttpStatuses: [...REDIRECTS, 403, 404, 429, 503],
    });
    const { status } = response;
    const html = decodeText(bytes);
    if (status === 429) throw new RateLimitedError(PROVIDER, retryAfterMs(response.headers.get('retry-after')), undefined, { status });
    if (status === 403 || status === 503) {
      if (isSteadfastBlocked(html)) throw new ChallengeError(PROVIDER, 'Steadfast answered with a browser check', { status });
      if (status === 403) throw new ChallengeError(PROVIDER, 'Steadfast refused the lookup', { status, reason: 'denied' });
      throw new MaintenanceError(PROVIDER, undefined, { status });
    }
    // A redirect would open another page than the parcel's, so the tracker moved.
    if (status !== 200 && status !== 404) throw new TransportError(PROVIDER, 'Steadfast tracking is unavailable', { status });
    if (!HTML_TYPE.test(response.headers.get('content-type') ?? '')) throw new SchemaError(PROVIDER, 'Steadfast answered with something other than its page');
    return parseSteadfastPage(html, status, link);
  }

  async fetch(raw: string, trackingUrl: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const link = steadfastLink(trackingUrl, raw);
    // A read that fails to reach the site, or hangs, is sent once more: the first try gets half of
    // the budget. An HTTP status or a page is never sent again.
    return runSteps({ carrier: CARRIER, budgetMs: context.budgetMs ?? DEFAULT_BUDGET_MS, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => this.read(link, signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => this.read(link, signal, remainingMs)),
    ]);
  }
}

// Recognition is not offered: Steadfast's tracker opens nothing from a tracking code, only from the link.
export const adapter: AdapterFactory = (environment) => {
  const tracker = new SteadfastTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: CARRIER, recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => {
      if (!input.trackingUrl) {
        throw new InputRequiredError(PROVIDER, 'trackingUrl', 'Steadfast opens a parcel only from the link in the recipient’s text message');
      }
      return tracker.fetch(input.number, input.trackingUrl, context);
    },
  };
};
