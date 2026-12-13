# Interasia Lines

Interasia Lines parcels use enabled universal providers. There is no dedicated adapter.

Interasia Lines is an intra-Asia container line, founded in Tokyo, with its own office in Taipei. Track123 lists it as 运达航运(IAL).

## Numbers

Its containers carry the IAAU prefix, and its tracker takes a bill or a container. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Imperva Incapsula answers every scripted request to interasia.cc with a redirect that sets its cookies and then HTTP 403, so the canary sees only that. A browser passes, and the tracker asks for no code; it encrypts the query with a key its public script carries.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
