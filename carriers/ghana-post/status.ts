import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';

/** The foreign table's rows open with a two-letter event code; the local table's rows are wording alone. */
const CODES: ReadonlyMap<string, Stage> = new Map([
  ['OK', 'delivered'],
  ['WC', 'out_for_delivery'],
  ['TR', 'in_transit'],
  ['DF', 'in_transit'],
  // Released from customs: the parcel goes on its way.
  ['CR', 'in_transit'],
]);
const WORDINGS: ReadonlyMap<string, Stage> = new Map(([
  ['ITEM RECIEVED AT ORIGIN FACILTY', 'accepted'],
] as const).map(([wording, stage]) => [normalizeStatusWording(wording), stage]));

export function ghanaPostStage(code: string | null, wording: string): Stage | undefined {
  return code ? CODES.get(code) : WORDINGS.get(normalizeStatusWording(wording));
}
export const statusMap: CarrierStatusMap = { stage: (code, wording) => ghanaPostStage(code, wording), gaps: [], wholeWording: true };
