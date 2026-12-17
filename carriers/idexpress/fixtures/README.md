# Fixtures

`refused.json` is the generic refusal both lookups send with HTTP 400: to an unknown waybill, to
a known one with wrong phone digits and to one asked without digits. `check-invalid.json` keeps
the live shape and message of `validate` for a waybill ID Express does not show, with the
placeholder entry it puts in the other list. `check-valid.json` lists the waybill as `valid` in
the same shape.

`delivered.json` and `in-transit.json` have the shape of the tracker page's sample reply to
`attest/web`: one record in `data` with the sender, recipient and towns, and the scans in
`scanLineVOS`, newest first, each with `recordTime`, `operationType` and the fields the page's
sentences read. `delivered.json` runs from the created waybill to the delivery, with one arrival
repeated and an operation type the page does not label; its out-for-delivery scan names a
courier with a phone number. In `in-transit.json` the departure's next stop holds a phone number,
and the newest scan is a delivery problem.

Waybills, names, places, phone numbers and clocks are invented.
