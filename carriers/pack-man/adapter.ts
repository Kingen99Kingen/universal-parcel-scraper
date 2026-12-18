import { accepted, recognizeFromLookup, type AdapterFactory, type TrackingContext } from '../../core/adapter/index.js';
import { AsapTracker } from '../asap-couriers/adapter.js';
import { normalizePackManNumber } from './number.js';

/**
 * Pack-Man's vouchers, which ASAP Couriers' tracker holds now that pack-man.gr leads there: ASAP's lookup, for a
 * letter, a hyphen and eight digits, with its steps recorded as Pack-Man's.
 */
export const adapter: AdapterFactory = (environment) => {
  const tracker = new AsapTracker({ carrier: 'pack-man', fetcher: environment.fetcher, recorder: environment.recorder,
    userAgent: environment.userAgent });
  const read = async (number: string, context?: TrackingContext) => tracker.fetch(normalizePackManNumber(number), context);
  return {
    id: 'pack-man', recordsSteps: true, steps: ['direct', 'retry'],
    track: (input, context) => read(input.number, context),
    recognize: (number, context) => recognizeFromLookup(() => read(number, context),
      () => accepted(() => normalizePackManNumber(number))),
  };
};
