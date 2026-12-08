# ShipWays fixtures

- `found.json` is synthetic, in the layout the tracking page's script reads: a shipment's scans oldest first, one
  dated when ShipWays received it, and a repeated scan.
- `documented-example.json` is the API's live answer for the order ID the tracking page suggests trying.
- `not-found.json` is the API's live HTTP 404 answer for an invented number.
