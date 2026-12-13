# Singapore Airlines Cargo

Singapore Airlines Cargo parcels use enabled universal providers. There is no dedicated adapter.

Singapore Airlines Cargo is the freight division of Singapore Airlines, based at Changi Airport, carrying cargo on its passenger flights and freighters. ParcelsApp lists it as Singapore Airlines Siacargo and Track123 as 新加坡航空, with its site, www.siacargo.com.

## Numbers

Its air waybills are the prefix 618, which IATA's [SIS participant list](https://www.iata.org/globalassets/iata/services/financial-services/sis/wfsim/sis_participants_with_voting_rights_2026.pdf) gives Singapore Airlines, and eight digits. The only public one is an example in an IATA guide that its tracker does not find; it is kept quarantined in [numbers.json](numbers.json), and there is no rule.

## Why there is no adapter

Its tracking page asks CCN's Cube service with no CAPTCHA, but no public page shows a shipment of its own to build and test an adapter with.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
