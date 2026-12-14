import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { matchesRereadLocation } from '../../core/catalog/locationIdentity.js';
import { uspsPlaceBefore, withoutCountryCode, withoutRelayedLabel, withoutRelayedPlace, withoutRepeat, withoutZipCode } from './place.js';

const wording = (description: string) => description.replace(/\s+/g, ' ').trim().toLowerCase();

// A post office's town and state, whose place earlier releases dropped with its ZIP code.
const POST_OFFICE_TOWN = /^[A-Z][A-Z .'-]{0,40}, [A-Z]{2}$/;

/**
 * One scan, by its wording and place, or a post office's town and state where the row was stored without a place.
 * Shouwu's scans have no code.
 */
function sameScan(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  const read = wording(incoming.description);
  const place = incoming.location.trim(), storedPlace = stored.location.trim();
  return read !== '' && (read === wording(stored.description) || read === wording(withoutRelayedPlace(stored.description.trim()))
    || read === wording(withoutRepeat(stored.description)) || read === wording(withoutRelayedLabel(stored.description)))
    && (place === storedPlace || (storedPlace === '' && POST_OFFICE_TOWN.test(place)));
}

/**
 * A USPS row stored with its place before its wording: a facility's under that place, a post office's, whose ZIP
 * code dropped its place, without one. The scan shows the wording alone, under the place without the ZIP code.
 */
function sameUspsScan(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  const description = stored.description.trim();
  const place = uspsPlaceBefore(description);
  return place !== undefined && wording(incoming.description) === wording(description.slice(place.length + 2))
    && incoming.location.trim() === withoutZipCode(place) && stored.location.trim() === (/\d/.test(place) ? '' : place);
}

// Earlier releases read each epoch as the scan's instant. It is the scan's wall
// clock read on Beijing time, so a scan abroad now shows that wall clock under
// its place's offset and takes over the row stored from it. A row stored with
// the country's code before its place is taken over by the place without it,
// and a FedEx row stored with its town and postcode before its wording by the
// wording without them. A row stored with its wording said twice is taken over by
// the wording said once, a relayed sentence stored between its country's code
// and Shouwu's label by the sentence alone, and a USPS row stored with its place
// before its wording by the wording alone. A row stored without the place a ZIP
// code dropped is taken over under the post office's town and state.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'shouwu', storedSources: ['shouwu'], requireProviderCode: false, matchEachScan: true,
  matches: (incoming, stored) => sameScan(incoming, stored) || sameUspsScan(incoming, stored)
    || matchesRereadLocation(incoming, stored, withoutCountryCode),
  relabelledFrom: 'Asia/Shanghai',
};
