import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { matchesLocationEnrichment } from '../../core/catalog/locationIdentity.js';
import { mondialRelayFrench } from './language.js';

const normalized = (value: string) => value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');

/** A scan as the website words it in French, when the reader's language worded it otherwise. */
function inFrench(scan: SameInstantScan): SameInstantScan {
  const french = scan.providerCode ? undefined : mondialRelayFrench(scan.description, scan.location);
  return french === undefined ? scan : { ...scan, description: french };
}

/** One scan worded for readers of two languages, at the same place. */
function otherLanguage(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  return !incoming.providerCode && !stored.providerCode
    && normalized(incoming.description) !== normalized(stored.description)
    && incoming.location.trim() === stored.location.trim()
    && normalized(inFrench(incoming).description) === normalized(inFrench(stored).description);
}

// Scans stored before their logistics site became their location keep their
// instant, wording and stage, and gain the site in place. A scan worded in the
// reader's language is the same scan as its French one.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'mondial-relay', storedSources: ['mondial-relay'], requireProviderCode: false,
  matchEachScan: true,
  matches: (incoming, stored) => matchesLocationEnrichment(inFrench(incoming), inFrench(stored)) || otherLanguage(incoming, stored),
};
