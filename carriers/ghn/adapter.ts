import type { AdapterEnvironment, AdapterFactory, TrackingContext, TrackingInput } from '../../core/adapter/index.js';
import {
  BudgetExceededError, ChallengeError, InputRequiredError, RateLimitedError, SchemaError, TransportError, UpstreamHttpError, UpstreamNetworkError,
} from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import { retryAfterMs } from '../../core/transport/retryAfter.js';
import { TRAWL_TRANSPORT_ALLOWANCE_MS, type TrawlCapturedResponse } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';
import { GHN_MAX_BYTES, ghnRefusal, normalizeGhnCode, parseGhn, PROVIDER } from './parser.js';

export const GHN_ORIGIN = 'https://donhang.ghn.vn';
/** The page's exchange of its Turnstile token for a pass, which TRAWL's helper captures. */
export const GHN_VERIFY = 'https://fe-online-gateway.ghn.vn/order-tracking/public-api/captcha/verify';
/** The page's lookup of an order code and the hash of its phone digits, which takes the pass. */
export const GHN_LOOKUP = 'https://fe-online-gateway.ghn.vn/order-tracking/public-api/client/tracking-logs';
/** The tracker page with the order code in its address, which fills the code in. */
export const ghnPageUrl = (code: string): string => `${GHN_ORIGIN}/?${new URLSearchParams({ order_code: code })}`;
// Time the lookup keeps after the browser hands back the pass.
const LOOKUP_MS = 10_000;
const MAX_RETRY_AFTER_MS = 60 * 60_000;
const REDIRECTS = [301, 302, 303, 307, 308];
const CHALLENGE = /_cf_chl_opt|cf-chl-|<title>\s*(?:Just a moment|Attention Required)/i;

/**
 * The phone digits the lookup takes: the last four of the recipient's or sender's phone, as
 * the page asks. Without them GHN shows nothing, so no request is made.
 */
export function ghnPhoneDigits(input: Pick<TrackingInput, 'phoneDigits'>): string {
  const digits = typeof input.phoneDigits === 'string' ? input.phoneDigits.trim() : '';
  if (!/^\d{4}$/.test(digits)) {
    throw new InputRequiredError(PROVIDER, 'phoneDigits', 'GHN shows a parcel only with the last four digits of the recipient’s or sender’s phone');
  }
  return digits;
}

/** The page's `phone_verify`: SHA-256 of the order code and the four digits as typed, in hex. */
export async function ghnPhoneVerify(code: string, digits: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}|${digits}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The wait a refusal names: `retry-after`, else the epoch second its window resets, on the reply's clock or ours. */
function resetWait(header: (name: string) => string | null | undefined, now: number): number | undefined {
  const stated = retryAfterMs(header('retry-after') ?? undefined);
  if (stated !== undefined) return Math.min(stated, MAX_RETRY_AFTER_MS);
  const reset = Number(header('x-ratelimit-reset'));
  const clock = Date.parse(header('date') ?? '');
  const delay = reset * 1000 - (Number.isFinite(clock) ? clock : now);
  return Number.isSafeInteger(reset) && delay >= 0 && delay <= MAX_RETRY_AFTER_MS ? delay : undefined;
}

type Verified = { pass: string; userAgent: string };

function rowHeader(row: TrawlCapturedResponse): (name: string) => string | undefined {
  return (name) => Object.entries(row.headers).find(([key]) => key.toLowerCase() === name)?.[1];
}

export class GhnTracker {
  constructor(private readonly environment: AdapterEnvironment) {}

  async fetch(input: TrackingInput, context: TrackingContext = {}): Promise<CarrierResult> {
    context.signal?.throwIfAborted();
    const code = normalizeGhnCode(input.number);
    const digits = ghnPhoneDigits(input);
    return runSteps({ carrier: 'ghn', recorder: this.environment.recorder, signal: context.signal,
      budgetMs: context.budgetMs ?? 60_000 + LOOKUP_MS + TRAWL_TRANSPORT_ALLOWANCE_MS }, [
      { id: 'trawl', run: async ({ signal, remainingMs }) => {
        const started = Date.now();
        const verified = await this.pass(code, signal, remainingMs);
        return this.lookup(code, digits, verified, signal, remainingMs - (Date.now() - started));
      } },
    ]);
  }

