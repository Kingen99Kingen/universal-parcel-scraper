# Widerøe Cargo

Widerøe Cargo is the air freight service of Widerøe, the Norwegian regional airline based in Bodø, carrying mail, spare parts, medical samples and seafood on its domestic and European flights. Track123 lists it as 維德勒航空; its site is www.wideroe.no.

## How it works

1. `direct`: `GET https://wf.smartkargo.com/FrmAWBTracking.aspx?AWBPrefix=701&AWBNo={serial}`. The tracker redirects once to the same page with an encrypted query, which the adapter follows.
   It uses the shared SmartKargo helper in [`akasa-air-cargo`](../akasa-air-cargo/smartKargo.ts).

- The result must name the whole waybill asked. An unknown waybill is the tracker's "No Records Found"
  beside its own echo of the prefix and serial; anything else without a waybill is a changed page.

## Notes

- Booking and acceptance rows have their own event clock. The flight milestones only give the flight
  clock, which for a departure or an arrival is the time of that movement. No clock has an offset, so
  all stay station wall clocks.
- The milestones are the platform's English words, staged as [Akasa's](../akasa-air-cargo/statuses.json);
  a manifest row keeps no stage, as the departure follows it.
- Pieces, route, flights and containers are not kept.
- Its own pages answer scripted HTTP/2 requests with a Cloudflare challenge, so the catalog checks the tracker.

## Limitations

- No public Widerøe air waybill has been found, so the found layout is read as the platform's other
  tenants give it. The live check covers the link and the not-found answer.
- Select Widerøe Cargo and enter the full air waybill. Every airline uses the same waybill format, so
  detection does not offer it.

## Numbers

Its air waybills are the prefix 701, which IATA's [revenue accounting list](https://www.iata.org/contentassets/3c9d2e2266c74c77be3301f32aa0997e/b16-ispa-attachment-f.pdf) gives Widerøe, and an eight-digit serial whose last digit is the first seven modulo 7. Its tracker fills the prefix in. No public page shows one, so there is no rule.

## Testing

Set `WIDEROE_CARGO_TRACKING_NUMBER` (and `WIDEROE_CARGO_UNKNOWN_NUMBER` for the not-found answer) outside the
repository and run `npm run test:carriers:live -- carriers/wideroe-cargo`.
