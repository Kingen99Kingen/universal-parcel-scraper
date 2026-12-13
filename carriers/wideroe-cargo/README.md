# Widerøe Cargo

Widerøe Cargo parcels use enabled universal providers. There is no dedicated adapter.

Widerøe Cargo is the air freight service of Widerøe, the Norwegian regional airline based in Bodø, carrying mail, spare parts, medical samples and seafood on its domestic and European flights. Track123 lists it as 維德勒航空; its site is www.wideroe.no.

## Numbers

Its air waybills are the prefix 701, which IATA's [revenue accounting list](https://www.iata.org/contentassets/3c9d2e2266c74c77be3301f32aa0997e/b16-ispa-attachment-f.pdf) gives Widerøe, and eight digits. Its tracker fills the prefix in. No public page shows one, so there is no rule.

## Why there is no adapter

Its tracker is a SmartKargo tenant with no CAPTCHA on the tracking form, like the one [Copa Airlines Cargo](../copa-airlines-cargo/README.md) reads with the shared SmartKargo helper, but no public page shows one of its air waybills to check it against. Its own pages answer scripted HTTP/2 requests with a Cloudflare challenge, so the catalog checks the tracker.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
