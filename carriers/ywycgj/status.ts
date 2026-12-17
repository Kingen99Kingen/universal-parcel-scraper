import type { Stage } from '../../core/status/index.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';

/**
 * The line that carries some Niumai firms' parcels abroad names the country it sends the parcel to: "Acceptance, Sent
 * To …", a day after the firm's sorting centre sent the parcel on, so a hand-over on the way, not the acceptance.
 */
export const NIUMAI_SENT_TO = /^Acceptance,\s*Sent To\s+([A-Z][A-Z .'-]{1,40})$/i;

/**
 * The map of every firm on Niumai's order system, which words its rows alike. Rows it does not read take the shared
 * wording rules.
 */
export const statusMap: CarrierStatusMap = {
  stage: (_code, wording): Stage | undefined => (NIUMAI_SENT_TO.test(wording) ? 'in_transit' : undefined),
  gaps: [],
};
