# Dongyoung Shipping

Dongyoung Shipping parcels use enabled universal providers. There is no dedicated adapter.

Dongyoung Shipping (동영해운) is a Seoul container line owned by Namsung Shipping. Its site is pcsline.co.kr. Track123 lists it as 东暎(DYS).

## Numbers

Its tracker gives bills starting with PCSL and containers with the DYLU prefix. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its pages answer scripted requests with Akamai's HTTP 403. The JSON lookups behind its tracker answered a plain Node request without a cookie or CAPTCHA, but no adapter has been built on them yet.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
