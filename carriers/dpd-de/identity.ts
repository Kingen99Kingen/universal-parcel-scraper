import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { normalizeStatusWording } from '../../core/status/statusMap.js';
import { API_LABELS, statusMap as dpd } from '../dpd/status.js';
import { dpdAtMappedStage } from '../dpd-at/status.js';
import { dpdDeEnglish } from './language.js';

const place = (value: string) => value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('de-DE');

// A unit abroad names a German depot "Musterstadt - DE (depot 0100)" where the app says "Musterstadt, DE".
const unitPlace = (value: string) => place(value).replace(/^(.+) - ([a-z]{2}) \(depot \d+\)$/, '$1, $2');

// The guest API's hand-over is the first depot's scan, which the app calls "In transit.":
// DPD's map leaves the hand-over unstaged, so its wording reads as accepted. The app reads
// that scan as accepted before anything moved the parcel, where DPD Austria's copy is on the way.
// A scan worded for the reader reads as its English (`dpdDeEnglish`).
const handOver = (other: SameInstantScan, app: SameInstantScan) => (dpdDeEnglish(null, app.description) ?? app.description).replace(/\s+/g, ' ').trim().toLowerCase() === 'in transit.'
  && (other.providerCode === 'PARCEL_HANDED' || (app.stage === 'accepted' && other.stage === 'in_transit' && service(other) === 'austria'));

// The codes of DPD's own scans that a verified guest reply gives, mapped or left unmapped on purpose.
const GAP_CODES: ReadonlySet<string> = new Set(dpd.gaps.flatMap((gap) => (gap.code ? [gap.code] : [])));

// A verified guest reply names a scan by its code, the unverified one by its milestone, at the same clock.
const TWINS: ReadonlyMap<string, string> = new Map([
  ['ENA', 'ORDER_CREATED'], ['CNA', 'ORDER_CREATED'], ['ORI', 'PARCEL_HANDED'], ['HUS', 'IN_TRANSIT'],
  ['DLI', 'AT_DELIVERY_CENTER'], ['DLO', 'PARCEL_OUT_FOR_DELIVERY'], ['DODEI', 'AVAILABLE_FOR_COLLECTION'],
  ['DEY', 'DELIVERED'], ['DODEY', 'DELIVERED'],
]);

type Service = 'app' | 'milestone' | 'scan' | 'austria' | 'unit';

// The service a scan came from: the app's carry no code; the guest API's its milestone unverified and
// DPD's scan code verified; DPD Austria's, asked once the parcel is there, myDPD's name for their state
// (carriers/dpd-at); and another unit's abroad, such as Chronopost's in France, that unit's own code.
function service({ providerCode }: SameInstantScan): Service {
  if (!providerCode) return 'app';
  const code = providerCode.toUpperCase();
  if (Object.hasOwn(API_LABELS, code)) return 'milestone';
  if (dpdAtMappedStage(code)) return 'austria';
  return dpd.stage(code, '') !== undefined || GAP_CODES.has(code) ? 'scan' : 'unit';
}

const HAND_OVER_STAGES: ReadonlySet<string> = new Set(['accepted', 'in_transit']);

// A unit abroad relays DPD's scans of the parcel at their second, in its own words, places and stages:
// DPD's hand-over is its drop-off, collection or depot scan, read as accepted or on the way. DPD's coded
// scans name each depot their own way, so the app's, dated to the minute, alone need the same place.
function unitCopy(incoming: SameInstantScan, stored: SameInstantScan, app: boolean): boolean {
  const [location, saved] = [unitPlace(incoming.location), unitPlace(stored.location)];
  return (incoming.stage === stored.stage || (HAND_OVER_STAGES.has(incoming.stage) && HAND_OVER_STAGES.has(stored.stage)))
    && (!app || location === saved || !location || !saved);
}

const twins = (scan: SameInstantScan, milestone: SameInstantScan) => TWINS.get(scan.providerCode.toUpperCase()) === milestone.providerCode.toUpperCase();

// A scan's English: the adapter words scans for a reader of German or French (`dpdDeWorded`).
const english = ({ providerCode, description }: SameInstantScan) => normalizeStatusWording(dpdDeEnglish(providerCode || null, description) ?? description);

// One scan worded in two languages, read on two lookups by readers of each: the same English sentence and code, at the same place.
const otherLanguage = (incoming: SameInstantScan, stored: SameInstantScan) =>
  normalizeStatusWording(incoming.description) !== normalizeStatusWording(stored.description)
  && english(incoming) === english(stored)
  && (incoming.providerCode || '').toUpperCase() === (stored.providerCode || '').toUpperCase()
  && place(incoming.location) === place(stored.location);

// The app service, the guest API, DPD Austria and a unit abroad answer apart and
// date one scan to the minute or to the second, in their own wording. Only the guest
// API's unverified reply names no place. A scan from one service matches a stored
// scan from another at the same stage, or the hand-over in either's words, and at
// the same place, or where one of them names none. The guest API's two replies
// match by DPD's pairs of code and milestone, and a unit's copy as `unitCopy` reads it. A scan worded
// in one language takes over the row stored in another.
function matches(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  if (otherLanguage(incoming, stored)) return true;
  const [one, other] = [service(incoming), service(stored)];
  if (incoming.stage === '' || one === other) return false;
  if (one === 'unit' || other === 'unit') {
    return one !== 'austria' && other !== 'austria' && unitCopy(incoming, stored, one === 'app' || other === 'app');
  }
  const [location, saved] = [place(incoming.location), place(stored.location)];
  if (!(location === saved || !location || !saved)) return false;
  if (one === 'scan' && other === 'milestone') return twins(incoming, stored);
  if (one === 'milestone' && other === 'scan') return twins(stored, incoming);
  return incoming.stage === stored.stage || handOver(incoming, stored) || handOver(stored, incoming);
}

// A unit abroad's scans, which a release dates on that unit's clock rather than Germany's, keep their rows.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'dpd-de', storedSources: ['dpd-de'], requireProviderCode: false, matchEachScan: true, matches, matchWithinMinute: true,
  matchWallClock: true,
};
