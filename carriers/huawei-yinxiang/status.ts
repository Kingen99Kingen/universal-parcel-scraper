import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

/**
 * A row's key: its `normalizeStatusWording` wording with the flight's days and times, and the airports its legs name,
 * read as ellipses: "货物已抵 … 中转，换乘二程，预计 … 起飞，续飞 …；漏接自动改配 Arrived … transit, …".
 */
const rowKey = (wording: string): string => normalizeStatusWording(wording)
  .replace(/\d{1,2}月\d{1,2}日 \d{1,2}:\d{2}/g, '…')
  .replace(/\b[a-z]{3}\.\d{1,2}(?: \d{1,2}:\d{2})?/g, '…')
  .replace(/\d{1,2}\.\d{1,2}/g, '…')
  .replace(/(?<=(?:飞往|已抵|续飞|en route to|arrived|continuing to|to) )[a-z]{3}\b/g, '…');

interface Entry { readonly wording: string; readonly stage?: string; readonly note?: string }
const ENTRIES: readonly Entry[] = statuses.entries;

/** The rows the line words in Chinese and English, which carry no code, as `statuses.json` records them. */
const WORDINGS: ReadonlyMap<string, Stage> = new Map(ENTRIES.filter((entry) => entry.stage)
  .map((entry) => [rowKey(entry.wording), entry.stage as Stage]));
// Rows recorded without a stage, such as a flight's estimated departure: notices that move nothing.
const NOTICES: ReadonlyMap<string, string> = new Map(ENTRIES.filter((entry) => !entry.stage)
  .map((entry) => [rowKey(entry.wording), entry.note!]));

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code ? undefined : WORDINGS.get(rowKey(wording))),
  gaps: [],
  gapNote: (code, wording) => (code ? undefined : NOTICES.get(rowKey(wording))),
};

/** A row's stage: the map, else the shared wording rules, else nothing; a notice has none. */
export function huaweiYinxiangStage(description: string): ClassifiedWording | null {
  const key = rowKey(description);
  const mapped = WORDINGS.get(key);
  if (mapped) return { stage: mapped, source: 'carrier_map' };
  if (NOTICES.has(key)) return null;
  const worded = classifyWording(description, 'in_transit');
  return worded.source !== 'none' ? worded : null;
}
