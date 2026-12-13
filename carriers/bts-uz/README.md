# BTS Express

BTS Express parcels use enabled universal providers. There is no dedicated adapter.

BTS Express is an Uzbek courier with a national office network and international shipping.

## Numbers

Its tracker asks for the barcode (shtrix-kod). The barcodes in its API documentation are eleven
and twelve digits ending in the order id. Such digit runs are printed by many carriers, so no
rule claims them.

## Why there is no adapter

Every lookup needs the last four digits of the sender's or recipient's phone number, sent as
`Search[phone]` beside the barcode, and the answer to an image CAPTCHA.

## Links

The tracker posts its form, so no address opens one parcel.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
