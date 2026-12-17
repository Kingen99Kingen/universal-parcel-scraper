import type { AdapterEnvironment, AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { normalizeTrackingNumber } from '../../core/detection/index.js';
import { BudgetExceededError, ChallengeError, InvalidInputError, RateLimitedError, SchemaError, TransportError, UpstreamHttpError, UpstreamNetworkError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { retryAfterMs } from '../../core/transport/retryAfter.js';
import { TRAWL_TRANSPORT_ALLOWANCE_MS } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';
import { isBestNumber, parseBest } from '../best-express-vn/parser.js';
import { BEST_MY, PROVIDER } from './parser.js';

export { BEST_MY } from './parser.js';

export const BEST_MY_PAGE = 'https://www.best-inc.my/track';
/** The gateway's lookup the page sends, first without and then with its Turnstile token. */
export const BEST_MY_API = 'https://www.best-inc.my/express-cc/express/expresslistinfo';
/** The tracker page with the waybill in its address, which it looks up as it opens. */
export const bestMyPageUrl = (number: string): string => `${BEST_MY_PAGE}?${new URLSearchParams({ bills: number })}`;
const MAX_BYTES = 1_000_000;
// The gateway's answer while it waits for a Turnstile token.
const RISK = 'risk_001';

export class BestExpressMyTracker {
  constructor(private readonly environment: AdapterEnvironment) {}

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const number = raw.length <= 64 ? normalizeTrackingNumber(raw) : '';
    if (!isBestNumber(number)) throw new InvalidInputError(PROVIDER, `${PROVIDER} waybills are letters and digits`);
    return runSteps({ carrier: 'best-express-my', recorder: this.environment.recorder, signal: context.signal,
      budgetMs: context.budgetMs ?? 60_000 + TRAWL_TRANSPORT_ALLOWANCE_MS }, [
      { id: 'trawl', run: ({ signal, remainingMs }) => this.browser(number, signal, remainingMs) },
    ]);
  }

  // The gateway answers a lookup only with a token from the page's Cloudflare Turnstile, so the page
  // itself looks the number up and the browser service hands back only that lookup's replies.
  private async browser(number: string, signal: AbortSignal, remainingMs: number): Promise<CarrierResult> {
    const trawl = this.environment.trawl;
    if (!trawl) throw new ChallengeError(PROVIDER, `${PROVIDER} needs the browser tracking service`);
    const url = bestMyPageUrl(number);
    const allowance = Math.min(TRAWL_TRANSPORT_ALLOWANCE_MS, Math.max(1000, Math.floor(remainingMs / 10)));
    const timeoutMs = Math.floor(Math.min(60_000, remainingMs - allowance));
    if (timeoutMs < 8000) throw new BudgetExceededError(PROVIDER, remainingMs);
    try {
      const page = await trawl.scrape({ url, skipHttp: true, maxTier: 3, maxTimeout: timeoutMs,
        captureResponses: [BEST_MY_API], settleTimeout: timeoutMs }, { provider: PROVIDER, timeoutMs, signal,
        fetcher: this.environment.fetcher, maxBytes: 4 * MAX_BYTES, requireSolved: false, captureWindow: 'last' });
      signal.throwIfAborted();
      if (page.url !== url) throw new SchemaError(PROVIDER, `${PROVIDER} left its tracking page`);
      const replies = page.capturedResponses.filter(row => row.url === BEST_MY_API);
      if (replies.length > 3) throw new SchemaError(PROVIDER, `${PROVIDER} returned too many tracking replies`);
      if (replies.some(row => row.trackingNumberSubmitted !== number)) throw new SchemaError(PROVIDER, `${PROVIDER} did not bind the whole tracking request`);
      const row = replies.at(-1);
      if (row) {
        if ([401, 403, 428].includes(row.status) || row.error === 'challenge-html') throw new ChallengeError(PROVIDER, `${PROVIDER} refused browser verification`, { status: row.status });
        const retryAfter = retryAfterMs(Object.entries(row.headers).find(([k]) => k.toLowerCase() === 'retry-after')?.[1]);
        if (row.status === 429) throw new RateLimitedError(PROVIDER, retryAfter);
        if (row.status !== 200) throw new UpstreamHttpError(PROVIDER, row.status, retryAfter);
        if (row.error === 'invalid-json') throw new SchemaError(PROVIDER, `${PROVIDER} returned invalid tracking JSON`);
        if (row.error || row.truncated || row.base64Encoded || typeof row.body !== 'string'
          || new TextEncoder().encode(row.body).byteLength > MAX_BYTES) throw new TransportError(PROVIDER, `${PROVIDER} returned incomplete tracking data`);
        let data: unknown; try { data = JSON.parse(row.body); } catch { throw new SchemaError(PROVIDER, `${PROVIDER} returned invalid tracking JSON`); }
        if (isRecord(data) && data.success === false && data.errorCode === RISK) {
          throw new ChallengeError(PROVIDER, `${PROVIDER} did not accept browser verification`, { reason: 'verification_unfinished' });
        }
        return parseBest(data, number, BEST_MY);
      }
      if ([401, 403, 428].includes(page.statusCode)) throw new ChallengeError(PROVIDER, `${PROVIDER} refused its tracking page`, { status: page.statusCode });
      if (page.statusCode === 429) throw new RateLimitedError(PROVIDER);
      if (page.statusCode >= 400) throw new UpstreamHttpError(PROVIDER, page.statusCode);
      const timing: unknown = Array.isArray(page.raw.timings) ? page.raw.timings.at(-1) : undefined;
      const reason = isRecord(timing) && typeof timing.reason === 'string' ? timing.reason : '';
      if (reason === 'best-my-runtime') throw new TransportError(PROVIDER, `${PROVIDER} could not capture its tracking reply`);
      throw new ChallengeError(PROVIDER, `${PROVIDER} did not finish browser verification`, { reason: 'verification_unfinished' });
    } catch (error) {
      // The outer browser-service request can contain the input or session state.
      if (error instanceof UpstreamHttpError) throw new UpstreamHttpError(error.provider, error.status, error.retryAfterMs);
      if (error instanceof UpstreamNetworkError) throw new UpstreamNetworkError(error.provider, error.cause);
      throw error;
    }
  }
}

export const adapter: AdapterFactory = environment => {
  const tracker = new BestExpressMyTracker(environment);
  return { id: 'best-express-my', steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input.number, context) };
};
