import type { CarrierStatusMap } from '../../core/status/statusMap.js';
import { gzylStage } from '../gzyl/status.js';

/**
 * The stage a row gets, by its `normalizeStatusWording` wording: GZYL's tenant
 * writes Shenshijie's rows in GZYL's words, so GZYL's map reads them.
 */
export const shenshijieStage = gzylStage;

export const statusMap: CarrierStatusMap = { stage: shenshijieStage, gaps: [] };
