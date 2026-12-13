# Kuayanghang Logistics

Tracks shipments of Kuayanghang Logistics (跨洋航国际物流), a Shenzhen cross-border e-commerce forwarder running air, rail and sea lines and FBA first-leg shipping. 17TRACK lists it as KYH, with its site, kuayanghang.cn.

## How it works

Its tracking page at `kuayanghang.cn/track` asks `kuayanghang.cn/api/track`, which passes on the track interface
of its Hualei (华磊) tenant unchanged; the tenant's own host is not shown. The adapter is the platform's
([hualei.ts](../gzyl/hualei.ts)) with the site as the tenant's host and that path:

1. `direct`: one `GET https://kuayanghang.cn/api/track?documentCode=<number>`.
2. `retry`: the same read once more after a request fails to reach the site or hangs.

The relay serves nothing else, so the tenant is `trackOnly`: the interface's no-row answer, 未查询到轨迹, is read as
not found, as the tracking page shows it, for an order without scans too. Recognition asks the same lookup. No account,
key, cookie, CAPTCHA or browser is needed.

## Notes

- No Kuayanghang Logistics parcel has been seen. The relay answers an unknown number with the platform's own no-row
  reply; a found record is read in the layout the platform's other tenants give, which the tracking page's script
  draws. Its own wordings have not been seen, so the shared wording rules stage the rows they read, and the rest keep
  no stage.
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

Tracking links open its tracking page with the number as `number`, which the page looks up as it loads.

## Testing

Set `KUAYANGHANG_TRACKING_NUMBER` (and `KUAYANGHANG_UNKNOWN_NUMBER` for the not-found answer) outside the repository
and run `npm run test:carriers:live -- carriers/kuayanghang`.
