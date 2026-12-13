# Cubana Cargo

Cubana Cargo parcels use enabled universal providers. There is no dedicated adapter.

Cubana de Aviación is Cuba's state flag carrier, based at Havana's José Martí airport, and carries cargo and mail as well as passengers. In Cuba its cargo capacity is sold by Aerovaradero, a sister company that runs the cargo terminals. Track123 lists it as 古巴航空, with the site cubana.ru.

## Numbers

Its air waybills are the prefix 136, which [IATA's accounting code list](https://www.iata.org/globalassets/iata/services/financial-services/sis/member-list/b16-ispa-attachment-f.pdf) gives Cubana, and eight digits. `numbers.json` keeps the specimen air waybill from Aerovaradero's tracking help quarantined, since no tracker has answered it. Every airline's waybills share the format, so there is no rule.

## Why there is no adapter

Cubana's site has no cargo tracking. [Aerovaradero's lookup](https://www.aerovaradero.com.cu/tracking/) covers cargo arriving in Cuba on any airline and needs a Cloudflare Turnstile token and a package number besides the air waybill, so the catalog does not link it.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
