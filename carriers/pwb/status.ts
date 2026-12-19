import type { Stage } from '../../core/status/index.js';
import { statusWordings } from '../../core/status/english.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

const WORDINGS = statusWordings(statuses.entries);
// The row of the flight the parcel is loaded for names its day in both halves: "预计配载航班11月11日,Expected flight on November 11th".
const LOADED_FLIGHT = /^(预计配载航班)\d{1,2}月\d{1,2}日[,，] ?(expected flight on )[a-z]+ \d{1,2}(?:st|nd|rd|th)$/;
// The same row in its Chinese half alone, "预计配载航班12月8日", sometimes without "loaded": "预计航班3月11日".
const LOADED_FLIGHT_CHINESE = /^(预计(?:配载)?航班)\d{1,2}月\d{1,2}日$/;
// The last-mile partner's facility by its code, letters then digits: "Parcel received by ABC01."
const PARTNER_FACILITY = /^(parcel received by )[a-z]{2,5}\d{1,4}\.$/;

/**
 * The stage PWB's map gives a row, by its `normalizeStatusWording` wording, a booked flight's day and the last-mile
 * partner's facility code as an ellipsis.
 * A row's kind code, when it has one, groups many wordings and decides nothing.
 */
export function pwbStage(_code: string | null, wording: string): Stage | undefined {
  return WORDINGS.stage(wording.replace(LOADED_FLIGHT, '$1…月…日,$2…').replace(LOADED_FLIGHT_CHINESE, '$1…月…日')
    .replace(PARTNER_FACILITY, '$1….'));
}

export const statusMap: CarrierStatusMap = { stage: pwbStage, gaps: [] };
