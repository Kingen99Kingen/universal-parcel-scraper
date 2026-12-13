import type { CarrierResult } from '../../core/result/index.js';
import { windowEstimate } from '../../core/result/window.js';
import { fetchBounded, parseJsonBytes } from '../../core/transport/index.js';
import { isRecord } from '../../core/types.js';

const PAGE = 'https://www.chronopost.fr/tracking-no-cms/suivi-page';
const FRAGMENT = 'https://www.chronopost.fr/tracking-no-cms/suivi-colis';
const MAX_BYTES = 500_000;
// The tracking service's history stands without the estimate: it stays a small part of the budget.
const CEILING_MS = 4_000;
const FLOOR_MS = 500;
// "Date de livraison estimée<br/> 15/12/2026 de 08:00 à 13:00", the slot optional.
const ESTIMATE = /Date de livraison estim(?:é|&eacute;|&#x?e9;)e\s*(?:<br\s*\/?>\s*)*(\d{2})\/(\d{2})\/(\d{4})(?:\s+de\s+(\d{2}:\d{2})\s+(?:à|&agrave;|&#x?e0;)\s+(\d{2}:\d{2}))?/gi;

type Estimate = Pick<CarrierResult, 'expected_delivery' | 'expected_delivery_from'>;

/**
 * The delivery day, and its slot, that the public page's fragment gives the parcel `number`. A
 * fragment about another parcel, without an estimate or with two that disagree gives none.
 */
export function parseChronopostEstimate(payload: unknown, number: string): Estimate | null {
  if (!isRecord(payload) || typeof payload.top !== 'string' || payload.top.length > MAX_BYTES) return null;
  const top = payload.top;
  if (!new RegExp(`(?:^|[^0-9A-Z])${number}(?:$|[^0-9A-Z])`).test(top)) return null;
  // The banner repeats the estimate for small screens.
  const found = new Set([...top.matchAll(ESTIMATE)].map(([, day, month, year, from, to]) => {
    const date = `${year}-${month}-${day}`;
    return JSON.stringify(windowEstimate(from ? `${date} ${from}` : date, to ? `${date} ${to}` : date));
  }));
  if (found.size !== 1) return null;
  const estimate = JSON.parse([...found][0]!) as Estimate;
  return estimate.expected_delivery ? estimate : null;
}

/**
 * Asks the public tracking page's fragment for the estimate the tracking service lacks. The
 * fragment answers a request that comes from its page; Cloudflare refuses one without it.
 */
export async function fetchChronopostEstimate(number: string, options: { signal?: AbortSignal; remainingMs: number;
  fetcher?: typeof fetch; userAgent: string }): Promise<Estimate | null> {
  const allowance = Math.min(CEILING_MS, Math.floor(options.remainingMs));
  if (allowance < FLOOR_MS || options.signal?.aborted) return null;
  const query = new URLSearchParams({ listeNumerosLT: number, langue: 'fr' });
  const { bytes } = await fetchBounded(`${FRAGMENT}?${query}`, { signal: options.signal,
    headers: { Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest',
      Referer: `${PAGE}?${query}`, 'User-Agent': options.userAgent } },
  { provider: 'Chronopost estimate', timeoutMs: allowance, maxBytes: MAX_BYTES, fetcher: options.fetcher });
  return parseChronopostEstimate(parseJsonBytes(bytes, 'Chronopost estimate'), number);
}
