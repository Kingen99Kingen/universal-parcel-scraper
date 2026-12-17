import type { AdapterFactory, Recognition, TrackingContext, TrackingInput } from '../../core/adapter/index.js';
import {
  ChallengeError, IndeterminateError, InputRequiredError, InvalidInputError, SchemaError, TransportError,
} from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, userAgentOf } from '../../core/transport/index.js';
import {
  IDEXPRESS_MAX_BYTES, IDEXPRESS_REQUEST_ZONE, idExpressFailure, idExpressNotShown, isIdExpressRefusal, normalizeIdExpressNumber,
  parseIdExpress, parseIdExpressCheck, PROVIDER,
} from './parser.js';

/** The tracking routes of ID Express's web tracker, www.idexpress.com/lacak-paket. */
export const IDEXPRESS_API = 'https://rest.idexpress.com/client/overt/track';
/** The page's lookup for a waybill and the phone digits a visitor types: `attest/web/<waybill>,<digits>`. */
export const IDEXPRESS_ATTEST_API = `${IDEXPRESS_API}/attest/web`;
/**
 * The page's check before it asks for the digits: `validate/<waybill>` lists the waybill as
 * `valid` or `invalid`, with no history, and needs no phone.
 */
export const IDEXPRESS_CHECK_API = `${IDEXPRESS_API}/validate`;
const REDIRECTS = [301, 302, 303, 307, 308];
// Bot checks a CDN or firewall could put in place of the reply; Cloudflare's comes with HTTP 403.
const CHALLENGE = /_cf_chl_opt|cf-turnstile|<title>\s*Just a moment|challenge-platform/i;

/**
 * The phone digits the lookup takes: the last four of the recipient's or sender's phone, as the
 * page's dialog asks, or undefined without four.
 */
export function idExpressPhoneDigits(input: Pick<TrackingInput, 'phoneDigits'>): string | undefined {
  const digits = typeof input.phoneDigits === 'string' ? input.phoneDigits.trim() : '';
  return /^\d{4}$/.test(digits) ? digits : undefined;
}

function json(body: string, status: number): unknown {
  try {
    return JSON.parse(body);
  } catch (cause) {
    // A JSON lookup answering with a page has been turned away, unless the page is a server error's.
    if (CHALLENGE.test(body.slice(0, 64_000))) throw new ChallengeError(PROVIDER, 'ID Express answered with a bot check', { cause });
    if (status >= 500) throw new IndeterminateError(PROVIDER, 'ID Express failed the lookup', { cause });
    if (/^\s*</.test(body)) throw new ChallengeError(PROVIDER, 'ID Express answered with a page instead of its lookup', { cause });
    throw new SchemaError(PROVIDER, 'ID Express returned a reply that is not JSON', { cause });
  }
}

export class IdExpressTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  /** A GET with the page's headers, but UTC as the visitor's zone; its status, and its body as JSON. */
  private async request(url: string, signal: AbortSignal, timeoutMs: number): Promise<{ status: number; body: unknown }> {
    const { response, bytes } = await fetchBounded(url, { method: 'GET', signal, headers: {
      Accept: 'application/json, text/plain, */*', 'User-Agent': userAgentOf(this.options.userAgent),
      'Accept-Language': 'en-US', 'X-Platform-Type': 'Website', Timezone: IDEXPRESS_REQUEST_ZONE,
    } }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: IDEXPRESS_MAX_BYTES,
      // The generic refusal comes with HTTP 400; it is read, as is a 500 that may carry it.
      redirect: 'manual', fetcher: this.options.fetcher, allowHttpStatuses: [...REDIRECTS, 400, 404, 410, 500] });
    if (REDIRECTS.includes(response.status)) throw new TransportError(PROVIDER, 'ID Express redirected its tracking lookup');
    // The routes answer every waybill; a 404 is a moved route, not an unknown parcel.
    if (response.status === 404 || response.status === 410) throw new TransportError(PROVIDER, 'ID Express tracking lookup is unavailable');
    return { status: response.status, body: json(decodeText(bytes), response.status) };
  }

  /** Where the page's check lists the waybill. */
  private async check(number: string, signal: AbortSignal, timeoutMs: number): Promise<'valid' | 'invalid'> {
    const { status, body } = await this.request(`${IDEXPRESS_CHECK_API}/${number}`, signal, timeoutMs);
    if (status !== 200) throw idExpressFailure(body, status);
    return parseIdExpressCheck(body, number);
  }

  /**
   * Without digits, the check alone: a waybill it lists as `valid` is one ID Express holds and
   * shows with the digits, which the lookup asks for (`parcel_found`). With them, the lookup. Its
   * generic refusal answers unknown waybills and refused digits alike, so the check then tells
   * which: digits refused for a waybill it holds ask for the digits again
   * (`phone_digits_mismatch`). A waybill the check lists as `invalid` is one ID Express does not
   * show, unknown or past its tracking window: inconclusive (`portal_not_found`), not a not-found.
   */
  async fetch(input: TrackingInput, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = normalizeIdExpressNumber(input.number);
    const digits = idExpressPhoneDigits(input);
    const read = async (signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> => {
      const started = Date.now();
      if (digits) {
        const { status, body } = await this.request(`${IDEXPRESS_ATTEST_API}/${number},${digits}`, signal, timeoutMs);
        if (status === 200) return parseIdExpress(body, number);
        if (!isIdExpressRefusal(body)) throw idExpressFailure(body, status);
      }
      const listing = await this.check(number, signal, timeoutMs - (Date.now() - started));
      if (listing === 'invalid') throw idExpressNotShown();
      throw digits
        ? new InputRequiredError(PROVIDER, 'phoneDigits', 'ID Express holds the waybill but gave its generic input error for these phone digits',
          { reason: 'phone_digits_mismatch' })
        : new InputRequiredError(PROVIDER, 'phoneDigits',
          'ID Express shows this parcel only with the last four digits of the recipient’s or sender’s phone', { reason: 'parcel_found' });
    };
    // A request that fails to reach the site, or hangs, gets one more try: the first gets half of
    // the budget, so the retry fits in the rest.
    return runSteps({ carrier: 'idexpress', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => read(signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => read(signal, remainingMs)),
    ]);
  }

  /**
   * Whether ID Express holds the waybill, by the page's check, which needs no phone digits and
   * shows no history. A waybill it does not show, unknown or past its tracking window, is unknown.
   */
  async recognize(raw: string, context: TrackingContext = {}): Promise<Recognition> {
    let number: string;
    try {
      number = normalizeIdExpressNumber(raw);
    } catch (error) {
      if (error instanceof InvalidInputError) return { known: false };
      throw error;
    }
    const read = async (signal: AbortSignal, timeoutMs: number): Promise<Recognition> =>
      await this.check(number, signal, timeoutMs) === 'valid' ? { known: true, lastActivityAt: null } : { known: false };
    return runSteps({ carrier: 'idexpress', budgetMs: context.budgetMs ?? 15_000, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => read(signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => read(signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new IdExpressTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'idexpress', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input, context),
    recognize: (number, context) => tracker.recognize(number, context),
  };
};
