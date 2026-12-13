# TCCS

TCCS parcels use enabled universal providers. There is no dedicated adapter.

TCCS is an international courier from Mumbai. It collects across India and hands shipments to
partners abroad, whose forwarding number its tracker shows.

## Numbers

TCCS air waybills are plain digit runs; the archived lookup on its own tracker shows seven
digits. No rule claims them, since many carriers print digit runs of that length.

## Why there is no adapter

Its tracking page posts JSON with `function` set to `track`, the number as `awbno` and
`searchby` set to `A` to `/action`, without a session or CAPTCHA, but the one public number,
archived from its older tracker, now answers that there is no tracking data, so no found reply
has been seen.

## Links

The current tracking page posts the number from a form, so no address opens one parcel. The
older tracker opened one at `Tracking.aspx?txtawbno=` followed by the number.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
