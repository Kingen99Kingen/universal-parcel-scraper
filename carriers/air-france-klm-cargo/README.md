# Air France KLM Martinair Cargo

Air France KLM Martinair Cargo parcels use enabled universal providers. There is no dedicated adapter.

Air France KLM Martinair Cargo is the joint cargo business of Air France, KLM and Martinair in the Air France-KLM group, run from Paris-Charles de Gaulle and Amsterdam Schiphol. It sells the holds of Air France and KLM flights and the group's freighters, Martinair's included. ParcelsApp lists it as Air France Cargo and KLM Cargo, with the site afklcargo.com, and Track123 as 法国航空公司 (Air France), 荷兰皇家航空公司 (KLM) and 马丁航空 (Martinair).

## Numbers

Its air waybills are the prefix 057 for Air France, 074 for KLM or 129 for Martinair, as [IATA's accounting code list](https://www.iata.org/globalassets/iata/services/financial-services/sis/member-list/b16-ispa-attachment-f.pdf) gives them, and eight digits. `numbers.json` holds three from USDA APHIS inspection reports. Every airline's waybills share the format, so there is no rule.

## Why there is no adapter

Its tracker sits behind Akamai, which resets scripted connections, and the tracker's shipment API answered 412 even inside a browser. The canary checks the group's Martinair site, www.martinair.com, because www.afklcargo.com resets scripted connections.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
