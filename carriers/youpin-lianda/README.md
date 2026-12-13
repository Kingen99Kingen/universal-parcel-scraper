# Youpin Lianda

Tracks shipments of Youpin Lianda (深圳市优品联达供应链管理有限公司), a Shenzhen forwarder in Bao'an selling Mexico sea freight and small-parcel lines and e-commerce air and sea freight. 17TRACK lists it as YPLD (优品联达), with its site, www.ypld56.cn.

## How it works

Youpin Lianda runs its own tenant of the Hualei (华磊) platform at `106.52.72.44:8082`, which answers
over plain HTTP only. Its tracking box sends the visitor there. The adapter is the platform's
([hualei.ts](../gzyl/hualei.ts)) with this carrier's host:

1. `direct`: one GET to `selectTrack.htm?documentCode=<number>`, then, when the interface holds no
   row for the number, one POST of the same `documentCode` to `trackIndex.htm`, which settles
   not-found.
2. `retry`: the same read once more after a request fails to reach the tracker or hangs.

Recognition asks the same lookup. No account, key, cookie, CAPTCHA or browser is needed.

## Notes

- No Youpin Lianda parcel has been seen. The tenant answers an unknown number with the platform's
  own no-row reply and bare echo page, which the shared reader reads unchanged; a found record is
  read in the layout the platform's other tenants give. Its own wordings have not been seen, so the
  shared wording rules stage the rows they read, and the rest keep no stage.
- Rows a partner abroad writes can come on its clock, which the record does not name, so every row
  keeps its wall clock.
- The tracker serves no HTTPS, so its links use plain HTTP and the weekly canary lists the carrier
  instead of probing it.

## Limitations

- No number shape is known, so a delivery carrier's number in the record is not told from the
  forwarder's own and no delivery carrier is named.
- No delivery estimate or weight.

## Numbers

No public page shows one of its numbers or states their layout, so there is no rule and the corpus
holds no sample. Detection never offers the carrier: parcels reach it by an explicit carrier or a
universal provider's carrier name.

## Links

Tracking links open the tracker's `trackIndex.htm` with the number as `documentCode`.

## Testing

Set `YOUPIN_LIANDA_TRACKING_NUMBER` (and `YOUPIN_LIANDA_UNKNOWN_NUMBER` for the not-found answer)
outside the repository and run
`npm run test:carriers:live -- carriers/youpin-lianda`.
