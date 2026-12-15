# Dakota Cargo

Dakota Cargo parcels use enabled universal providers. There is no dedicated adapter yet.

Dakota Cargo, run by PT Dakota Buana Semesta, carries cargo and parcels across Indonesia through
its branches and agents.

## Numbers

Its API page documents sixteen-character waybills: a three-digit branch code, the month and
year, `A` and a six-digit sequence. Sixteen characters also fit other carriers' numbers, so
`dakota-cargo-1` stays low confidence. Older all-digit waybills get no rule.

## Why there is no adapter

No public waybill other than its API page's example is known to check the trace request's live
replies against.

## Retrieval lead

The site's form needs a session token and shows the full history only with the last digits of
the recipient's phone. The trace request on its API page,
`www.dakotacargo.co.id/api/trace/?b={waybill}`, answers JSON without a key, and the page shows a
found reply's scans. An unknown waybill gets an error saying it is not registered.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
