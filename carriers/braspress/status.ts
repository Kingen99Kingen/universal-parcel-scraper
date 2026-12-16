import { classifyWording, type ClassifiedWording } from '../../core/status/index.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';

/**
 * Braspress's tracker words its statuses and history entries in Portuguese,
 * without codes. No reply has shown its list yet, so the shared wording rules
 * stage them; a wording they do not know stays unstaged.
 */
export function braspressStage(wording: string): ClassifiedWording | null {
  const worded = classifyWording(wording, 'in_transit');
  return worded.source === 'none' ? null : worded;
}

export const statusMap: CarrierStatusMap = {
  stage: () => undefined,
  gaps: [],
};
