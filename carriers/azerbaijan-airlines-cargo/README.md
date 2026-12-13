# AZAL Cargo

AZAL Cargo parcels use enabled universal providers. There is no dedicated adapter.

AZAL Cargo is the cargo service of Azerbaijan Airlines (AZAL), Azerbaijan's state airline, based at Heydar Aliyev International Airport in Baku. It carries freight on its passenger flights and its own freighters. Track123 lists it as 阿塞拜疆航空 (Azerbaijan Airlines), without a site.

## Numbers

Its air waybills are the prefix 771, which [IATA's accounting code list](https://www.iata.org/globalassets/iata/services/financial-services/sis/member-list/b16-ispa-attachment-f.pdf) gives Azerbaijan Airlines, and eight digits. No public page shows one, so there is no rule.

## Why there is no adapter

Its cargo page sends air waybills to CHAMP's tracker on track.champ.aero, which answers only after a reCAPTCHA. The canary checks that tracker page because www.azal.az refuses curl.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
