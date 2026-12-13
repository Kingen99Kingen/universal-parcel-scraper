# Ethiopian Postal Service

Ethiopian Postal Service parcels use enabled universal providers. There is no dedicated
adapter.

## Numbers

Ethiopost's international letters, parcels and EMS items carry UPU S10 numbers ending in `ET`.
Generic postal detection handles these numbers, so no rule for Ethiopost claims them. Its
domestic tracker takes the shipment ID printed on the booking receipt.

## Why there is no adapter

Its domestic tracker at `domestictrack.ethio.post` does not accept connections from European
addresses, and no public page shows a domestic shipment ID. International items carry S10
numbers, which its pages send to the UPU's Global Track and Trace.

## Links

The domestic tracker at `domestictrack.ethio.post/PostGlobal/WebTrack/Track.aspx` posts the
number from its form and has no address for one item. For international items, Ethiopost's
pages link the UPU's Global Track and Trace.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
