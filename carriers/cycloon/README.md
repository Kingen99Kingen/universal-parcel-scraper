# Cycloon

Cycloon parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

Cycloon's tracker asks for a track and trace code and the recipient's postcode. Its example
code, and every code in archived lookups on its own tracker, is `FKS` followed by ten letters
and digits, which `cycloon-1` claims; no other carrier prints the prefix.

## Why there is no adapter

Every lookup needs the recipient's postcode beside the code, and the library takes no postcode
for Cycloon.

## Retrieval lead

The tracker reads `api.cycloon.eu/parcel/track-trace/{code}/{postcode}`. An unknown pair gets
HTTP 404, and the code alone HTTP 401.

## Links

Archived lookups put the code in the path of `cycloon.eu/trackandtrace/`, followed by the
postcode as a second segment. The current tracker on `tracktrace.cycloon.eu` reads the code
from `tt` and the postcode from `pc`, or from the last two path segments. A lookup needs the
postcode, so no address opens a parcel from the code alone.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
