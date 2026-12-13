# Sinotrans Container Lines

Sinotrans Container Lines parcels use enabled universal providers. There is no dedicated adapter.

Sinotrans Container Lines (中外运集装箱运输, SNL), of Shanghai, is the container line of [Sinotrans](../sinotrans/README.md), part of China Merchants Group. Track123 lists it as 中外运(SNL). Its corporate site answers with a Cloudflare error, so the canary is its e-business site.

## Numbers

Its own containers carry the SNBU prefix, as its guide shows. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its guest tracking form answers a scripted post with a container's dated movements and no CAPTCHA, but no adapter has been built on it yet. A container's history spans its shipments, and the form gives at most 50 rows.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
