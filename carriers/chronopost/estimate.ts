import type { CarrierResult } from '../../core/result/index.js';
import { windowEstimate } from '../../core/result/window.js';
import { errorTypeOf, NOOP_RECORDER, outcomeOf, safeRecorder, type StepRecorder } from '../../core/telemetry/index.js';
import { fetchBounded, parseJsonBytes } from '../../core/transport/index.js';
import type { TrawlClient } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';

const PAGE = 'https://www.chronopost.fr/tracking-no-cms/suivi-page';
const FRAGMENT = 'https://www.chronopost.fr/tracking-no-cms/suivi-colis';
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

type Estimate = Pick<CarrierResult, 'expected_delivery' | 'expected_delivery_from'>;

/** The banner's estimate in `html`, which must name the parcel `number`: none when it repeats two that disagree. */
function bannerEstimate(html: string, number: string): Estimate | null {
  if (!new RegExp(`(?:^|[^0-9A-Z])${number}(?:$|[^0-9A-Z])`).test(html)) return null;
  // The banner repeats the estimate for small screens.
  const found = new Set([...html.matchAll(ESTIMATE)].map(([, day, month, year, from, to]) => {
    const date = `${year}-${month}-${day}`;
    return JSON.stringify(windowEstimate(from ? `${date} ${from}` : date, to ? `${date} ${to}` : date));
  }));
  if (found.size !== 1) return null;
  const estimate = JSON.parse([...found][0]!) as Estimate;
  return estimate.expected_delivery ? estimate : null;
}

/**
 * The delivery day, and its slot, that the public page's fragment gives the parcel `number`. A
 * fragment about another parcel, without an estimate or with two that disagree gives none.
 */
export function parseChronopostEstimate(payload: unknown, number: string): Estimate | null {
  if (!isRecord(payload) || typeof payload.top !== 'string' || payload.top.length > MAX_BYTES) return null;
  return bannerEstimate(payload.top, number);
}

/**
 * Asks the public tracking page's fragment for the estimate the tracking service lacks. The
 * fragment answers a request that comes from its page; Cloudflare refuses one without it, and
 * challenges one from a server's or a proxy's address whatever it says. A challenged request is read
 * through the browser service, when there is one, as the page that shows the estimate: that read
 * is recorded as the lookup's `trawl` step, its `attempt` following the tracking service's.
 */
export async function fetchChronopostEstimate(number: string, options: { signal?: AbortSignal; remainingMs: number;
  fetcher?: typeof fetch; userAgent: string; trawl?: TrawlClient | null; recorder?: StepRecorder; attempt: number }): Promise<Estimate | null> {
  const deadline = performance.now() + options.remainingMs;
  const allowance = Math.min(CEILING_MS, Math.floor(options.remainingMs));
  if (allowance < FLOOR_MS || options.signal?.aborted) return null;
  const query = new URLSearchParams({ listeNumerosLT: number, langue: 'fr' });
  const page = `${PAGE}?${query}`;
  const { bytes, response } = await fetchBounded(`${FRAGMENT}?${query}`, { signal: options.signal,
    headers: { Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest',
      Referer: page, 'User-Agent': options.userAgent } },
  { provider: 'Chronopost estimate', timeoutMs: allowance, maxBytes: MAX_BYTES, fetcher: options.fetcher, allowHttpStatuses: [403] });
  if (response.status !== 403) return parseChronopostEstimate(parseJsonBytes(bytes, 'Chronopost estimate'), number);
  const timeoutMs = Math.floor(Math.min(BROWSER_CEILING_MS, deadline - performance.now()));
  if (!options.trawl || timeoutMs < BROWSER_FLOOR_MS || options.signal?.aborted) return null;
  const recorder = safeRecorder(options.recorder ?? NOOP_RECORDER);
  const started = performance.now();
  const record = (error?: unknown) => recorder.step({ carrier: 'chronopost', step: 'trawl', attempt: options.attempt,
    outcome: error === undefined ? 'ok' : outcomeOf(error), errorType: error === undefined ? null : errorTypeOf(error),
    durationMs: Math.max(0, performance.now() - started), fallbackFrom: null, fallbackReason: null, fallbackErrorType: null,
    ...(error === undefined ? {} : { error }) });
  try {
    const found = await browserEstimate(options.trawl, page, number, timeoutMs, options);
    record();
    return found;
  } catch (error) {
    record(error);
    throw error;
  }
}

/**
 * The estimate on the public page `url` as the browser service renders it: the page asks its
 * fragment itself, and the banner it shows names the parcel. The read stops at its own deadline
 * rather than waiting for the service's transport allowance.
 */
async function browserEstimate(trawl: TrawlClient, url: string, number: string, timeoutMs: number,
  options: { signal?: AbortSignal; fetcher?: typeof fetch }): Promise<Estimate | null> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const page = await trawl.scrape({ url, skipHttp: true, maxTier: 3, maxTimeout: timeoutMs }, {
    provider: 'TRAWL while fetching the Chronopost estimate', timeoutMs, maxBytes: PAGE_MAX_BYTES, fetcher: options.fetcher,
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout });
  return page.url === url && page.html.length <= PAGE_MAX_BYTES ? bannerEstimate(page.html, number) : null;
}
