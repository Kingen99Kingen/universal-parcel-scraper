# Liftit

Liftit parcels are tracked on its own tracker.

Liftit is a delivery company from Bogotá whose own drivers carry first-, middle- and last-mile loads
for shops and manufacturers.

## Numbers

Its tracker takes tracking codes, and a shop's order number from a link that names the shop. The
archived task codes are a T, hexadecimal digits and an L. No rule offers Liftit.

## How it works

The tracking page at `lms-tracking.liftit.co` asks
`orders-domain.liftit.co/api/v2/tracking?uuid=<code>&validate_parameters=view_pod_in_web_tracking`
for a tracking code, without a session or CAPTCHA. The adapter asks the same way, upper case and
without spaces. A lookup that fails to reach the tracker or hangs gets one more try.

- HTTP 404 with code 104 and error 1010102 is a code the tracker does not hold: not found.
- An order without any status has no history yet, and an order for another code is inconclusive.
- HTTP 429 is a rate limit and HTTP 403 a refusal. Another HTTP answer, including the former
  `api.liftit.co` routes' 404, is an unavailable tracker.

## Notes

- The reply lists the order's statuses with their times, which the adapter reads as events under
  the page's Spanish labels, with the status's codename as its code. The order's current status sets
  the parcel's stage.
- Every status before distribution, collection included, comes before a driver has collected the
  products, so it reads as registered.
- The page shows each time with moment on the viewer's clock. A time with an offset is kept as an
  instant, and one without stays a wall clock, which consumers date on Colombia's clock.
- The delivery promise is read while the order is open.
- The page searches a shop's order number behind a Cloudflare Turnstile check; the adapter does not.
- The shop's order number and logo, and each trip's vehicle, positions and proof of delivery are
  not read.
- No public code answers on the relaunched tracker, and the archived samples are no longer held.
  The found fixture follows the tracking page's code, and the parser refuses a reply of another
  shape.

## Links

`lms-tracking.liftit.co/?uuid=<number>` opens one shipment, and the library reads the number from
that address and from the former tracker's `tracking.liftit.co/<number>`. Addresses that hold an
internal id with dashes are left alone.

## Testing

Set `LIFTIT_TRACKING_NUMBER` outside the repository for a found parcel and run
`npm run test:carriers:live -- carriers/liftit`. The not-found checks ask invented task and order
codes, or `LIFTIT_UNKNOWN_NUMBER` for the task when set.
