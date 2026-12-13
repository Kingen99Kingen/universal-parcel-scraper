# SCAT Airlines Cargo

SCAT Airlines Cargo parcels use enabled universal providers. There is no dedicated adapter.

SCAT Airlines is a Kazakh airline based in Shymkent that carries cargo on its domestic and regional flights, booked through cargo agents in each city. Track123 lists it as 斯卡特航空; its site is www.scat.kz.

## Numbers

Its air waybills are the prefix 655, which IATA's [revenue accounting list](https://www.iata.org/contentassets/3c9d2e2266c74c77be3301f32aa0997e/b16-ispa-attachment-f.pdf) gives SCAT, and eight digits. No public page shows one, so there is no rule.

## Why there is no adapter

Its cargo page lists its cargo agents and has no tracking. Its pages answer scripted HTTP/2 requests with a Cloudflare challenge, so the catalog checks its cargo agreement, a PDF on the same site.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
