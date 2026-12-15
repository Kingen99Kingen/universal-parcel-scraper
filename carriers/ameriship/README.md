# AmeriShip

AmeriShip parcels use enabled universal providers. There is no dedicated adapter yet.

AmeriShip, formerly STAT Overnight Delivery, is a regional overnight courier based in Dallas,
serving Texas and nearby states.

## Numbers

No public page shows an AmeriShip or Stat Overnight shipment number, so no rule names it.

## Why there is no adapter

The tracking page renders a shipment on the server from a plain GET without a CAPTCHA and answers
an unknown number with "No shipment found for that tracking number." With no public number, no
found reply has been seen.

## Links

The tracking page reads the number from its `n` parameter; Stat Overnight's former results page
read it from `tracking`.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
