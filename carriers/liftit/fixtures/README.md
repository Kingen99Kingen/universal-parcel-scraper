# Liftit fixtures

Replies of the tracking page's `orders-domain.liftit.co/api/v2/tracking` call.

- `delivered.json`: synthetic. No public code answers on the relaunched tracker, so this order holds
  only the fields the tracking page's code reads, with invented values: its code, status, status
  history, delivery promise, the shop's order number and logo, and one trip.
- `not-found.json`: the HTTP 404 reply for `TZZ00000000000000000L`, an invented code.
