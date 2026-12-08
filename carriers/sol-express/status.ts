import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

// The tracker's English status wordings, whole, with the stage each means. They carry no code.
const WORDINGS: ReadonlyMap<string, Stage> = new Map(statuses.entries
  .map(entry => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

function mapped(wording: string): Stage | undefined {
  return WORDINGS.get(normalizeStatusWording(wording));
}

/** A status's stage from the map, else the shared rules on it, else nothing, which keeps it visible for review. */
export function solExpressStage(wording: string): ClassifiedWording | null {
  const stage = mapped(wording);
  if (stage) return { stage, source: 'carrier_map' };
  const worded = classifyWording(wording, 'in_transit');
  return worded.source === 'none' ? null : worded;
}

export const statusMap: CarrierStatusMap = { stage: (_code, wording) => mapped(wording), gaps: [], wholeWording: true };
