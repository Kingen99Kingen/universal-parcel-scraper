import type { AdapterEnvironment, AdapterFactory, TrackingContext, TrackingInput } from '../../core/adapter/index.js';
import {
  BudgetExceededError, ChallengeError, InputRequiredError, RateLimitedError, SchemaError, TransportError, UpstreamHttpError, UpstreamNetworkError,
} from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { retryAfterMs } from '../../core/transport/retryAfter.js';
import { TRAWL_TRANSPORT_ALLOWANCE_MS } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';
import { BUFFALO_MAX_BYTES, normalizeBuffaloNumber, parseBuffaloPage, PROVIDER } from './parser.js';

export const BUFFALO_PAGE = 'https://www.buffaloex.com/tracks.html';
/** The tracker's address for a number, which the browser service opens without its query. */
export const buffaloPageUrl = (number: string): string => `${BUFFALO_PAGE}?${new URLSearchParams({ order: number })}`;
const MAX_POSTS = 4;

/** The last four digits of the recipient's phone, when the lookup brings them. */
export function buffaloPhoneDigits(input: Pick<TrackingInput, 'phoneDigits'>): string | undefined {
  const digits = typeof input.phoneDigits === 'string' ? input.phoneDigits.trim() : '';
  return /^\d{4}$/.test(digits) ? digits : undefined;
}

export class BuffaloTracker {
  constructor(private readonly environment: AdapterEnvironment) {}

  /** Without the digits the tracker shows nothing, so the lookup asks for them before any request. */
  async fetch(input: TrackingInput, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const number = normalizeBuffaloNumber(input.number);
    const digits = buffaloPhoneDigits(input);
    if (!digits) throw new InputRequiredError(PROVIDER, 'phoneDigits', 'BUFFALO shows a parcel only with the last four digits of the recipient’s phone');
    return runSteps({ carrier: 'buffalo-ex', recorder: this.environment.recorder, signal: context.signal,
      budgetMs: context.budgetMs ?? 90_000 + TRAWL_TRANSPORT_ALLOWANCE_MS }, [
      { id: 'trawl', run: ({ signal, remainingMs }) => this.browser(number, digits, signal, remainingMs) },
    ]);
  }

  // The form takes an image code and, when the site asks, a Cloudflare Turnstile token, so the browser
  // service fills it: the digits travel in the address's fragment, which no request carries, and the
  // service hands back the replies to the form's posts of this number with these digits.
  private async browser(number: string, digits: string, signal: AbortSignal, remainingMs: number): Promise<CarrierResult> {
    const trawl = this.environment.trawl;
    if (!trawl) throw new ChallengeError(PROVIDER, `${PROVIDER} needs the browser tracking service`);
    const allowance = Math.min(TRAWL_TRANSPORT_ALLOWANCE_MS, Math.max(1000, Math.floor(remainingMs / 10)));
    const timeoutMs = Math.floor(Math.min(90_000, remainingMs - allowance));
    if (timeoutMs < 15_000) throw new BudgetExceededError(PROVIDER, remainingMs);
    try {
      const page = await trawl.scrape({ url: `${buffaloPageUrl(number)}#trawl-phone-digits=${digits}`, skipHttp: true, maxTier: 3,
        maxTimeout: timeoutMs, captureResponses: [BUFFALO_PAGE], settleTimeout: timeoutMs }, { provider: PROVIDER, timeoutMs, signal,
        fetcher: this.environment.fetcher, maxBytes: 5 * BUFFALO_MAX_BYTES, requireSolved: false, captureWindow: 'last',
        allowHttpStatuses: [401, 403, 418, 428, 429] });
      signal.throwIfAborted();
      if (page.url !== buffaloPageUrl(number)) throw new SchemaError(PROVIDER, `${PROVIDER} left its tracking page`);
      const replies = page.capturedResponses.filter((row) => row.url === BUFFALO_PAGE);
      if (replies.length > MAX_POSTS) throw new SchemaError(PROVIDER, `${PROVIDER} returned too many tracking replies`);
      if (replies.some((row) => row.trackingNumberSubmitted !== number || row.phoneDigitsSubmitted !== true)) {
        throw new SchemaError(PROVIDER, `${PROVIDER} did not bind the whole tracking request`);
      }
      const row = replies.at(-1);
      if (row) {
        const retryAfter = retryAfterMs(Object.entries(row.headers).find(([k]) => k.toLowerCase() === 'retry-after')?.[1]);
        if ([401, 403, 418, 428].includes(row.status)) throw new ChallengeError(PROVIDER, `${PROVIDER} refused the tracking form`, { status: row.status });
        if (row.status === 429) throw new RateLimitedError(PROVIDER, retryAfter);
        if (row.status !== 200) throw new UpstreamHttpError(PROVIDER, row.status, retryAfter);
        if (row.error || row.truncated || row.base64Encoded || typeof row.body !== 'string'
          || new TextEncoder().encode(row.body).byteLength > BUFFALO_MAX_BYTES) throw new TransportError(PROVIDER, `${PROVIDER} returned an incomplete tracking page`);
        return parseBuffaloPage(row.body, number);
      }
      if ([401, 403, 418, 428].includes(page.statusCode)) throw new ChallengeError(PROVIDER, `${PROVIDER} refused its tracking page`, { status: page.statusCode });
      if (page.statusCode === 429) throw new RateLimitedError(PROVIDER);
      if (page.statusCode >= 400) throw new UpstreamHttpError(PROVIDER, page.statusCode);
      const timing: unknown = Array.isArray(page.raw.timings) ? page.raw.timings.at(-1) : undefined;
      const reason = isRecord(timing) && typeof timing.reason === 'string' ? timing.reason : '';
      if (reason === 'buffalo-ex-runtime') throw new TransportError(PROVIDER, `${PROVIDER} could not fill its tracking form`);
      if (reason === 'buffalo-ex-captcha_unreadable') throw new ChallengeError(PROVIDER, `${PROVIDER}'s image code could not be read`, { reason: 'captcha_unreadable' });
      throw new ChallengeError(PROVIDER, `${PROVIDER} did not finish its form's verification`, { reason: 'verification_unfinished' });
    } catch (error) {
      // The outer browser-service request carries the digits in its address.
      if (error instanceof UpstreamHttpError) throw new UpstreamHttpError(error.provider, error.status, error.retryAfterMs);
      if (error instanceof UpstreamNetworkError) throw new UpstreamNetworkError(error.provider, error.cause);
      throw error;
    }
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new BuffaloTracker(environment);
  return { id: 'buffalo-ex', steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input, context) };
};
