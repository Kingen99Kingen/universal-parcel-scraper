import type { AdapterFactory, TrackingContext } from '../../core/adapter/index.js';
import { ChallengeError, SchemaError, TransportError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { runSteps } from '../../core/runner/index.js';
import { firstAttemptMs, networkRetryStep } from '../../core/runner/networkRetry.js';
import { NOOP_RECORDER, type StepRecorder } from '../../core/telemetry/index.js';
import { decodeText, fetchBounded, parseJsonBytes, userAgentOf } from '../../core/transport/index.js';
import { normalizeXendnowNumber, parseXendnow, PROVIDER, XENDNOW_MAX_BYTES } from './parser.js';

export { normalizeXendnowNumber, parseXendnow } from './parser.js';

/** The tracking API that XendNow's tracking page, `trace.aspx`, asks from the browser. */
export const XENDNOW_API = 'https://integration.xendnow.my/delivery_history.svc';
/** The home page, which sets the credential the tracking page's script sends. */
export const XENDNOW_HOME = 'https://xendnow.my/';
// The one credential the site gives every visitor in its pages' `GeneralVars`.
const CREDENTIAL = 'xenduser:e3L9xd2ZTj6b'; // gitleaks:allow
const PAGE_CREDENTIAL = /GeneralVars\.username\s*=\s*"([^"]+)"\s*;\s*GeneralVars\.password\s*=\s*"([^"]+)"/;
const REDIRECTS = [301, 302, 303, 307, 308];
const CHALLENGE = /_cf_chl_opt|cf-turnstile|<title>\s*(?:Just a moment|Attention Required!|Access Denied)|g-recaptcha|h-captcha|The requested URL was rejected|Request Rejected/i;
const DEFAULT_BUDGET_MS = 20_000;

/** The API's address for one of its routes and a box. */
export const xendnowApiUrl = (route: 'track_parcel_history' | 'track_parcel_detail', number: string): string =>
  `${XENDNOW_API}/${route}/${encodeURIComponent(number)}`;

/** The API refused the credential: the site has given its visitors another. */
class CredentialRefused extends SchemaError {
  constructor(status: number) {
    super(PROVIDER, 'XendNow refused the credential of its tracking page', { status });
  }
}

export class XendnowTracker {
  constructor(private readonly options: { fetcher?: typeof fetch; recorder?: StepRecorder; userAgent?: string } = {}) {}

  private credential = CREDENTIAL;

  private async call(route: 'track_parcel_history' | 'track_parcel_detail', number: string, signal: AbortSignal,
    timeoutMs: number): Promise<unknown> {
    const { response, bytes } = await fetchBounded(xendnowApiUrl(route, number), { method: 'GET', signal, headers: {
      Accept: 'application/json', Authorization: `Basic ${btoa(this.credential)}`, 'User-Agent': userAgentOf(this.options.userAgent),
    } }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: XENDNOW_MAX_BYTES, redirect: 'manual',
      fetcher: this.options.fetcher, allowHttpStatuses: [...REDIRECTS, 400, 401, 403, 404, 410] });
    // The API answers a missing or changed credential with 401 or 400, and an unknown box with an empty list.
    if (response.status === 400 || response.status === 401) throw new CredentialRefused(response.status);
    // CloudFront refuses networks outside the region with 403, the site's pages too.
    if (response.status === 403) throw new ChallengeError(PROVIDER, 'XendNow refused this network', { status: 403 });
    if (response.status !== 200) throw new TransportError(PROVIDER, 'XendNow tracking API moved', { status: response.status });
    try {
      return parseJsonBytes(bytes, PROVIDER);
    } catch (cause) {
      if (CHALLENGE.test(decodeText(bytes.subarray(0, 64_000)))) {
        throw new ChallengeError(PROVIDER, 'XendNow answered with a browser check', { cause });
      }
      throw new SchemaError(PROVIDER, 'XendNow returned invalid tracking JSON', { cause });
    }
  }

  private async read(number: string, signal: AbortSignal, timeoutMs: number): Promise<CarrierResult> {
    // The scans, and the box's card for a DHL hand-over: the tracking page asks for both. A failed request ends
    // the other, so neither outlives the attempt.
    const both = async () => {
      const sibling = new AbortController();
      const either = AbortSignal.any([signal, sibling.signal]);
      return Promise.all([
        this.call('track_parcel_history', number, either, timeoutMs),
        this.call('track_parcel_detail', number, either, timeoutMs),
      ]).finally(() => sibling.abort());
    };
    const [history, detail] = await both().catch(async (error: unknown) => {
      // A refused credential is read again from the home page, and both asked once more with a new one.
      if (!(error instanceof CredentialRefused) || !await this.renewCredential(signal, timeoutMs)) throw error;
      return both();
    });
    return parseXendnow(history, detail, number);
  }

  /** Whether the home page gives a credential other than the one refused. */
  private async renewCredential(signal: AbortSignal, timeoutMs: number): Promise<boolean> {
    const { response, bytes } = await fetchBounded(XENDNOW_HOME, { method: 'GET', signal, headers: {
      Accept: 'text/html', 'User-Agent': userAgentOf(this.options.userAgent),
    } }, { provider: PROVIDER, timeoutMs: Math.max(1, Math.floor(timeoutMs)), maxBytes: XENDNOW_MAX_BYTES, redirect: 'manual',
      fetcher: this.options.fetcher, allowHttpStatuses: [...REDIRECTS, 403, 404] });
    const match = response.status === 200 ? PAGE_CREDENTIAL.exec(decodeText(bytes)) : null;
    const credential = match ? `${match[1]}:${match[2]}` : undefined;
    if (!credential || credential === this.credential) return false;
    this.credential = credential;
    return true;
  }

  async fetch(raw: string, context: TrackingContext = {}): Promise<CarrierResult> {
    const number = normalizeXendnowNumber(raw);
    // A read that fails to reach the API, or hangs, is sent once more: the first try gets half of the budget.
    return runSteps({ carrier: PROVIDER, budgetMs: context.budgetMs ?? DEFAULT_BUDGET_MS, signal: context.signal,
      recorder: this.options.recorder ?? NOOP_RECORDER }, [
      { id: 'direct', run: ({ signal, remainingMs }) => this.read(number, signal, firstAttemptMs(remainingMs)) },
      networkRetryStep(({ signal, remainingMs }) => this.read(number, signal, remainingMs)),
    ]);
  }
}

export const adapter: AdapterFactory = (environment) => {
  const tracker = new XendnowTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: PROVIDER, recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
  };
};
