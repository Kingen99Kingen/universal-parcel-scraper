import type { AdapterFactory } from '../../core/adapter/index.js';
import { HualeiTracker, type HualeiTenant } from '../gzyl/hualei.js';

/** Haijin International Logistics's tenant of the Hualei platform, which its site relays under `/api`. */
export const ORIGIN = 'https://hjgjwl.com/api';

/**
 * No Haijin International Logistics record has been seen, so the tenant names no number shape, partner or wording of its own: the
 * shared rules stage the rows they read. Rows a partner abroad writes can come on its clock, which the record does
 * not name, so every row keeps its wall clock.
 */
export const TENANT: HualeiTenant = {
  carrier: 'haijin-international', provider: 'Haijin International Logistics', origin: ORIGIN,
  stage: () => undefined, wallClocks: true,
};

export const adapter: AdapterFactory = (environment) => {
  const tracker = new HualeiTracker(TENANT, { fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'haijin-international', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
    recognize: (number, context) => tracker.recognize(number, context),
  };
};
