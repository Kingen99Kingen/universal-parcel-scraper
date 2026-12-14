import { countryCode } from '../../core/time/index.js';

/**
 * The Korean leg of an international item posted in Korea, its number ending in KR: its scans until the last one
 * that takes it out of Korea, before any scan of the post that delivers it. Korea Post dates them on Korea's one
 * clock, and the adapter reads them so rather than by their places: some Korean offices share a name with a town
 * abroad, and some are written as codes ("KG." and the office) whose letters a reader would take for a country.
 * Ship24 and 17TRACK relay the same rows with the same wordings, newest first.
 */

/** The scans that take an international item out of Korea. */
const DEPARTURES = new Set(['Handed over to a transport company', 'Received by Air carriers', 'Departure from the Airport']);
/** The scans of the post that delivers it. */
const ABROAD = new Set(['Arrival at Destination Airport', 'Delivered to Destination Post', 'Arrival at inward office of exchange',
  'Ready for customs clearance', 'Unsuccessful delivery', 'Delivery complete']);

export const KOREA_ZONE = 'Asia/Seoul';

/** For each scan of a history given newest first, whether Korea Post dates it on Korea's clock. */
export function koreanLeg(descriptions: readonly string[], number: string): boolean[] {
  const statuses = descriptions.map((description) => description.trim());
  if (!number.trim().toUpperCase().endsWith('KR')) return statuses.map(() => false);
  let end = statuses.length;
  while (end > 0 && !ABROAD.has(statuses[end - 1]!)) end -= 1;
  let leg = end;
  while (leg < statuses.length && !DEPARTURES.has(statuses[leg]!)) leg += 1;
  if (leg === statuses.length) leg = end;
  return statuses.map((_, index) => index >= leg);
}

/** The clock of each scan of Korea Post's history, newest first: Korea's on its Korean leg, else none. */
export const koreanLegZones = (descriptions: readonly string[], number: string): (string | null)[] =>
  koreanLeg(descriptions, number).map((korean) => (korean ? KOREA_ZONE : null));

/** A UPU office of exchange's code ("USJECS"): its country's two letters, then its town and its kind. */
const OFFICE_CODE = /^([A-Z]{2})[A-Z]{3}[A-Z0-9]$/;

/** The country an office of exchange's code names, where the scan's place is one. */
export function officeCountry(location: string): string | null {
  const code = OFFICE_CODE.exec(location.trim())?.[1];
  return code ? countryCode(code) : null;
}
