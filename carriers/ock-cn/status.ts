import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

// The rows seen, by their wording.
const ROWS: ReadonlyMap<string, Stage> = new Map(statuses.entries.map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

/** A row's stage: OCK's rows by their recorded wording, else the shared wording rules, else nothing. */
export function ockStage(wording: string): ClassifiedWording | null {
  const seen = ROWS.get(normalizeStatusWording(wording));
  if (seen) return { stage: seen, source: 'carrier_map' };
  const worded = classifyWording(wording, 'in_transit');
  return worded.source === 'none' ? null : worded;
}

export const statusMap: CarrierStatusMap = {
  stage: (_code, wording) => ROWS.get(normalizeStatusWording(wording)),
  gaps: [],
};
