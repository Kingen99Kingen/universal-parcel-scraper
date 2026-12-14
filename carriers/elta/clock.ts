import type { CarrierEvent } from '../../core/result/index.js';
import { CLOCK_SKEW_MS } from '../../core/result/due.js';
import { normalizeStatusWording } from '../../core/status/statusMap.js';
import { isoTime } from '../../core/time/index.js';
import { trackingPlace } from '../../places/trackingLocation.js';

/**
 * The clock of the rows ELTA's trackers take from the postal union's network: Athens airport's office of
 * exchange and the posts abroad. They carry UTC+3 all year, Athens' summer offset, and keep it in winter:
 * a destination post's arrival is written three hours ahead of UTC, neither on Athens' clock nor on the
 * destination's. ELTA's own stations keep Athens' clock.
 */
export const ELTA_RELAY_ZONE = 'Etc/GMT-3';

// The network's rows by their wording: English from ELTA's tracker and ELTA Courier's feed, Greek from ELTA Courier's
// tracker. Its Greek dispatch ("Αποστολή αντικειμένου") also reads as any item's dispatch, so it is left out.
const RELAYED = new Set([
  'Received by customer abroad', 'Arrival at the airport', 'Arrive at Airport Hub', 'For dispatch abroad',
  'Arrival in destination country', 'Departure for domestic network of destination country',
  'Άφιξη σε αεροδρόμιο', 'Άφιξη σε χώρα προορισμού', 'Αναχωρηση για εσωτερικό δίκτυο χώρας προορισμού',
].map(normalizeStatusWording));

// The sender's label, written by ELTA's own system without a station.
const LABEL = normalizeStatusWording('Label printed by customer');

/**
 * Whether a row comes from the postal union's network: by its wording, or by a station that names a country
 * alone. On ELTA's own tracker (`placeless`) a row without a station is one too, the sender's label aside.
 */
export function eltaRelayedRow(wording: string, station: string | undefined, placeless = true): boolean {
  const key = normalizeStatusWording(wording);
  if (RELAYED.has(key)) return true;
  const place = station?.trim() ?? '';
  if (!place) return placeless && key !== LABEL;
  const named = trackingPlace(place);
  return Boolean(named.country) && !named.place;
}

/** A relayed row's wall clock dated on the network's clock, or null when that would put it after `readAt`. */
export function eltaRelayClock(wall: string, readAt: number): Pick<CarrierEvent, 'time' | 'time_zone' | 'time_zone_basis'> | null {
  const placed = isoTime(wall, ELTA_RELAY_ZONE);
  return placed && placed.timestamp <= readAt + CLOCK_SKEW_MS
    ? { time: placed.iso, time_zone: ELTA_RELAY_ZONE, time_zone_basis: 'carrier' }
    : null;
}
