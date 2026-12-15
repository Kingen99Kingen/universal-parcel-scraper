# Australian Regional Xpress

Australian Regional Xpress parcels use enabled universal providers. There is no dedicated adapter.

17TRACK, AfterShip, ParcelsApp and TrackingMore list it as Australian Regional Xpress Pty Ltd, ARX and Australian Regional Express.

## Numbers

The tracking form on its own site, arxp.com.au, gave as its example `ARX` followed by ten
digits, which `australian-regional-xpress-1` claims. The prefix is the carrier's own short name
and no other carrier prints the layout, so the rule is high confidence.

## Why there is no adapter

The page those lists give for it no longer answers, so the catalog has no live official page for it and tracks it through the universal providers only.
Its archived tracking form sent the numbers as a JSON list in a `PUT` to `/v1/jpd/api/arx/trackParcels`
on the same host, which answered each with its `articleId` and `trackingEvents`, with no
account. The host no longer accepts connections. The site called D2Z's API for its other forms;
D2Z's own `/v1/d2z/trackParcels` answers but does not know the example.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
