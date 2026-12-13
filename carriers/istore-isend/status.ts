import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

const WORDINGS = new Map<string, Stage>(statuses.entries.filter((entry) => entry.stage)
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

/** The stage of a warehouse step, a delivery status or a courier scan, by its wording. */
export function istoreIsendStage(wording: string | null): Stage | undefined {
  return wording ? WORDINGS.get(normalizeStatusWording(wording)) : undefined;
}

export const statusMap: CarrierStatusMap = {
  stage: (_code, wording) => istoreIsendStage(wording),
  gaps: [{ wording: '2nd attempt', note: 'The page does not say whether the second attempt is under way or has failed.' }],
};
