import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap, type IntentionalStatusGap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

/**
 * Four Seasons Fly's status codes, as the tracking page's script names them, and the scan wordings seen. A code states
 * the parcel's status, not a scan's: scans carry only their wording, which the map reads, else the shared rules.
 */
interface Entry { readonly code?: string; readonly wording: string; readonly stage?: string; readonly note: string }

const STAGES = new Map<string, Stage>();
const WORDINGS = new Map<string, Stage>();
const gaps: IntentionalStatusGap[] = [];
for (const { code, wording, stage, note } of statuses.entries as readonly Entry[]) {
  if (!code) WORDINGS.set(normalizeStatusWording(wording), stage as Stage);
  else if (stage) STAGES.set(code, stage as Stage);
  else gaps.push({ code, note });
}

// The line's data row opens with the city it was written in: "Shenzhen, Shipping information received".
const CITY = /^[a-z][a-z .'-]{1,40}, (?=shipping information received$)/;

/** The stage of a parcel's status code; the page shows any other code as in transit, which says nothing more. */
export const fourSeasonsStage = (code: string): Stage | undefined => STAGES.get(code);

/** The stage the map gives a scan's wording, a city at its head read as "…", or undefined for wording it does not list. */
export const fourSeasonsScanStage = (wording: string): Stage | undefined => {
  const normalized = normalizeStatusWording(wording);
  return WORDINGS.get(normalized.replace(CITY, '…, '));
};

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code ? STAGES.get(code) : fourSeasonsScanStage(wording)),
  gaps,
};
