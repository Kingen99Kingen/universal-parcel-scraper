# Haijin International Logistics

Tracks shipments of Haijin International Logistics (海金国际物流（厦门）有限公司), a Xiamen forwarder in Siming District selling cross-border e-commerce logistics. 17TRACK lists it as Ocean king, with its site, hjgjwl.com.

## How it works

The tracking box on its home page asks `hjgjwl.com/api/selectTrack.htm`, a path under which the site passes on
its Hualei (华磊) tenant; the tenant's own host is not shown. The same path serves the tenant's tracking page,
`trackIndex.htm`. The adapter is the platform's ([hualei.ts](../gzyl/hualei.ts)) with that path as the tenant's
address:

1. `direct`: one `GET https://hjgjwl.com/api/selectTrack.htm?documentCode=<number>`, then, when the interface
   holds no row for the number, one POST of the same `documentCode` to `/api/trackIndex.htm`, which settles
   not-found.
2. `retry`: the same read once more after a request fails to reach the site or hangs.

Recognition asks the same lookup. No account, key or browser is needed. The page answers the posted
number with the platform's picture check, which the adapter reads as [GZYL's
README](../gzyl/README.md) describes.

## Notes

- No Haijin International Logistics parcel has been seen. The tenant answers an unknown number with the platform's
  own no-row reply and bare echo page, which the shared reader reads unchanged; a found record is read in the layout
  the platform's other tenants give. Its own wordings have not been seen, so the shared wording rules stage the rows
  they read, and the rest keep no stage.
- Rows a partner abroad writes can come on its clock, which the record does not name, so every row keeps its wall
  clock.

## Limitations

- No number shape is known, so a delivery carrier's number in the record is not told from the forwarder's own and no
  delivery carrier is named.
- No delivery estimate or weight.

## Numbers

No public page shows one of its numbers or states their layout, so there is no rule and the corpus holds no sample.
Detection never offers the carrier: parcels reach it by an explicit carrier or a universal provider's carrier name.

## Links

Tracking links open the relayed `trackIndex.htm` under `/api/` with the number as `documentCode`.

## Testing

Set `HAIJIN_INTERNATIONAL_TRACKING_NUMBER` (and `HAIJIN_INTERNATIONAL_UNKNOWN_NUMBER` for the not-found answer)
outside the repository and run `npm run test:carriers:live -- carriers/haijin-international`.
