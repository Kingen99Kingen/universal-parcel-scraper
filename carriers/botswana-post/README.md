# Botswana Post

Botswana Post parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

Botswana Post's letters, parcels and EMS items carry UPU S10 numbers ending in `BW`. Generic
postal detection handles these numbers, so no rule for Botswana Post claims them.

## Why there is no adapter

No public item number has returned a found reply from its tracker to check an adapter against.

## Retrieval lead

The Post Global tracker answers the page's Ajax partial postback of the item number on
`posttracking.botswanapost.co.bw/postglobal/vpo/Track.aspx` without credentials. Sending the view
state back can fail with "Validation of viewstate MAC failed", since the servers sign it with
different keys, and the postback works without it. An unknown item answers with a script alert,
"No information available for this shipment".

## Links

The track and trace page on `botswanapost.post` posts the number to the Post Global tracker at
`posttracking.botswanapost.co.bw/postglobal/vpo/Track.aspx`, which answers a posted form. An
archived lookup passed the number as `itemid` on that page, but the capture showed only the
empty form, so no address is known to open one item.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
