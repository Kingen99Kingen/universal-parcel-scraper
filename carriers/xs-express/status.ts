import type { Stage } from '../../core/status/index.js';
import { statusWordings } from '../../core/status/english.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import { withoutEventKind } from '../gzyl/text.js';
import statuses from './statuses.json' with { type: 'json' };

export const ENTRIES: readonly { readonly code?: string; readonly wording: string; readonly stage: string | null }[] = statuses.entries;
const WORDINGS = statusWordings(ENTRIES);

/**
 * The stage Xinshu Logistics's map gives a row, by its `normalizeStatusWording` wording. The line's
 * own rows (`ARRIVAL`, `SHIPMENT`) share no wording with USPS's copies, so a kind code decides nothing.
 */
export function xsExpressStage(_code: string | null, wording: string): Stage | undefined {
  return WORDINGS.stage(wording);
}

export const statusMap: CarrierStatusMap = { stage: xsExpressStage, gaps: [] };

/**
 * One of its rows as a universal provider relays it under Xinshu's name: without the line-haul partner's kind of event,
 * as its own tracker is read (`withoutEventKind`), so that the two copies of the partner's row are one, at the stage the
 * map gives. A wording the map lacks has no entry.
 */
export function xsExpressRelayedScan(label: string): { stage: Stage; wording: string } | undefined {
  const wording = withoutEventKind(label);
  const stage = xsExpressStage(null, normalizeStatusWording(wording));
  return stage && { stage, wording };
}
