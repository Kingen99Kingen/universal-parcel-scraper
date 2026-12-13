# Designer Transport

Designer Transport parcels use enabled universal providers. There is no dedicated adapter.

Designer Transport is an Australian last-mile and white-glove home delivery company for
furniture and other bulky goods, with depots in New South Wales, Victoria and Queensland.

## Numbers

Its tracker looks deliveries up by reference. No public source shows one, so the corpus is
empty and no rule claims a layout.

## Why there is no adapter

Its tracker reads the reference from `search`, by GET or POST, without a session, but no public
page shows one of its references, so no found reply has been seen. The search also matches part
of a reference, so an adapter would check that the reply names the whole reference asked.

## Links

`track.designertransport.com.au/?search={reference}` opens one delivery: the tracker reads the
reference from `search` by GET as well as from its form.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
