/**
 * The number and kind CTT writes before the name of one of its sites or of CTT Express's:
 * "009999 - (PL) EXAMPLE CENTRE" for a CTT Express centre, "9999999 - (CO) C.O. EXAMPLE" for a
 * CTT sorting centre, and (CDP), (PC), (CTC), (PARC) or (OFC) for its other kinds. Providers
 * copy it. The name is the place; clocks read the whole location first (clock.ts).
 */
const SITE_NUMBER = /^\d{6,7}\s+-\s+\((?:PL|CO|CDP|PC|CTC|PARC|OFC)\s*\)\s*/;

/** A CTT location without the site's number and kind before its name. */
export const withoutSiteNumber = (location: string): string => location.replace(SITE_NUMBER, '');
