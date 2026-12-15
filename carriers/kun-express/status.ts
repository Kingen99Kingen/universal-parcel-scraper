import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

const WORDINGS = new Map<string, Stage>(statuses.entries.filter((entry) => entry.stage)
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

// USPS's explanation of a row copied without its status, which names the time: "Your item could not be delivered or
// returned to sender. As of … it is being forwarded to the USPS Mail Recovery Center …".
const MAIL_RECOVERY = /^your item could not be delivered or returned to sender\b.*\bforwarded to the usps mail recovery center\b/;

/**
 * The stage Kun Express's map gives one of its own rows, by its `normalizeStatusWording`
 * wording. The warehouse's departure can name its place after "货物离开" (the goods left). The
 * rows it copies from USPS that the map lists take its stages: the USPS acceptance comes after
 * the flight, long after the warehouse accepted the parcel, so it is transit. Other copied rows
 * are left to the shared wording rules.
 */
export function kunExpressStage(_code: string | null, wording: string): Stage | undefined {
  return WORDINGS.get(wording) ?? (wording.startsWith('货物离开') ? 'in_transit' : MAIL_RECOVERY.test(wording) ? 'exception' : undefined);
}

// Rows the map lists without a stage: a copied row left with its place alone.
const GAPS = statuses.entries.flatMap((entry) => (entry.stage ? [] : [{ wording: normalizeStatusWording(entry.wording), note: entry.note ?? '' }]));

export const statusMap: CarrierStatusMap = { stage: kunExpressStage, gaps: GAPS };
