# Delicate Courier

Delicate Courier is a Pretoria same-day courier for perishables: baked goods, fresh food and
flowers. Its site is delicatecourier.co.za. It tracks shipments on its portal on Ship Logic, the
courier software [Internet Express](../internet-express/README.md) and [MTE
Xpress](../mte-xpress/README.md) track on.

## How it works

1. `direct`: one `GET https://api.portal.delicatecourier.co.za/tracking/shipments` with the reference in
   `tracking_reference` and Delicate Courier's Ship Logic provider id, `35`, in `provider_id`, as the
   portal sends them. The portal's provider directory, `/providers?origin=portal.delicatecourier.co.za` on the same
   host, gives that id. It needs no cookie, token or key. The reader in
   [`shiplogic.ts`](../mte-xpress/shiplogic.ts) reads the reply.

- A reference the service does not know is HTTP 404 with the plain text `could not find shipment
  or parcel with reference {number}`. Only that text naming the reference asked is not found;
  another 404 is inconclusive.
- The shipment must belong to provider 35 and carry the reference asked as its waybill
  reference or its six-character short reference.

## Notes

- Scans, status codes, clocks and the fields left out are read as MTE Xpress's are: shipment-level
  scans only, without the operational events the portal hides, and each clock with its offset.

## Limitations

- No Delicate Courier waybill is public. The found path rests on MTE Xpress's public sample moved to provider
  35; the live check covers the request and the not-found answer.
- The carrier now tracks on its own site. Its tracker asks `GET
  https://delicatecourier.co.za/api/v1/public/track/{waybill}`, which answers an unknown waybill
  with HTTP 404 and `{"code":"not_found","details":{"waybill":…}}`, without a session or key.
  Ship Logic's provider directory no longer knows the portal. The adapter needs a public waybill
  from the new tracker before it can read that service's shipments.

## Numbers

No public page shows a Delicate Courier waybill, so there is no rule. Detection never offers the carrier: parcels
reach it by an explicit carrier or a link to its portal.

## Links

The carrier's own tracker opens one shipment at `delicatecourier.co.za/track?waybill={number}`,
and its former Ship Logic portal opened one at `portal.delicatecourier.co.za/track?ref={number}`;
the number is read from both. The portal's pages now answer 404.

## Testing

```sh
npm run test:carriers:live -- carriers/delicate-courier
```

`DELICATE_COURIER_TRACKING_NUMBER`, set outside the repository, adds the found case;
`DELICATE_COURIER_UNKNOWN_NUMBER` replaces the made-up number.
