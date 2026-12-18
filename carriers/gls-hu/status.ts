import type { Stage } from '../../core/status/index.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';

/**
 * GLS Online, each national network's own tracker (`online.gls-hungary.com` and its kin): one
 * anonymous page lists every scan of a national parcel, with its wall clock, GLS's two-digit
 * status code, the depot and the delivery window, in the network's language. Its codes are the
 * same in every network, so they stage the scans.
 */
export const STAGES: ReadonlyMap<string, Stage> = new Map([
  // The sender's parcel data received ("Customer data received").
  ['51', 'registered'],
  // Its cash-on-delivery data, received with it ("Ügyfeles utánvét adat fogadva").
  ['52', 'registered'],
  // GLS collecting the parcel from its sender ("Parcel picked up").
  ['86', 'accepted'],
  // The arrival at a hub, routed and weighed ("APL registration"), and at the delivering depot.
  ['01', 'in_transit'],
  ['03', 'in_transit'],
  // A depot the parcel passes through on its way, after the pickup and before the hub's registration ("Depó tranzit").
  ['53', 'in_transit'],
  // The parcel on the delivery list, with the round's window ("Delivery list").
  ['04', 'out_for_delivery'],
  ['05', 'delivered'],
  // The parcel left at a ParcelShop for its recipient ("Delivery to ParcelShop"), or by the driver in a parcel locker
  // ("CsomagAutomatában elhelyezve", "Balikomat doručenie") after the round began, before its collection reads 05.
  ['55', 'ready_for_pickup'],
  ['54', 'ready_for_pickup'],
]);

// Notices that are no movement, so the parcel keeps the stage it had: the label for a collection printed and handed to
// the courier ("P&S/P&R label printed", "… received by courier"), the collection's driver finding nothing to take
// ("No parcel for pick-up"), and the driver choosing another delivery ("Alternative delivery"), whose place the next
// scan names, as a ParcelShop.
export const NOTICES: ReadonlyMap<string, string> = new Map([
  ['84', "GLS's label for a collection, printed: the order for a pickup, not a movement, so the parcel keeps the stage it had."],
  ['85', "GLS's label for a collection, handed to the courier: the order for a pickup, not a movement, so the parcel keeps the stage it had."],
  ['87', "No parcel for a collection's driver to take: the pickup is called off, not a movement, so the parcel keeps the stage it had."],
  ['58', 'The driver choosing another delivery, whose place the next scan names, as a ParcelShop: the parcel keeps the stage it had.'],
]);
// A parcel placed in a GLS locker ("Placed in GLS Locker", "Uloženo do Parcel Boxu"): by its sender before GLS moved it,
// by GLS for its recipient after.
export const LOCKER = '97';
const LOCKER_NOTE = 'A parcel placed in a GLS locker: by its sender before any movement of GLS, which the adapter reads as the '
  + 'acceptance, and by GLS for its recipient after, which it reads as ready for pickup.';

/** What the national networks' map says about one GLS Online scan: its code stages it. */
export const statusMap: CarrierStatusMap = {
  stage: (code) => (code ? STAGES.get(code) : undefined),
  gaps: [...NOTICES].map(([code, note]) => ({ code, note })),
  gapNote: (code) => (code === LOCKER ? LOCKER_NOTE : undefined),
};
