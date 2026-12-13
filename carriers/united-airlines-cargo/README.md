# United Cargo

United Cargo parcels use enabled universal providers. There is no dedicated adapter.

United Cargo is the cargo division of United Airlines, based in Chicago, carrying freight in the holds of United's passenger fleet. ParcelsApp lists it as United Airlines Cargo and Track123 as 美国联合航空, with its site, www.unitedcargo.com.

## Numbers

Its air waybills are the prefix 016, which IATA's [SIS participant list](https://www.iata.org/globalassets/iata/services/financial-services/sis/wfsim/sis_participants_with_voting_rights_2026.pdf) gives United Airlines, and eight digits. A public sample and its source are in [numbers.json](numbers.json); there is no rule.

## Why there is no adapter

No adapter has been written yet. Its tracking page renders a waybill's history on the server, at an address that names the waybill, with no CAPTCHA. Akamai resets scripted requests that send a browser User-Agent, so the catalog checks United's newsroom, united.mediaroom.com, instead.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
