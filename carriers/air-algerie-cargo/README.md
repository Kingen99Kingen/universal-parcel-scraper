# Air Algérie Cargo

Air Algérie, Algeria's national airline, carries freight on its passenger flights and its own freighters. CHAMP's
freight.aero tracker lists it, and the adapter reads that tracker through the browser tracking service.

## How it works

1. `trawl`: Biman's [freight.aero reader](../biman-bangladesh/freightAero.ts) opens
   `https://www.freight.aero/tracking.asp#<waybill>` in the browser service with Air Algérie's code and prefix. The
   service picks `AH - Air Algerie` in the page's airline list, enters the serial, passes the page's reCAPTCHA v2
   checkbox and keeps the one lookup the page then posts for the whole waybill.

The tracker's reply must name the waybill asked and Air Algérie's code, AH. Events, stages, places and the station
clocks are read as [Biman's README](../biman-bangladesh/README.md) describes, with Biman's status map.

## Limitations

No public Air Algérie air waybill has been found, so the reader's handling rests on Biman's replies from the same
tracker. A refused reCAPTCHA token and an outage both answer with a bare server error page, so both are
inconclusive.

## Numbers

An Air Algérie air waybill is its prefix 124 and an eight-digit serial whose last digit is the first seven modulo 7;
the serial alone is accepted too. Detection has no rule, since every airline's waybills share the format.

## Links

The tracker takes the number only from its form, so no address opens one shipment.

## Testing

```sh
FLARESOLVERR_URL=http://127.0.0.1:8191 npx vitest run --config vitest.carriers-live.config.ts carriers/air-algerie-cargo/adapter.live.test.ts
```

`AIR_ALGERIE_CARGO_TRACKING_NUMBER` tracks a waybill through the browser service at `FLARESOLVERR_URL`, and
`AIR_ALGERIE_CARGO_UNKNOWN_NUMBER` checks the not-found answer.
