/**
 * Swiss Post's My Post 24 terminals and My Post Service (PickPost) points, as its location search
 * lists them ([points.json](points.json), built by `scripts/generate-swiss-post-points.mjs`). A
 * scan names a point in its own word order, without the network's name, as "Zürich City PickMup"
 * for the listed "PickMup Zürich City", and gives the postcode the listed name carries.
 */
import points from './points.json' with { type: 'json' };

/** The words naming Swiss Post's networks rather than the place. */
const NETWORK = /\b(?:my\s*post\s*24|my\s*post\s*service|pickpost)\b/g;
/** A postcode, or the former tracker's six-digit site number. */
const NUMBER = /^(?:\d{4}|\d{6})$/;

/** A name's words, without the network's name or a postcode, in a fixed order. */
function nameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('de-CH').replace(NETWORK, ' ')
    .split(/[^\p{L}\p{N}]+/u).filter((word) => word && !NUMBER.test(word)).sort().join(' ');
}

let index: Map<string, (readonly string[])[]> | undefined;

function pointsByName(): Map<string, (readonly string[])[]> {
  if (index) return index;
  index = new Map();
  for (const point of points as readonly (readonly string[])[]) {
    const key = nameKey(point[0]!);
    index.set(key, [...(index.get(key) ?? []), point]);
  }
  return index;
}

/**
 * The point a scan's place names, its name and postcode ("Zürich City PickMup 8001"): the listed
 * name, then its street and its postcode and town on the following lines. The postcode is the one
 * the listed name carries or the address's; one point must match. Else the scan's place as it is.
 */
export function swissPostPoint(place: string): string {
  const [, name = place, postcode] = /^(.*\S)\s+(\d{4})$/.exec(place) ?? [];
  const named = pointsByName().get(nameKey(name)) ?? [];
  const found = named.filter(([listed, , zip]) => !postcode || zip === postcode || listed!.split(' ').includes(postcode));
  if (found.length !== 1) return place;
  const [listed, street, zip, town] = found[0]!;
  return `${listed}\n${street}\n${zip} ${town}`;
}
