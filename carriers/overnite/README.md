# OVERNITE

OVERNITE parcels use enabled universal providers. There is no dedicated adapter yet.

OVERNITE is a German courier for hunting and sport weapons, ammunition, valuables and dry-ice
shipments, with identity and age checks at delivery. It is not
[Best Overnite Express](../best-overnite-express/README.md).

## Numbers

No public page shows an OVERNITE shipment number, so no rule names it.

## Why there is no adapter

No public number is known to check its tracker's replies against. The tracker also shows a
shipment only with the delivery postcode, which the carrier would need as an input.

## Retrieval lead

The tracking page asks `track.overnite.eu/get_track_data.php` for JSON, with the number as
`num` and the postcode as `plz`, without a session or CAPTCHA. Its replies carry the
recipient's town and the signer's name.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
