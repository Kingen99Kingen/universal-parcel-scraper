import type { AdapterFactory } from '../../core/adapter/index.js';
import { FreightAeroTracker, type FreightAeroAirline } from '../biman-bangladesh/freightAero.js';

/** Air Algérie's cargo, AH, whose air waybills start with 124. */
export const AIR_ALGERIE: FreightAeroAirline = { provider: 'air-algerie-cargo', name: 'Air Algérie', code: 'AH', prefix: '124' };

// No recognition: every airline's waybills share the format, so no detection rule offers Air Algérie Cargo.
export const adapter: AdapterFactory = environment => {
  const tracker = new FreightAeroTracker(environment, AIR_ALGERIE);
  return { id: AIR_ALGERIE.provider, steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input.number, context) };
};
