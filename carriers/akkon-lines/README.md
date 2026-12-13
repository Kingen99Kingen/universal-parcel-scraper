# Akkon Lines

Akkon Lines parcels use enabled universal providers. There is no dedicated adapter.

Akkon Lines (Akkon Denizcilik Nakliyat ve Ticaret A.Ş.) is an Istanbul container line. Track123 lists it as Akkon航运(AKKON), with its tracking site, sap.akkonlines.com.

## Numbers

Its tracker takes a bill or booking of 14 characters; its bills start with AKK. Detection has no rule. The sample and its source are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its tracking page answers a scripted form post without a CAPTCHA, but for a bill it gives only the vessel and the estimated departure and arrival, with no movements, and its container search needs the booking as well. The bill search also asks for the country of loading.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
