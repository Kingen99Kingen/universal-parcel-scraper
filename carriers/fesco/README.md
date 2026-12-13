# FESCO

FESCO parcels use enabled universal providers. There is no dedicated adapter.

FESCO (Far Eastern Shipping Company, ДВМП) is a Russian transport group, run from Moscow, whose container lines, rail and port services link the Russian Far East with Asia. Track123 lists it as 远东船务(FESCO).

## Numbers

Its own containers carry the FESU prefix, and its tracker takes a container or a bill, whose letters may be Cyrillic. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its tracking page reads a JSON lookup that answered public container numbers without a token or CAPTCHA, but no adapter has been built on it yet. Its events carry no offset and span Russian rail stations and ports, so each would need its place's zone.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
