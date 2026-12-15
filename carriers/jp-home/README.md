# JP HOME

JP HOME parcels use enabled universal providers. There is no dedicated adapter yet.

JP HOME is the Jacky Perrenot group's home delivery of bulky goods in France, Belgium and
Luxembourg. It took over Agediss, AB Home and VIR by JP. [Tamdis](../tamdis/README.md) and
[ArrowXL](../arrow-xl/README.md) keep their own entries.

## Numbers

Recipients quote eight- and nine-digit counters, lengths many carriers share, so no rule names
it.

## Why there is no adapter

Every lookup needs the delivery postcode beside the number, and no public number comes with its
postcode.

## Retrieval lead

The tracking form posts `reference` and `zipcode` to `jphome.eu/wp-json/jph/v1/tracking` without
a session or CAPTCHA. A request without the postcode is refused, and an unmatched pair gets
HTTP 404 with `not_found`.

## Links

Its tracking page reads the number from its `reference` parameter, and Agediss's former
tracker kept it in the path.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
