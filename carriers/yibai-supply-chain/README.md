# Yibai Supply Chain

Yibai Supply Chain (义乌市易佰供应链管理有限公司, YIBAI) is a Yiwu supply-chain company offering international express
(DHL, UPS, FedEx, EMS, postal parcels), air freight and warehousing. Its site is 100-ex.com, whose 物流跟踪 link opens
`183.134.79.152:8282/track.html`, the guest tracker of Niumai's (牛迈网络) 国际快递助手 order system. The adapter uses
the shared reader in [ywycgj/niumai.ts](../ywycgj/niumai.ts), whose README describes the reply. 17TRACK and
TrackingMore list it as YIBAI.

## How it works

1. `direct`: one `GET http://183.134.79.152:3000/api/traces/{number}`, the request the tracking page makes. The API
   base is the one the page's `app/common/config.js` names.
2. `retry`: one more request when the first fails to reach the tracker or hangs. The first gets half of the budget.

## Notes

- Code 101 (对象不存在) is the answer for a number the firm does not hold.
- A parcel the app tracked, which no universal provider answered, came back with its rows from Yiwu to customs in the
  destination country, each stating its instant.
- A parcel's rows can name the delivering carrier's number ("Carrier Tracking Number: …") and its destination
  ("Acceptance, Sent To …"): the shared reader gives them as the delivery number and destination, and a postal item is
  followed at that country's post.
- The site, the tracking page and the API answer over plain HTTP only.

## Numbers

No public page shows a Yibai Supply Chain number or states their layout, so there is no rule and detection never
offers the carrier: parcels reach it by an explicit carrier or a universal provider's carrier name. The adapter takes
5 to 40 letters, digits and hyphens.

## Links

Tracking links open the tracking page with the number as `track_number`, which the page reads and looks up. The help
link is the contact page on 100-ex.com.

## Testing

Set `YIBAI_SUPPLY_CHAIN_TRACKING_NUMBER` (and `YIBAI_SUPPLY_CHAIN_UNKNOWN_NUMBER` for the not-found answer) outside
the repository and run `npm run test:carriers:live -- carriers/yibai-supply-chain`.
