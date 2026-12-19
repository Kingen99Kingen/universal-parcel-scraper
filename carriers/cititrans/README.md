# Cititrans

Cititrans (亦邦物流) is a Shenzhen forwarder for the Middle East and Africa, with its own last mile in
the United Arab Emirates and Saudi Arabia. Its site is cititrans.com.

## How it works

1. `direct`: one `POST https://www.cititrans.com/proxy-api/track/batchQueryCommonTracks` with `["{number}"]`, as the
   tracking page sends it, with its site's `source` and `companyid` headers and no cookie, token or CAPTCHA.
2. `retry`: one more request when the first fails to reach the service or hangs. The first gets half of the budget.

## Notes

- The site now runs on the group's YunDaoMen (运到门) platform, and its tracking page has one box for every kind of
  shipment. The e-commerce parcel lookup the page used to post to answers HTTP 405.
- The reply gives each number a status. EMPTY, which the page shows as no tracking, is not found. FOUND carries the
  track; any other status, or a reply that is not a success, is inconclusive. The entry must name the number asked.
- A track of type 1 is a consignment's rows, or one list per carton. The page draws a row as its step with its note in
  brackets, and so does the adapter. A consignment's cartons move apart, so it is delivered only once every carton is;
  the rows they share are kept once.
- Types 2 and 3 are freight tables with a column per step, from the order through pickup, warehouse, booking, sailing
  or the Hong Kong leg, the trunk line and customs to the distribution centre and delivery. Each step is a row with its
  place.
- Rows give no zone and are written in China and in the countries the freight goes to: each keeps its wall clock in
  `local_time`. They are worded in English and Chinese; the adapter reads the English, else the Chinese, and stages
  rows by the shared wording rules.

## Limitations

- No live sample is known: the found replies are synthetic, in the layout the page's script draws. The live check
  covers the route and its not-found answer.
- No delivery estimate or weight. The carton numbers and the delivery receipts the page links are not read.

## Numbers

No public page shows a Cititrans number, so there is no rule and detection never offers the carrier: parcels reach it by
an explicit carrier or a universal provider's carrier name. The adapter takes 5 to 40 letters, digits and hyphens.

## Links

The tracking page takes the number in its form, so no address opens one shipment.

## Testing

Set `CITITRANS_TRACKING_NUMBER` outside the repository for a found shipment and run
`npm run test:carriers:live -- carriers/cititrans`. The not-found check asks an invented number, or
`CITITRANS_UNKNOWN_NUMBER` when set.
