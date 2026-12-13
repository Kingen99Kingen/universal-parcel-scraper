# PAL Cargo

PAL Cargo parcels use enabled universal providers. There is no dedicated adapter.

PAL Cargo is the freight business of Philippine Airlines, based at Manila's Ninoy Aquino International Airport, carrying cargo on its flights. ParcelsApp lists it as Philippine Airlines Cargo and Track123 as 菲律宾航空公司, with its tracker, cargo.pal.com.ph.

## Numbers

Its air waybills are the prefix 079, which IATA's [SIS participant list](https://www.iata.org/globalassets/iata/services/financial-services/sis/wfsim/sis_participants_with_voting_rights_2026.pdf) gives Philippine Airlines, and eight digits. No public page shows one, so there is no rule.

## Why there is no adapter

Its tracker runs on CargoFlash, the system [Garuda Indonesia Cargo](../garuda-indonesia-cargo/README.md)'s adapter reads, and answers scripted requests with JSON, but no public page shows one of its air waybills to build and test an adapter with.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
