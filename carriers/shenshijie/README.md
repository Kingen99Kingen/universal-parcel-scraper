# Shenshijie Logistics

Shenshijie Logistics parcels use enabled universal providers. There is no dedicated adapter.

Shenshijie Logistics (广州深时捷货运代理有限公司) is a Guangzhou forwarder for small parcels on lines to the United States, Canada and Europe and for China Post's ePacket, EMS and e-Express. 17TRACK lists it as SSJ, with its site, www.shenjieshi56.cn.

## Numbers

Its waybills read `SSJ`, ten digits and `YQ`: the Hualei (华磊) platform's layout, which puts a
tenant's own code before the digits and `YQ` after them. 17TRACK filed the parcels the app tracked
under SSJ, and Shenshijie's own tracker answered them. No other carrier prints the code, so the rule
names Shenshijie at high confidence. No public page shows a whole number, so the corpus holds a
synthetic one in [`numbers.json`](numbers.json).

## Why there is no adapter

None has been built yet. The lead: the site's tracking form opens `trackIndex.htm?documentCode=…`
on a Hualei tracker at `134.175.243.207:8082`, over plain HTTP. Its interface,
`selectTrack.htm?documentCode=…`, needs no cookie, key or CAPTCHA, answered a parcel the app tracked
with its scans, service and destination, and answers an unknown number with the platform's no-row
reply. The platform's reader ([hualei.ts](../gzyl/hualei.ts)) reads such a tenant given its host,
as [Airmia's adapter](../airmia/README.md) does.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
