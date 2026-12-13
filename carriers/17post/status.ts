import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

/** 17Post's rows, which carry no code, by the `normalizeStatusWording` wording `statuses.json` records. */
const WORDINGS: ReadonlyMap<string, Stage> = new Map((statuses.entries as readonly { wording: string; stage: string }[])
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code ? undefined : WORDINGS.get(normalizeStatusWording(wording))),
  gaps: [],
};

/** A row's stage: the map, else the shared wording rules, else nothing. */
export function seventeenPostStage(description: string): ClassifiedWording | null {
  const mapped = WORDINGS.get(normalizeStatusWording(description));
  if (mapped) return { stage: mapped, source: 'carrier_map' };
  const worded = classifyWording(description, 'in_transit');
  return worded.source !== 'none' ? worded : null;
}
