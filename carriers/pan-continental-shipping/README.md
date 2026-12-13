# Pan Continental Shipping

Pan Continental Shipping parcels use enabled universal providers. There is no dedicated adapter.

Pan Continental Shipping (범주해운, Pancon) is a Seoul container line. Track123 lists it as 泛洲海运(PCL).

## Numbers

Its containers carry the PCLU owner prefix, which the [BIC registry](https://www.bic-code.org/bic-codes/pclu/) gives it, and its tracker shows PCLU before a bill. Its tracker also takes a container or a booking. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its guest cargo tracking reads JSON lookups that answered public container numbers with the bill, the vessel legs and dated movements, without an account, cookie or CAPTCHA, but no adapter has been built on them yet.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