  // The gateway answers a lookup only with a pass the page gets for its Cloudflare Turnstile token,
  // so the browser service opens the page, lets its widget run and hands back only that pass. The
  // phone digits stay here: the page types a placeholder and its own lookup is never sent.
  private async pass(code: string, signal: AbortSignal, remainingMs: number): Promise<Verified> {
    const trawl = this.environment.trawl;
    if (!trawl) throw new ChallengeError(PROVIDER, `${PROVIDER} needs the browser tracking service`);
    const url = ghnPageUrl(code);
    const allowance = Math.min(TRAWL_TRANSPORT_ALLOWANCE_MS, Math.max(1000, Math.floor(remainingMs / 10)));
    const timeoutMs = Math.floor(Math.min(60_000, remainingMs - allowance - LOOKUP_MS));
    if (timeoutMs < 8000) throw new BudgetExceededError(PROVIDER, remainingMs);
    try {
      const page = await trawl.scrape({ url, skipHttp: true, maxTier: 3, maxTimeout: timeoutMs,
        captureResponses: [GHN_VERIFY], settleTimeout: timeoutMs }, { provider: PROVIDER, timeoutMs, signal,
        fetcher: this.environment.fetcher, maxBytes: 256_000, requireSolved: false, captureWindow: 'last' });
      signal.throwIfAborted();
      if (page.url !== url) throw new SchemaError(PROVIDER, `${PROVIDER} left its tracking page`);
      const replies = page.capturedResponses.filter((row) => row.url === GHN_VERIFY);
      if (replies.length > 2) throw new SchemaError(PROVIDER, `${PROVIDER} returned too many verification replies`);
      if (replies.some((row) => row.trackingNumberSubmitted !== code)) throw new SchemaError(PROVIDER, `${PROVIDER} did not bind the verification to the order code`);
      const row = replies.at(-1);
      // The pass is the browser's: the lookup presents the browser's User-Agent with it.
      const userAgent = page.userAgent && /^[\x20-\x7e]{1,512}$/.test(page.userAgent) ? page.userAgent : userAgentOf(this.environment.userAgent);
      if (row) return { pass: this.passOf(row), userAgent };
      if ([401, 403, 428].includes(page.statusCode)) throw new ChallengeError(PROVIDER, `${PROVIDER} refused its tracking page`, { status: page.statusCode });
      if (page.statusCode === 429) throw new RateLimitedError(PROVIDER);
      if (page.statusCode >= 400) throw new UpstreamHttpError(PROVIDER, page.statusCode);
      const timing: unknown = Array.isArray(page.raw.timings) ? page.raw.timings.at(-1) : undefined;
      const reason = isRecord(timing) && typeof timing.reason === 'string' ? timing.reason : '';
      if (reason === 'ghn-runtime') throw new TransportError(PROVIDER, `${PROVIDER} could not capture its verification`);
      throw new ChallengeError(PROVIDER, `${PROVIDER} did not finish browser verification`, { reason: 'verification_unfinished' });
    } catch (error) {
      // The outer browser-service request can contain the input or session state.
      if (error instanceof UpstreamHttpError) throw new UpstreamHttpError(error.provider, error.status, error.retryAfterMs);
      if (error instanceof UpstreamNetworkError) throw new UpstreamNetworkError(error.provider, error.cause);
      throw error;
    }
  }

