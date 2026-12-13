# Kargoist

Kargoist parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

Kargoist tracks parcels by the shop's barcode, so its numbers are digit runs of many lengths,
seen in complaints and an archived lookup. These stay unclaimed. Amazon parcels carry kar
followed by six or seven digits. Rule kargoist-1 suggests Kargoist for them with low
confidence, as Australia Post's ten-character consignment rule also matches the seven-digit
form.

## Why there is no adapter

Kargoist's site is under maintenance, and its tracking link
`kargoist.com/tracking/getlink.php?barcode=` forwards the number to [Cargo
X](../cargox/README.md)'s tracker at `t.cargox.com.tr`, which does not find Kargoist's public
numbers. Kargoist has no tracker of its own.

## Links

The home page's search form opened getlink.php on kargoist.com with the number as `barcode`,
which now forwards to Cargo X's tracker, and older lookups used the kargotakip host with
`har_kod`. Both are read as links.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
