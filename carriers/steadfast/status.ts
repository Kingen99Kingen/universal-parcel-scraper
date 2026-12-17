import { classifyWording, type ClassifiedWording, type Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';

/**
 * The tracking page words each row as a sentence, some with the hub, the dispatch or the sorter
 * they name. The map reads the sentences `statuses.json` records, in `normalizeStatusWording` form.
 */
const WORDINGS: readonly (readonly [RegExp, Stage])[] = [
  [/^consignment created by .{1,40}$/u, 'registered'],
  // Steadfast approves the merchant's consignment, which then waits for its pickup.
  [/^(?:consignment )?status has been updated as pending\.?$/u, 'registered'],
  [/^(?:consignment |lot no: \d{1,4} )?sent to .{1,80}?\.? +dispatch id: \d{1,12}$/u, 'in_transit'],
  [/^(?:consignment has been )?received at .{1,80}?\.(?: by sorter no: \d{1,4}\.)?$/u, 'in_transit'],
  [/^assigned to rider\.?$/u, 'out_for_delivery'],
  // The rider hands the parcel back to the hub without delivering it.
  [/^removed from assignlist\.?$/u, 'in_transit'],
  [/^consignment has been marked as delivered by rider\.?$/u, 'delivered'],
  [/^consignment has been listed for reversed back\.?$/u, 'returned'],
];

const GAPS: readonly (readonly [RegExp, string])[] = [
  [/^rider note: /u, "The rider's own note beside an attempt, such as an unanswered call, moves nothing."],
  [/^lot id: \d{1,4} has been removed from dispatch list\. dispatch id: \d{1,12}$/u, 'A lot taken off a dispatch list leaves the parcel where it is.'],
  [/^cancellation request has been sent\.?$/u, "The sender's cancellation request moves nothing until the parcel is listed to go back."],
  [/^sender requested to resend\.?$/u, "The sender's request to deliver again moves nothing until the parcel goes out again."],
];

/** The badge beside the tracking code, by its label, which stands when the page lists no row. */
const BADGES: ReadonlyMap<string, Stage> = new Map([['delivered', 'delivered'], ['cancelled', 'exception']]);

function mapped(wording: string): Stage | undefined {
  return WORDINGS.find(([pattern]) => pattern.test(wording))?.[1];
}

/** A row's stage: the map, else the shared wording rules unless the map leaves it without one, else nothing. */
export function steadfastStage(description: string): ClassifiedWording | null {
  const wording = normalizeStatusWording(description);
  const stage = mapped(wording);
  if (stage) return { stage, source: 'carrier_map' };
  if (GAPS.some(([pattern]) => pattern.test(wording))) return null;
  const worded = classifyWording(description, 'in_transit');
  return worded.source === 'none' ? null : worded;
}

/** The stage of the badge's label, for a page without rows. */
export function steadfastBadgeStage(label: string): Stage | undefined {
  return BADGES.get(label.trim().toLowerCase());
}

export const statusMap: CarrierStatusMap = {
  stage: (code, wording) => (code ? BADGES.get(code.replace(/^badge-/, '')) : mapped(wording)),
  gaps: [],
  gapNote: (code, wording) => (code ? undefined : GAPS.find(([pattern]) => pattern.test(wording))?.[1]),
  wholeWording: true,
  returnTrip: 'Once Steadfast lists a parcel to go back, its later moves take it back to the merchant.',
};
