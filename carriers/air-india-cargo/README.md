# Air India Cargo

Air India Cargo is the cargo division of Air India, India's flag carrier in the Tata group, headquartered in Gurugram. It sells cargo space on Air India flights, Vistara's included since the two airlines merged. ParcelsApp lists it as Air India Cargo and Air Vistara Cargo, and Track123 as 印度快运航空 and 塔拉航空 (Vistara), with the sites airindia.in and airvistara.com.

## How it works

1. `direct`: its [iCargo portal](https://aicargoportal.airindia.com/icargoneoportal/app/main/) signs in as an
   anonymous guest through its GraphQL gateway, then asks for the waybill's summary and its activity with the
   portal's own named operations. The adapter sends the guest token as a bearer header.

## Notes

- The portal is the same iCargo product as China Airlines Cargo's, so the adapter uses its client, reading and
  activity codes in [icargoNeo.ts](../china-airlines-cargo/icargoNeo.ts). See the
  [China Airlines Cargo README](../china-airlines-cargo/README.md) for how it merges rows, books later legs and
  completes a delivery.
- The gateway asks for the waybill as eleven digits without a hyphen. An unknown waybill comes back with no
  shipment and no activity, the only not-found.

## Limitations

- No Air India shipment has been seen, so the found layout and any activity code of Air India's own rest on the
  platform's other tenants. The live check covers the guest session and the not-found answer.
- Select Air India Cargo and enter the full air waybill. Every airline uses the same waybill format, so detection
  does not offer it.

## Numbers

Its air waybills are the prefix 098, which [IATA's accounting code list](https://www.iata.org/globalassets/iata/services/financial-services/sis/member-list/b16-ispa-attachment-f.pdf) gives Air India, and an eight-digit serial whose last digit is the first seven modulo 7. No public page shows one, so there is no rule and the corpus holds no sample.

## Testing

```sh
AIR_INDIA_CARGO_TRACKING_NUMBER=… AIR_INDIA_CARGO_UNKNOWN_NUMBER=… npm run test:carriers:live -- carriers/air-india-cargo
```
