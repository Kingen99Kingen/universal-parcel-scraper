import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

type Entry = { code?: string; wording: string; stage: string };
const ENTRIES = statuses.entries as readonly Entry[];

/**
 * The stages of the operation types ID Express's tracker page labels, as `statuses.json` records
 * them. The page shows a row of any other type without a label.
 */
const CODES: ReadonlyMap<string, Stage> = new Map(ENTRIES.filter((entry) => entry.code !== undefined)
  .map((entry) => [entry.code!, entry.stage as Stage]));

/**
 * The labels of the tracker's pages, current and former, by `normalizeStatusWording` wording. A
 * label opens its sentence: a place, a courier, a signer or a reason can follow it.
 */
const LABELS: readonly (readonly [string, Stage])[] = [...new Map(ENTRIES
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage] as const))]
  // The longest label first, so "paket retur sudah diterima" is not read as "paket".
  .sort(([a], [b]) => b.length - a.length);

/** The stage of an operation type the page labels. */
export function idExpressCodeStage(code: string): Stage | undefined {
  return CODES.get(code);
}

/** The stage of a sentence the tracker opens with one of its labels, in `normalizeStatusWording` form. */
export function idExpressWordingStage(wording: string): Stage | undefined {
  return LABELS.find(([label]) => wording === label || wording.startsWith(`${label} `))?.[1];
}

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code === null ? undefined : idExpressCodeStage(code)) ?? idExpressWordingStage(wording),
  gaps: [],
};
