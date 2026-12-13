import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

/** The order's statuses by codename, with the page's Spanish label and the stage each gives, as statuses.json records them. */
const CODES: ReadonlyMap<string, { wording: string; stage: Stage }> = new Map(statuses.entries
  .map((entry) => [entry.code, { wording: entry.wording, stage: entry.stage as Stage }]));
const WORDINGS: ReadonlyMap<string, Stage> = new Map(statuses.entries
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

/** The stage an order status gives, if the map knows it. */
export const liftitStage = (codename: string): Stage | undefined => CODES.get(codename)?.stage;

/** The page's label for an order status, if it has one. */
export const liftitLabel = (codename: string): string | undefined => CODES.get(codename)?.wording;

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code ? liftitStage(code) : WORDINGS.get(wording)),
  gaps: [],
};
