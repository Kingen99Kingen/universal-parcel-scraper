import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

type Entry = { wording: string; stage?: string; note?: string };

const ENTRIES = statuses.entries as readonly Entry[];

const WORDINGS = new Map<string, Stage>(ENTRIES.filter((entry) => entry.stage)
  .map((entry) => [normalizeStatusWording(entry.wording), entry.stage as Stage]));

// Customs holding the parcel until its duties are paid, with their amount and currency ("81.97 EUR").
const DUTIES_PENDING = /^customs clearance delayed: (?:\d+(?:[.,]\d+)? [a-z]{3}|…) in duties pending payment\.?$/;
// The hub in the country the parcel flew to, which the row names: "Arrived at hub in <country>".
const DESTINATION_HUB = /^arrived at hub in (?:\p{L}[\p{L}\p{M}' .-]{1,40}|…)$/u;

/**
 * The rows of XYL-Ships's route templates, which its tracker writes for an order all at once from each template row's
 * day offset and time window (siking-track.com/api/swagger.json), a delivery on the order's planned day included. None
 * is a scan, the first and those whose clocks have passed included. Rows in other words, a flight's or customs', are
 * entered for the parcel alone.
 */
const TEMPLATE_ROWS = new Set([
  'Shipment inbound in sorting center', 'Departed from sorting center', 'Arrived at sorting warehouse', 'Leaving warehouse',
  'Hand over to transportation company', 'Departed from origin transportation center', 'Arrived at destination transportation center',
  'Released and the package is being transferred', 'The package is currently under inspection at locally ,awaiting release',
  'Arriving at the local sorting warehouse', 'Arrival at transportation partner department, waiting for processing',
  'Leaving transportation partner department, sent to the transit hub', 'Package is being transferred locally',
  'Arriving at the transit hub, waiting for distribution', 'Transfer again, send to the transportation partner department',
  'Leave the transit hub, transport to the destination city', 'Arriving at the destination city, about to distribute to the post office',
  'The courier has received this parcel for delivery and will set a delivery time shortly', 'Parcel currently being delivered', 'Delivered',
].map(normalizeStatusWording));

/** Whether a row is one of the route template's. */
export const templateRow = (wording: string): boolean => TEMPLATE_ROWS.has(normalizeStatusWording(wording));

export const xylShipsStage = (_code: string | null, wording: string): Stage | undefined => {
  const normalized = normalizeStatusWording(wording);
  return WORDINGS.get(normalized) ?? (DUTIES_PENDING.test(normalized) ? 'customs'
    : DESTINATION_HUB.test(normalized) ? 'in_transit' : undefined);
};

export const statusMap: CarrierStatusMap = {
  stage: xylShipsStage,
  gaps: ENTRIES.filter((entry) => !entry.stage).map((entry) => ({ wording: normalizeStatusWording(entry.wording), note: entry.note! })),
};
