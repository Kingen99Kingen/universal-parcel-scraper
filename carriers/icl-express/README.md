# ICL Express

ICL Express parcels use enabled universal providers. There is no dedicated adapter.

ICL Integrated Couriers & Logistics is a courier based in Hyderabad, India. It also books
international shipments that a partner such as FedEx delivers abroad.

## Numbers

Lookups archived from ICL's former tracker show ten-digit waybills, with ICL's own scans
followed by the partner's under a separate forwarding number. Ten digits are printed by many
carriers, so no rule claims them. A lettered number from the same tracker has the shape of
DTDC's waybills and is kept for review.

## Why there is no adapter

Its tracker calls `GET /wp-json/icl/v1/track?no=` for domestic and
`/wp-json/icl/v1/track-international?no=` for international shipments without a session, but
the archived waybills are no longer found and no public page shows a current one, so no found
reply has been seen.

## Links

The current tracker on `iclexpress.in` reads the number from its form and calls its
tracking APIs, so no address opens one parcel there. The former tracker on
`iclinternational.in` took the number as `txtawbno` on `Tracking.aspx`.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
