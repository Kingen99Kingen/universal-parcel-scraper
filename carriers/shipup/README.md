# ShipUp

ShipUp parcels use enabled universal providers. There is no dedicated adapter.

Shipup is a French post-purchase platform, now part of ZigZag Global, that runs shops' tracking
pages and delivery notifications; it is not a carrier, and its shops' parcels travel with the
carriers they book.

## Numbers

Shipup issues no tracking numbers: its pages show the number of the carrier that carries the
parcel, so there is no rule.

## Why there is no adapter

Shipup runs no tracker of its own. Each shop's Shipup page, `<company>.shipup.co`, shows the
carrier's number and events; `resolveShopTrackingLink` reads the number and carrier from such
links, as [ARCHITECTURE.md](../../ARCHITECTURE.md) describes, so the parcel tracks with its carrier.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
