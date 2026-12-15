# UTEC Logistics

UTEC Logistics parcels use enabled universal providers. There is no dedicated adapter.

UTEC Group is a Ukrainian freight forwarder. Its UTEC Express parcel line brought orders
from China into Ukraine and handed them to Ukrposhta.

## Why there is no adapter

Its tracking route sits behind a Cloudflare challenge, and once past it the route can return a
generic tracking template without a dated shipment reply. No reply with a shipment's history has
been seen to check a parser against.

## Retrieval lead

The home page's search form sends the number by GET as `trackcodep` to `utec.ua/tracking`, and
`utec.ua/tracking/{number}` is the tracking route. Both answer scripted requests and a launched
browser with Cloudflare's challenge page and HTTP 403, though the home page answers; TRAWL can open
the tracking route through its browser protection. Opening the page or echoing its address does
not establish shipment existence or absence.

## Testing

Provider live-test inputs and commands are in the [provider READMEs](../../providers/README.md).
