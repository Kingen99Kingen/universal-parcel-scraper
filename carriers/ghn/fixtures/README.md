# Fixtures

`digits-refused.json` is the reply of `tracking-logs` for an order code with phone digits that
are not the parcel's; GHN answers an unknown order code the same way. It keeps the live reply's
code and messages. `pass-refused.json` is the reply to a lookup whose Turnstile pass GHN does not
take, with the code the page's script reads.

`delivered.json` and `in-transit.json` have the shape the tracking page's script reads: the
order in `data.order_info`, with its status, estimate and addresses, and its scans in
`data.tracking_logs`, each with a status code, its label, a clock, an action code, the post
office's address, a reason and the staff member who scanned it. `delivered.json` goes from the
order to its closing after the delivery, with a failed attempt, a repeated arrival and a reason
holding a phone number, and its clocks state their offset. `in-transit.json` has wall clocks
without one, lists the newest scan first and has a scan without a label.

Order codes, labels' reasons, names, places, addresses, phone numbers and clocks are invented.
