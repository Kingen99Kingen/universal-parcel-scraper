# Netpost

Netpost parcels use enabled universal providers. There is no dedicated adapter.

Netpost, Công ty CP Chuyển phát nhanh Netpost Việt Nam, delivers express documents and
parcels across Vietnam and sends international shipments.

## Numbers

The waybill example on the carrier's former tracking form has fifteen digits. No rule claims
it: fifteen-digit runs are shared by many carriers, and the current form gives no layout.

## Why there is no adapter

Its tracker posts the waybill as `MaBPBK` to `/Home/ListTrackAndTrace` without a session or
CAPTCHA, but the one public number, from its former tracking form, now answers that the bill
does not exist, so no found reply has been seen.

## Links

`netpost.vn/Home/tra_cuu_van_don` opens one waybill from its `hawbNo` parameter; the home page
form builds this address.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
