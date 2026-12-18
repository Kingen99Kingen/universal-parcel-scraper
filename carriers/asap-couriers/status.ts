import type { Stage } from '../../core/status/index.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

/** Lower case without accents or final sigma, so either spelling matches. */
const key = (wording: string): string => wording.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ')
  .replace(/\s+/g, ' ').trim().replace(/\.$/, '');

// The reason codes the tracking page's script names, with its Greek label for each.
const CODED: ReadonlyMap<string, { stage: Stage; wording: string }> = new Map(statuses.entries
  .filter((entry) => entry.confirmedBy === 'bundle').map((entry) => [entry.code, { stage: entry.stage as Stage, wording: entry.wording }]));
// Every code and wording recorded, the tracker's own descriptions beside the script's labels.
const WORDED: ReadonlyMap<string, Stage> = new Map(statuses.entries.map((entry) => [`${entry.code} ${key(entry.wording)}`, entry.stage as Stage]));
// The tracker gives 302, the script's failed delivery, to a scheduled delivery too, so it stages only by its wording.
const WORDING_ONLY = new Set(['302']);

/** The script's Greek label for a reason code. */
export const asapReasonText = (code: string): string | undefined => CODED.get(code)?.wording;

/** The stage ASAP Couriers' map gives a reason code and its wording: the wording recorded for it, else the code's. */
export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => {
    if (!code) return undefined;
    return WORDED.get(`${code} ${key(wording)}`) ?? (WORDING_ONLY.has(code) ? undefined : CODED.get(code)?.stage);
  },
  gaps: [],
};
