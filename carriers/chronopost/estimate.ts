import { BudgetExceededError, ChallengeError, NotFoundError, SchemaError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { windowEstimate } from '../../core/result/window.js';
import { errorTypeOf, NOOP_RECORDER, outcomeOf, safeRecorder, type StepRecorder } from '../../core/telemetry/index.js';
import { fetchBounded, parseJsonBytes } from '../../core/transport/index.js';
import type { TrawlClient } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';

const PAGE = 'https://www.chronopost.fr/tracking-no-cms/suivi-page';
const FRAGMENT = 'https://www.chronopost.fr/tracking-no-cms/suivi-colis';
const PROVIDER = 'Chronopost estimate';
const MAX_BYTES = 500_000;
// The browser service's reply carries the rendered page, about 250 kB, with its cookies and timings.
const PAGE_MAX_BYTES = 4_000_000;
// The tracking service's history stands without the estimate: it stays a small part of the budget.
const CEILING_MS = 4_000;
const FLOOR_MS = 500;
// A browser read takes about 3 seconds on a session the service saved for the site, 8 without one.
const BROWSER_CEILING_MS = 15_000;
const BROWSER_FLOOR_MS = 3_000;
// "Date de livraison estimée<br/> 15/12/2026 de 08:00 à 13:00", the slot optional.
const ESTIMATE = /Date de livraison estim(?:é|&eacute;|&#x?e9;)e\s*(?:<br\s*\/?>\s*)*(\d{2})\/(\d{2})\/(\d{4})(?:\s+de\s+(\d{2}:\d{2})\s+(?:à|&agrave;|&#x?e0;)\s+(\d{2}:\d{2}))?/gi;
// The banner's heading and what follows it in its element: "<br/> de à" when Chronopost leaves the day empty.
const BANNER = /Date de livraison estim(?:é|&eacute;|&#x?e9;)e((?:[^<]|<br\s*\/?>)*)/gi;
// The page's script says whether it shows the banner.
const HIDDEN = /EstimationDateShowValue\s*:\s*false\b/;

type Estimate = Pick<CarrierResult, 'expected_delivery' | 'expected_delivery_from'>;

/** A page or fragment this module does not read as it expects: the read the `estimate` step counts apart. */
function unread(detail: string, cause?: unknown): SchemaError {
  return new SchemaError(PROVIDER, `Chronopost's estimate ${detail}`, { reason: 'estimate_unread', ...(cause === undefined ? {} : { cause }) });
}

/**
 * The banner's estimate in `html`, which must name the parcel `number`. Throws `no_estimate` when
 * Chronopost gives the parcel no day, hiding the banner or leaving its day empty, and
 * `estimate_unread` for anything else: another parcel, two days that disagree, or a banner or
 * page worded otherwise.
 */
function bannerEstimate(html: string, number: string): Estimate {
  if (!new RegExp(`(?:^|[^0-9A-Z])${number}(?:$|[^0-9A-Z])`).test(html)) throw unread('names another parcel');
  // The banner repeats the estimate for small screens.
  const found = new Set([...html.matchAll(ESTIMATE)].map(([, day, month, year, from, to]) => {
    const date = `${year}-${month}-${day}`;
    return JSON.stringify(windowEstimate(from ? `${date} ${from}` : date, to ? `${date} ${to}` : date));
  }));
  if (found.size > 1) throw unread('gives two days that disagree');
  if (found.size === 1) {
    const estimate = JSON.parse([...found][0]!) as Estimate;
    if (!estimate.expected_delivery) throw unread('gives an invalid day');
    return estimate;
  }
  const banners = [...html.matchAll(BANNER)].map(([, rest]) => rest!);
  if (banners.some(rest => /\d/.test(rest))) throw unread('banner gives its day in other words');
  if (banners.length || HIDDEN.test(html)) {
    throw new NotFoundError(PROVIDER, 'Chronopost gives the parcel no delivery estimate', { reason: 'no_estimate' });
  }
  throw unread('page has no banner, and does not say it hides one');
}

/**
 * The delivery day, and its slot, that the public page gives the parcel `number`, unless it falls
 * before `notBefore`, the newest scan's day. The fragment is asked as its page asks it; Cloudflare
 * refuses a request without the page as its referrer, and challenges one from a server's or a
 * proxy's address whatever it says. A challenged request is read through the browser service, when
 * there is one, as the page that shows the estimate: that read is recorded as the lookup's `trawl`
 * step. The whole read is recorded as its `estimate` step, `ok` with a day and else with why it has
 * none, so a page that stops giving any shows in the counts: `not_found` when Chronopost gives no
 * day (`no_estimate`) or a passed one (`estimate_passed`), `schema` with `estimate_unread` for a
 * reply read otherwise, `challenge` with `estimate_refused` for a refusal without a browser
 * service, `budget` when too little time is left, and a failed request's own kind. The step's
 * `attempt` follows the tracking service's. Throws the same error; a caller's cancellation is not recorded.
 */
export async function fetchChronopostEstimate(number: string, options: { signal?: AbortSignal; remainingMs: number;
  fetcher?: typeof fetch; userAgent: string; trawl?: TrawlClient | null; recorder?: StepRecorder; attempt: number;
  notBefore: string }): Promise<Estimate> {
  options.signal?.throwIfAborted();
  const recorder = safeRecorder(options.recorder ?? NOOP_RECORDER);
  let attempt = options.attempt;
  const record = (step: string, started: number, error?: unknown) => recorder.step({ carrier: 'chronopost', step,
    attempt: attempt++, outcome: error === undefined ? 'ok' : outcomeOf(error), errorType: error === undefined ? null : errorTypeOf(error),
    durationMs: Math.max(0, performance.now() - started), fallbackFrom: null, fallbackReason: null, fallbackErrorType: null,
    ...(error === undefined ? {} : { error }) });
  const started = performance.now();
  try {
    const found = await readEstimate(number, started + options.remainingMs, options, record);
    if (found.expected_delivery!.slice(0, 10) < options.notBefore) {
      throw new NotFoundError(PROVIDER, 'Chronopost gives the parcel a day before its newest scan', { reason: 'estimate_passed' });
    }
    record('estimate', started);
    return found;
  } catch (error) {
    if (!options.signal?.aborted) record('estimate', started, error);
    throw error;
  }
}

async function readEstimate(number: string, deadline: number, options: Parameters<typeof fetchChronopostEstimate>[1],
  record: (step: string, started: number, error?: unknown) => void): Promise<Estimate> {
  const allowance = Math.min(CEILING_MS, Math.floor(deadline - performance.now()));
  if (allowance < FLOOR_MS) throw new BudgetExceededError(PROVIDER, Math.max(0, allowance));
  const query = new URLSearchParams({ listeNumerosLT: number, langue: 'fr' });
  const page = `${PAGE}?${query}`;
  const { bytes, response } = await fetchBounded(`${FRAGMENT}?${query}`, { signal: options.signal,
    headers: { Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest',
      Referer: page, 'User-Agent': options.userAgent } },
  { provider: PROVIDER, timeoutMs: allowance, maxBytes: MAX_BYTES, fetcher: options.fetcher, allowHttpStatuses: [403] });
  if (response.status !== 403) {
    let payload: unknown;
    try { payload = parseJsonBytes(bytes, PROVIDER); } catch (error) { throw unread('fragment is not JSON', error); }
    if (!isRecord(payload) || typeof payload.top !== 'string' || payload.top.length > MAX_BYTES) throw unread('fragment has no page part');
    return bannerEstimate(payload.top, number);
  }
  if (!options.trawl) {
    throw new ChallengeError(PROVIDER, 'Cloudflare challenged the estimate fragment, and no browser service is configured', { reason: 'estimate_refused' });
  }
  const timeoutMs = Math.floor(Math.min(BROWSER_CEILING_MS, deadline - performance.now()));
  if (timeoutMs < BROWSER_FLOOR_MS) throw new BudgetExceededError(PROVIDER, Math.max(0, timeoutMs));
  options.signal?.throwIfAborted();
  const started = performance.now();
  let read: { url: string; html: string };
  try {
    read = await browserPage(options.trawl, page, timeoutMs, options);
    record('trawl', started);
  } catch (error) {
    record('trawl', started, error);
    throw error;
  }
  // A page the service ended on elsewhere is not read.
  if (read.url !== page) throw unread('page moved');
  if (read.html.length > PAGE_MAX_BYTES) throw unread('page is too large');
  return bannerEstimate(read.html, number);
}

/**
 * The public page `url` as the browser service renders it: the page asks its fragment itself, and
 * the banner it shows names the parcel. The read stops at its own deadline rather than waiting for
 * the service's transport allowance.
 */
async function browserPage(trawl: TrawlClient, url: string, timeoutMs: number,
  options: { signal?: AbortSignal; fetcher?: typeof fetch }): Promise<{ url: string; html: string }> {
  const timeout = AbortSignal.timeout(timeoutMs);
  return trawl.scrape({ url, skipHttp: true, maxTier: 3, maxTimeout: timeoutMs }, {
    provider: 'TRAWL while fetching the Chronopost estimate', timeoutMs, maxBytes: PAGE_MAX_BYTES, fetcher: options.fetcher,
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout });
}
