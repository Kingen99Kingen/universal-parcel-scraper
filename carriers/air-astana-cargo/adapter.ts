import type { AdapterFactory } from '../../core/adapter/index.js';
import { FreightAeroTracker, type FreightAeroAirline } from '../biman-bangladesh/freightAero.js';

/** Air Astana's cargo, KC, whose air waybills start with 465. */
export const AIR_ASTANA: FreightAeroAirline = { provider: 'air-astana-cargo', name: 'Air Astana', code: 'KC', prefix: '465' };

// No recognition: every airline's waybills share the format, so no detection rule offers Air Astana Cargo.
export const adapter: AdapterFactory = environment => {
  const tracker = new FreightAeroTracker(environment, AIR_ASTANA);
  return { id: AIR_ASTANA.provider, steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input.number, context) };
};
