import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { matchesDroppedLocation } from '../../core/catalog/locationIdentity.js';
import { dpdFranceFrench } from './language.js';
import { comparableText } from './status.js';

/** Whether a row's location cell states the delivery instead of a depot: "Livré au destinataire". */
export function isDeliveryStatusCell(location: string): boolean {
  return comparableText(location) === 'livre au destinataire';
}

// A row worded for a reader of another language reads as its French (`dpdFranceWorded`).
function inFrench(scan: SameInstantScan): SameInstantScan {
  const french = dpdFranceFrench(scan.description);
  return french === undefined ? scan : { ...scan, description: french };
}

/** One row worded in two languages, read on two lookups by readers of each: the same French sentence and place. */
function otherLanguage(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  const wording = (scan: SameInstantScan) => comparableText(scan.description);
  return wording(incoming) !== '' && wording(incoming) !== wording(stored)
    && wording(inFrench(incoming)) === wording(inFrench(stored)) && incoming.location.trim() === stored.location.trim();
}

// Scans stored with that status as their location lose it and keep their row, and a row read in
// one language takes over the row stored in the other.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'dpd-fr', storedSources: ['dpd-fr'], requireProviderCode: false,
  matchEachScan: true,
  matches: (incoming, stored) => matchesDroppedLocation(inFrench(incoming), inFrench(stored), isDeliveryStatusCell)
    || otherLanguage(incoming, stored),
};
