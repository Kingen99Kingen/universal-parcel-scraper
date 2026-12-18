import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { normalizeStatusWording } from '../../core/status/statusMap.js';
import { jAndTDeEnglish } from './language.js';

/**
 * J&T Express Germany's scans, which the adapter words in the reader's language from the English it
 * reads (`jAndTDeWorded`). At one instant, a scan worded in one language takes over the row stored in
 * another when both word the same English sentence, with places and provider codes that agree.
 */
export const jAndTDeIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'j-and-t-de',
  storedSources: ['j-and-t-de'],
  requireProviderCode: false,
  matchEachScan: true,
  matches: (incoming: SameInstantScan, stored: SameInstantScan) => {
    if (normalizeStatusWording(incoming.description) === normalizeStatusWording(stored.description)) return false;
    const english = jAndTDeEnglish(incoming.description);
    return english !== undefined && english === jAndTDeEnglish(stored.description)
      && incoming.location.trim() === stored.location.trim()
      && (!incoming.providerCode || !stored.providerCode || incoming.providerCode === stored.providerCode);
  },
};
