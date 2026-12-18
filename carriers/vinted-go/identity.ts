import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { matchesRereadLocation } from '../../core/catalog/locationIdentity.js';
import { vintedGoSentences } from './language.js';

/** A sorting centre's town and country as the adapter writes them, without a space before the comma. */
export function vintedGoPlace(location: string): string {
  return location.replace(/\s+,/g, ',');
}

const normalized = (value: string) => vintedGoPlace(value).replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');

/**
 * One sentence of the service worded in two of its languages, as a reader's
 * language words it: other words for the same sentence and slots, the point
 * aside, at the same place, under the same milestone when both name one.
 */
function translated(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  if (normalized(incoming.description) === normalized(stored.description)) return false;
  const sentences = vintedGoSentences(stored.description);
  return [...vintedGoSentences(incoming.description)].some((sentence) => sentences.has(sentence))
    && normalized(incoming.location) === normalized(stored.location)
    && (!incoming.providerCode || !stored.providerCode || incoming.providerCode === stored.providerCode);
}

// A scan stored with a space before its place's comma ("Example Town , FR") keeps its row, and so does a scan
// stored in another of the service's languages.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'vinted-go', storedSources: ['vinted-go'], requireProviderCode: false,
  matchEachScan: true,
  matches: (incoming, stored) => matchesRereadLocation(incoming, stored, vintedGoPlace) || translated(incoming, stored),
};
