import type { AdapterFactory } from '../../core/adapter/index.js';
import { HualeiTracker, type HualeiTenant } from '../gzyl/hualei.js';

/** CosmoXX's own site, whose tracking page asks `/api/track`, a relay of its Hualei tenant's track interface. */
export const ORIGIN = 'https://www.cosmoxx.cn';

/**
 * No CosmoXX record has been seen, so the tenant names no number shape, partner or wording of its own: the
 * shared rules stage the rows they read. Rows a partner abroad writes can come on its clock, which the record does
 * not name, so every row keeps its wall clock.
 */
export const TENANT: HualeiTenant = {
  carrier: 'cosmoxx', provider: 'CosmoXX', origin: ORIGIN, trackPath: '/api/track',
  stage: () => undefined, wallClocks: true, trackOnly: true,
};

export const adapter: AdapterFactory = (environment) => {
  const tracker = new HualeiTracker(TENANT, { fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return {
    id: 'cosmoxx', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => tracker.fetch(input.number, context),
    recognize: (number, context) => tracker.recognize(number, context),
  };
};
