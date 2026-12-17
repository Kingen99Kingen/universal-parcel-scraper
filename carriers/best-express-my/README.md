# BEST Express Malaysia

BEST Express Malaysia parcels are read from the tracker on [best-inc.my](https://www.best-inc.my/track),
through the browser service, which lets the page answer its own Cloudflare Turnstile.

BEST Express Malaysia is the Malaysian parcel network of BEST Inc. It runs its own tracker at
best-inc.my, a separate site from the Vietnamese one that `best-express-vn` covers, on the
same build.

## Numbers

An archived lookup on the tracker shows a fourteen-digit waybill that starts with 6085.
BEST's Thai and Vietnamese waybills archived on their trackers have the same length and start
with their own country calling code and 85, so `best-express-my-1` suggests BEST Express
Malaysia for this prefix at low confidence: other carriers also print fourteen digits.

## Links

`best-inc.my/track?bills={number}` opens the tracker with the number filled in; the site's
tracking form builds that address, and archived lookups use it.

## Retrieval

The page looks the waybill up as it opens, with a POST to
`www.best-inc.my/express-cc/express/expresslistinfo`. The gateway answers `risk_001` and names
Cloudflare as the check it wants, so the page shows a Turnstile widget and repeats the lookup with
`captchaProvider=cloudflare` and the widget's token. The browser service's
[helper](../../trawl/best-express-my-browser.mjs) opens that address, clicks the widget's checkbox
when it asks, lets through only the page's lookups of the whole waybill and hands back their
replies, without couriers' records or coordinates. The reply has the shape of
[BEST Express Vietnam](../best-express-vn/README.md)'s and is read by its parser, in English as
Thailand's is; a delivery's scan names who signed before "POD", or reads "Photo sign POD" when the
courier photographed it instead.

BEST's own picture verification, which the Vietnamese and Thai trackers ask for, does not open
this gateway: it asks for Turnstile alone.

## Limitations

Every lookup opens the page in the browser service, so the adapter does not recognize numbers.

## Testing

```sh
FLARESOLVERR_URL=http://127.0.0.1:8191 npx vitest run --config vitest.carriers-live.config.ts carriers/best-express-my/adapter.live.test.ts
```

The live test tracks a public sample in `numbers.json` through the browser service at
`FLARESOLVERR_URL`; `BEST_EXPRESS_MY_TRACKING_NUMBER` tracks another shipment.
