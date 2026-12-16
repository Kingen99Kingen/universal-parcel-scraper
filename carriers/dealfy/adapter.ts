import type { AdapterFactory } from '../../core/adapter/index.js';
import { GfsExpressTracker, type GfsTenant } from '../gfs-express/adapter.js';

export const PROVIDER = 'Dealfy';
const DEALFY: GfsTenant = { carrier: 'dealfy', provider: PROVIDER };

/**
 * Dealfy's tracker asks the gateway of Fordeal's group only with a Turnstile token. GFS Express's host of the
 * same gateway answers the same call without one, with the same record, so this is GFS's reader under Dealfy's name.
 */
export class DealfyTracker extends GfsExpressTracker {
  constructor(options: ConstructorParameters<typeof GfsExpressTracker>[0] = {}) { super(options, DEALFY); }
}

// No recognition: the gateway answers every carrier of the group, so it cannot tell a Dealfy number from GFS's.
export const adapter: AdapterFactory = environment => {
  const tracker = new DealfyTracker({ fetcher: environment.fetcher, recorder: environment.recorder, userAgent: environment.userAgent });
  return { id: 'dealfy', recordsSteps: true, steps: ['direct'], track: (input, context) => tracker.fetch(input.number, context) };
};
