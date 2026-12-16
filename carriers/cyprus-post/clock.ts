import { countryCode, countryTimeZone } from '../../core/time/index.js';
import { locatePlace, placeTimeZone } from '../../places/index.js';

// The page cuts country names at 50 characters.
const COUNTRY_LENGTH = 50;
const ENGLISH_REGIONS = new Intl.DisplayNames(['en'], { type: 'region' });
// ISO 3166 English short names, as the page prints them, that the shared
// country names lack, without their trailing "(the)".
const ISO_NAMES: ReadonlyMap<string, string> = new Map([
  ['united kingdom of great britain and northern ireland', 'GB'],
  ['korea (the republic of)', 'KR'],
  ["korea (the democratic people's republic of)", 'KP'],
  ['russian federation', 'RU'],
  ['iran (islamic republic of)', 'IR'],
  ['syrian arab republic', 'SY'],
  ['taiwan (province of china)', 'TW'],
  ['moldova (the republic of)', 'MD'],
  ['venezuela (bolivarian republic of)', 'VE'],
  ['bolivia (plurinational state of)', 'BO'],
  ['tanzania, the united republic of', 'TZ'],
  ["lao people's democratic republic", 'LA'],
  ['congo (the democratic republic of the)', 'CD'],
  ['palestine, state of', 'PS'],
]);

export interface CyprusPostCountry {
  readonly code: string | null;
  readonly name: string;
}

/** A scan's country, which the page names in English, as ISO 3166 writes it ("Netherlands (the)"). */
export function cyprusPostCountry(text: string): CyprusPostCountry {
  const name = text.replace(/\s*\(the\)$/i, '');
  const key = name.toLowerCase();
  let code = countryCode(name) ?? ISO_NAMES.get(key) ?? null;
  if (!code && text.length >= COUNTRY_LENGTH) {
    const cut = [...ISO_NAMES].filter(([full]) => full.startsWith(key));
    if (cut.length === 1) code = cut[0]![1];
  }
  return { code, name: code ? ENGLISH_REGIONS.of(code) ?? name : name };
}

/**
 * The clock of a Cyprus Post row abroad, as a relay of its tracker gives it: the country as ISO 3166 writes it beside
 * the office, before or after it ("United States of America (the), EXAMPLE ISC"). The foreign post scanned it at its
 * place's wall clock, as Cyprus Post's tracker shows it: its country's clock when that keeps one, else that of the town
 * the office names there, else null for the wall clock. Undefined for a row in Cyprus or naming no country, which keeps
 * Nicosia's.
 */
export function cyprusPostAbroadZone(location: string): string | null | undefined {
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean);
  for (const size of [1, 2]) {
    for (const [named, rest] of [[parts.slice(0, size), parts.slice(size)], [parts.slice(-size), parts.slice(0, -size)]]) {
      if (parts.length < size) continue;
      const code = cyprusPostCountry(named!.join(', ')).code;
      if (!code) continue;
      if (code === 'CY') return undefined;
      const zone = countryTimeZone(code);
      if (zone) return zone;
      const found = rest!.length ? locatePlace(rest!.join(', '), { countries: [code] }) : null;
      return found?.country === code && (found.precision !== 'country' || found.region) ? placeTimeZone(found) : null;
    }
  }
  return undefined;
}
