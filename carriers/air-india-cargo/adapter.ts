import { icargoNeoAdapter, type IcargoNeoPortal } from '../china-airlines-cargo/icargoNeo.js';
import { activityStage, activityWording } from '../china-airlines-cargo/status.js';

/** Air India's iCargo Neo portal; its activity codes are read as China Airlines Cargo's, whose portal is the same product. */
export const AIR_INDIA: IcargoNeoPortal = {
  provider: 'air-india-cargo', name: 'Air India Cargo', prefix: '098', origin: 'https://aicargoportal.airindia.com',
  activityStage, activityWording,
};

// No recognition: every airline's waybills share the format, so no detection rule offers Air India Cargo.
export const adapter = icargoNeoAdapter(AIR_INDIA);
