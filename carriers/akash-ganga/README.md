# Akash Ganga Courier

Akash Ganga Courier parcels use enabled universal providers. There is no dedicated adapter.

Akash Ganga Courier is a domestic courier network in India, based in New Delhi.

## Numbers

The tracking field on the home page takes any AWB number up to one hundred characters. A
lookup archived from the carrier's older tracker and customer complaints show eight-digit
consignment numbers, and a later complaint shows a nine-digit one. Digit runs of these lengths
are printed by many other carriers, so no rule claims them.

## Why there is no adapter

Its trackers answer a plain GET without a login or CAPTCHA, but no public number has shown a found
reply on them.

## Retrieval lead

The tracker is `agcgroup.in/track-now/`, whose form sends the number as `awb` by GET and renders
the result on the server. An unknown number still gets an "In Transit" heading, with "NOT FOUND"
in every field and no transit history. The older site at `akashganga.info` still answers
`Tracking.aspx?AWB=` by GET and leaves its booking, status and transit fields empty for an unknown
number; its `OnlineTracking.aspx` page is gone.

## Links

The tracker carries the number as `awb` on `agcgroup.in/track-now/`. Links to the older site
carry it as `AWB` on `Tracking.aspx` or `ConNo` on `OnlineTracking.aspx`; the number is read
from all three.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
