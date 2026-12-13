import type { AdapterFactory } from '../../core/adapter/index.js';
import { FreightAeroTracker, type FreightAeroAirline } from '../biman-bangladesh/freightAero.js';

/** PIA's cargo, PK, whose air waybills start with 214. */
export const PIA: FreightAeroAirline = { provider: 'pia-cargo', name: 'PIA', code: 'PK', prefix: '214' };

// No recognition: every airline's waybills share the format, so no detection rule offers PIA Cargo.
export const adapter: AdapterFactory = environment => {
  const tracker = new FreightAeroTracker(environment, PIA);
  return { id: PIA.provider, steps: ['trawl'], recordsSteps: true, track: (input, context) => tracker.fetch(input.number, context) };
};
