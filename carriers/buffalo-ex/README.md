# BUFFALO

BUFFALO parcels use enabled universal providers. There is no dedicated adapter.

BUFFALO International Logistics ships parcels from China to South Africa, clears them through
South African customs and delivers them from its own depots or hands them to a local courier.

## Numbers

BUFFALO's tracker calls its number the order number. Archived lookups on its tracker show
BUFZA, ten digits and YQ; ParcelsApp names BUFFALO for BUFZA, a digit, two letters, five digits,
two letters and YQ, with letter codes that vary (SK and BU, CL and another pair), and answers
with BUFFALO's order confirmation when the last of those two is a digit.
The high-confidence rule claims both layouts, the second with a letter or a digit last: the BUFZA
prefix and YQ suffix are BUFFALO's own. The former tracker used fifteen-digit order numbers; no rule claims
them, since many carriers print bare digit runs of that length. The customs reference the
tracker shows next to the number is not a tracking number.

## Why there is no adapter

Its tracker asks for the last four digits of the recipient's phone number beside the order
number, with an image code and, when its `track-captcha-status.html` call says so, a Cloudflare
Turnstile check, before it shows a history, and its app tracks only a signed-in customer's orders.
An adapter would take the phone digits as an optional input, as J&T Express China's does, and
leave numbers without them to the providers.

## Retrieval lead

The JSON record the page's older code calls on `customer.buffaloex.co.za` now redirects to a
sign-in page, and the one on `index.buffaloex.com` answers the firewall's HTTP 418 page. Domestic
South African orders start `BUFEX-` and belong to BUFFALO's South African site. Its
[tracker](https://www.buffaloex.co.za/track.html) can return HTTP 418 with an access-block page
and the cookie names `HWWAFSESID` and `HWWAFSESTIME`; the block page holds no tracking form or
verification control.

Yanwen hands some of its parcels for South Africa to BUFFALO's warehouse in Guangzhou. Yanwen's
tracker finds such a parcel by BUFFALO's number, binds it on the page and shows Yanwen's pickup,
BUFFALO's rows and the South African courier's rounds under Yanwen's own number. It does not
know the parcels BUFFALO takes from other senders, so it is no tracker for BUFFALO's numbers on
its own: an adapter could ask it first and leave a number it does not know to the providers
rather than call it not found. A tracking directory says BUFFALO also tracks a parcel by its
sender's number, in Yanwen's layout among others, which it calls a custom number.

## Statuses

ParcelsApp relays the local courier's round as "SCAN VEHICLE DEPARTURE" early in the morning,
and the parcel back at the depot undelivered that evening as a bare "RETURNS"; it leaves again on
the next round, and after rounds like these goes back to the sender. The courier collecting the
parcel from BUFFALO's depot, after the customs release and the hubs, is "COLLECTED". A courier's
trip after the parcel is "Scanned into cage" and before the delivery is "In trip". Rules scoped
to BUFFALO and ParcelsApp read the departure and the trip as out for delivery, the return as a
failed attempt and the collection as in transit; elsewhere a vehicle can leave for another depot,
a trip can run between depots, the word can name a return to the sender, and a collection is the
acceptance.

Providers also relay BUFFALO's own statuses. Rules scoped to BUFFALO read "International Shipping",
the parcel gone from China, and "Dispatching", at the depot before a driver takes it, as in transit
from any provider.

A depot taking the parcel back from the courier, "Returned to BUFFALO warehouse[…]" with the depot's code, is
an exception: no round goes on.

Yanwen relays the local courier collecting a parcel from BUFFALO's depot as "The parcel has been picked up from
Buffalo", with the courier and depot after "Site:". It comes after the depot's receipt, so it is in transit, not
the acceptance from the sender that a bare pickup is elsewhere.

## Links

`buffaloex.com/tracks.html?order={number}` is the address the site's home page form submits to;
the tracker opens with an empty form. Archived lookups used the former `track.html` page and the
`express/record` page with the same `order` parameter.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
