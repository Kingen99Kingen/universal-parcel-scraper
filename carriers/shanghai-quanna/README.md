# Shanghai Quanna

Shanghai Quanna (上海泉纳物流有限公司) is a Shanghai forwarder offering pickup in Shanghai, international forwarding and air express lines. Its site is shqnex.com.

## How it works

Its tracking server at `www.shqnex.com` is a GInfo (Emmis) server, which answers over plain HTTP only, read by
the shared client in [ginfo.ts](../hgd/ginfo.ts) with this carrier's host:

1. `direct`: one GET to `cgi-bin/GInfo.dll?MfcISAPICommand=EmsApiTrack&cno=<number>`, with the site
   as the referring page. A found waybill comes back as its summary and rows; `-102` is the answer
   for a number the server holds nothing under, the only not-found.
2. `retry`: the same request once more after it fails to reach the server or hangs.

No account, key, cookie, CAPTCHA or browser is needed. Recognition asks the same lookup.

## Notes

- The only record seen is the worked example of its tracking API page: a shipment by Hong Kong DHL with one row,
  its pickup from the seller, which the status map holds. Other wordings fall to the shared wording rules, and
  the rest keep no stage.
- The server's pages are GB2312, so its replies are read as GB.
- Rows keep their wall clocks with no instant, as the record names no zone.
- The tracker serves no HTTPS, so its links use plain HTTP and the weekly canary lists the carrier
  instead of probing it.

## Limitations

- No number shape is known, so any waybill of seven to thirty letters and digits with a digit is
  asked, and no delivery carrier is named.
- No delivery estimate.

## Numbers

The waybill on its tracking API page's worked example is two letters and nine digits, the only number
known, so there is no rule. Detection never offers the carrier: parcels reach it by an explicit carrier
or a universal provider's carrier name.

## Links

The server's `EmmisTrack` page with the number in `cno` opens one waybill.

## Testing

`npm run test:carriers:live -- carriers/shanghai-quanna` looks up the public sample, or
`SHANGHAI_QUANNA_TRACKING_NUMBER` when set; `SHANGHAI_QUANNA_UNKNOWN_NUMBER` adds the not-found check.
