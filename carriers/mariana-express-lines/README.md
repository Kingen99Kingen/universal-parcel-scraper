# Mariana Express Lines

Mariana Express Lines parcels use enabled universal providers. There is no dedicated adapter.

Mariana Express Lines (MELL), a Singapore subsidiary of [Pacific International Lines](../pacific-international-lines/README.md), runs container services from hubs in Hong Kong, Kaohsiung, Nansha and Singapore. Track123 lists it as 玛丽亚那(MARIANA).

## Numbers

Its shipments travel in containers with PIL's prefixes, which PIL's own tracker may also answer for. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its tracker reads a JSON lookup with a nonce and no CAPTCHA, but it answered only one public sample; the others came back as no data.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
