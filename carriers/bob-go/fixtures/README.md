# Fixtures

Replies of `GET https://api.bobgo.co.za/tracking?tracking_reference=…`. `delivered.json` is the
reply for the reference of a public review, delivered, without the logos, the courier's phone and
the tracker's grouped copies of the checkpoints. `not-found.json` is the body Bob Go sent with
HTTP 500 for an invented reference it holds nothing for; it now sends the same message with HTTP 404.
