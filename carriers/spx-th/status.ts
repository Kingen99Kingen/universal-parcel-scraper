import type { Stage } from '../../core/status/index.js';
import { SPX_CODES, spxStatusMap } from '../spx-id/codes.js';

/**
 * SPX Thailand's tracker gives SPX's codes their shared stages, except the
 * arrival from abroad: its line says the parcel is at Thai customs for
 * inspection. A103, the delivery hub preparing to give the parcel to a
 * courier, is in transit, as in SPX's other markets.
 */
export const statusMap = spxStatusMap(new Map<string, Stage>([...SPX_CODES, ['F360', 'customs'], ['A103', 'in_transit']]));
export const spxThStage = statusMap.classify;