  /** The pass in the verification's reply, or the refusal it stands for. */
  private passOf(row: TrawlCapturedResponse): string {
    const header = rowHeader(row);
    if ([401, 403, 428].includes(row.status) || row.error === 'challenge-html') {
      throw new ChallengeError(PROVIDER, `${PROVIDER} refused browser verification`, { status: row.status });
    }
    if (row.status === 429) throw new RateLimitedError(PROVIDER, resetWait(header, Date.now()));
    if (row.error === 'invalid-json') throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid verification reply`);
    if (row.error || row.truncated || row.base64Encoded || typeof row.body !== 'string') {
      throw new TransportError(PROVIDER, `${PROVIDER} returned an incomplete verification reply`);
    }
    let reply: unknown;
    try { reply = JSON.parse(row.body); } catch { throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid verification reply`); }
    if (row.status === 200 && isRecord(reply) && reply.code === 200 && isRecord(reply.data)
      && typeof reply.data.captcha_pass === 'string' && /^[\x21-\x7e]{1,4096}$/.test(reply.data.captcha_pass)) return reply.data.captcha_pass;
    // The verification refuses a token in its envelope: CAPTCHA_VERIFY_FAIL with code 400.
    if ([200, 400].includes(row.status) && isRecord(reply) && typeof reply.code_message === 'string' && /^CAPTCHA_/.test(reply.code_message)) {
      throw new ChallengeError(PROVIDER, `${PROVIDER} did not accept browser verification`, { reason: 'verification_refused' });
    }
    if (row.status !== 200) throw new UpstreamHttpError(PROVIDER, row.status, resetWait(header, Date.now()));
    throw new SchemaError(PROVIDER, `${PROVIDER} returned a verification without a pass`);
  }

  /** The page's own lookup, made here with the pass and the hash of the digits, as the page sends them. */
  private async lookup(code: string, digits: string, { pass, userAgent }: Verified, signal: AbortSignal, remainingMs: number): Promise<CarrierResult> {
    signal.throwIfAborted();
    const timeoutMs = Math.floor(Math.min(LOOKUP_MS, remainingMs));
    if (timeoutMs < 1000) throw new BudgetExceededError(PROVIDER, remainingMs);
    const body = JSON.stringify({ order_code: code, phone_verify: await ghnPhoneVerify(code, digits) });
    let response: Response;
    let bytes: Uint8Array;
    try {
      ({ response, bytes } = await fetchBounded(GHN_LOOKUP, { method: 'POST', signal, body, headers: {
        Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': userAgent,
        Origin: GHN_ORIGIN, Referer: `${GHN_ORIGIN}/`,
        // The page's headers: the pass, and the empty session token of a visitor without a shop account.
        'captcha-pass': pass, token: '',
      } }, { provider: PROVIDER, timeoutMs, maxBytes: GHN_MAX_BYTES, redirect: 'manual', fetcher: this.environment.fetcher,
        allowHttpStatuses: [...REDIRECTS, 400, 401, 403, 429] }));
    } catch (error) {
      // The request carries the pass and the hash of the digits.
      if (error instanceof UpstreamHttpError) throw new UpstreamHttpError(error.provider, error.status, error.retryAfterMs);
      if (error instanceof UpstreamNetworkError) throw new UpstreamNetworkError(error.provider, error.cause);
      throw error;
    }
    if (REDIRECTS.includes(response.status)) throw new TransportError(PROVIDER, `${PROVIDER} redirected its tracking lookup`);
    const text = decodeText(bytes);
    let reply: unknown;
    try {
      reply = JSON.parse(text);
    } catch (cause) {
      if (CHALLENGE.test(text.slice(0, 64_000)) || /^\s*</.test(text) || [401, 403].includes(response.status)) {
        throw new ChallengeError(PROVIDER, `${PROVIDER} answered with a page instead of its lookup`, { status: response.status, cause });
      }
      if (response.status === 429) throw new RateLimitedError(PROVIDER, resetWait((name) => response.headers.get(name), Date.now()));
      throw new SchemaError(PROVIDER, `${PROVIDER} returned a reply that is not JSON`, { cause });
    }
    if (response.status === 429) throw new RateLimitedError(PROVIDER, resetWait((name) => response.headers.get(name), Date.now()));
    if (response.status !== 200) {
      // A refusal in GHN's envelope says what it refused; anything else is the gateway's.
      if (isRecord(reply) && typeof reply.code_message === 'string' && reply.code_message) throw ghnRefusal(reply);
      if ([401, 403].includes(response.status)) throw new ChallengeError(PROVIDER, `${PROVIDER} refused the lookup`, { status: response.status });
      throw new UpstreamHttpError(PROVIDER, response.status);
    }
    return parseGhn(reply, code);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new GhnTracker(environment);
  return { id: 'ghn', steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input, context) };
};
