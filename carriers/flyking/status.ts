import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

interface Entry { readonly wording: string; readonly stage?: string; readonly code?: string }
const ENTRIES: readonly Entry[] = statuses.entries;

const PLACEHOLDER = /\\\{place\\\}/g;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The tracker words a scan as its step, then the place the step names: the branch a note is
 * booked for, the hub it is forwarded to, the delivery area. The map is the wordings recorded in
 * `statuses.json`, whose `{place}` stands for that place.
 */
const WORDINGS: readonly (readonly [RegExp, Stage])[] = ENTRIES.flatMap((entry) => entry.stage && !entry.code ? [[
  new RegExp(`^${escape(normalizeStatusWording(entry.wording)).replace(PLACEHOLDER, '.{1,80}')}$`, 'u'),
  entry.stage as Stage,
] as const] : []);

/** Flyking's state for a note, the class of the badge beside its number, by the entries with a `state-` code. */
const STATES: ReadonlyMap<string, Stage> = new Map(ENTRIES
  .flatMap((entry) => entry.code?.startsWith('state-') && entry.stage ? [[entry.code.slice(6), entry.stage as Stage] as const] : []));

function mapped(wording: string): Stage | undefined {
  return WORDINGS.find(([pattern]) => pattern.test(wording))?.[1];
}

/** A scan's stage: the map, else the shared wording rules, else nothing. */
export function flykingStage(description: string): ClassifiedWording | null {
  const stage = mapped(normalizeStatusWording(description));
  if (stage) return { stage, source: 'carrier_map' };
  const worded = classifyWording(description, 'in_transit');
  return worded.source === 'none' ? null : worded;
}

/** The stage of Flyking's own state for a note, which stands when its newest scan has none. */
export function flykingStateStage(state: string): Stage | undefined {
  return STATES.get(state);
}

export const statusMap: CarrierStatusMap = {
  // Scans come without a code; only the note's state, the badge's class, has one.
  stage: (code, wording) => (code ? STATES.get(code.replace(/^state-/, '')) : mapped(wording)),
  gaps: [],
  wholeWording: true,
};
