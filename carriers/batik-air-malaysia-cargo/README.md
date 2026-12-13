# Batik Air Malaysia Cargo

Batik Air Malaysia Cargo parcels use enabled universal providers. There is no dedicated adapter.

Batik Air Malaysia Cargo is the cargo service of Batik Air Malaysia, formerly Malindo Air, a Malaysian airline of the Lion Air Group with its hub at Kuala Lumpur International Airport. It carries cargo in the holds of its passenger flights. Track123 lists it as 马印航空 (Malindo Air), with the site malindoair.com.

## Numbers

Its air waybills are the prefix 816, which [IATA's accounting code list](https://www.iata.org/globalassets/iata/services/financial-services/sis/member-list/b16-ispa-attachment-f.pdf) gives Malindo Airways, and eight digits. No public page shows one, so there is no rule.

## Why there is no adapter

Its cargo site, cargo.batikair.com.my, answers scripted requests with a Cloudflare block page. The canary checks its group booking site because www.batikair.com.my refuses curl.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
