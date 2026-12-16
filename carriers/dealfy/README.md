# Dealfy

Dealfy (Dealfy Limited) carries cross-border parcels from China and Hong Kong to the Gulf states and
South Africa. Its tracker is Fordeal's group tracker, the one GFS Express runs too, and its parcels
carry GFS's scans.

## How it works

`direct`: GFS Express's call, through [its adapter](../gfs-express/README.md), under Dealfy's name.
- [Dealfy's tracking page](https://track.dealfy.com/) asks the group's gateway on `gw.dealfy.com`,
  which answers only with a Cloudflare Turnstile token. GFS's host of the same gateway,
  `gw.gfsxpress.com`, answers the same signed call without one and returns the same record for a
  Dealfy number, so the adapter asks it.
- A number the gateway does not hold comes back as its echo alone and stays inconclusive
  (`portal_not_found`).
- Scans and stages are GFS's, read by GFS's map.

## Notes

The gateway answers every carrier of the group, so it cannot tell a Dealfy number from a GFS one.
Dealfy therefore has no recognition: only its own number layout names it.

`dealfy.com` refuses visitors from some countries, France among them, with Cloudflare's block page.
Fordeal serves the same tracker at `www.fordeal.com/track/dealfy.html`, which the canary probes,
but its Turnstile check accepts only Dealfy's host, so that copy cannot look a number up.

## Numbers

A Dealfy waybill has `DLY` and thirteen digits. No other carrier in the catalog writes `DLY`, so
`dealfy-1` names Dealfy with high confidence.

## Links

`track.dealfy.com/#/track-order?trackingStr=<number>` looks one number up, and the library reads
the number from that address and from Fordeal's copy.

## Testing

Set `DEALFY_TRACKING_NUMBER` (and `DEALFY_UNKNOWN_NUMBER` for the inconclusive answer) outside the
repository and run `npm run test:carriers:live -- carriers/dealfy`.
