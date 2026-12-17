import type { SameInstantIdentityPolicy, SameInstantScan } from '../../core/catalog/eventIdentity.js';
import { pduBareCode } from './status.js';

const wording = (scan: SameInstantScan) => scan.description.replace(/\s+/g, ' ').trim().toLowerCase();

/** One scan read twice: the same wording and place, and codes that agree when both carry one. */
function sameScan(incoming: SameInstantScan, stored: SameInstantScan): boolean {
  return wording(incoming) !== '' && wording(incoming) === wording(stored)
    && incoming.location.trim() === stored.location.trim()
    && (!incoming.providerCode || !stored.providerCode || incoming.providerCode === stored.providerCode);
}

// A scan stored under the bare code PDU passed on, as Moovin's "INROUTE", keeps its row once worded as the code
// stands for.
export const sameInstantIdentityPolicy: SameInstantIdentityPolicy = {
  sourceCarrierId: 'pdu', storedSources: ['pdu'], requireProviderCode: false, matchEachScan: true,
  matches: (incoming, stored) => sameScan(incoming, stored)
    || sameScan(incoming, { ...stored, description: pduBareCode(stored.description)?.wording ?? stored.description }),
};
