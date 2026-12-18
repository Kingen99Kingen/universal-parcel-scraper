# Ambro Express

Tracks the Polish courier's oversized parcels, including cross-border deliveries.

## Retrieval

The public tracking form posts one shipment number and the fixed form action
value `send` to the tracking page. The JSON reply contains the history table
for that submission and carries no separate shipment identifier. The form's
`Nie znaleziono` response means it could not find the shipment.

The table gives dates, local clock times and statuses in Polish. It gives no
scan locations or offsets.

## Numbers

Its shipment numbers are thirteen digits. The public samples and the parcels app readers tracked
open with 20 or 21, so those make Ambro Express a low-confidence candidate (`ambro-express-1`).
Thirteen digits are many carriers' layout, so recognition asks Ambro Express beside the others only
for lookups from Poland and the neighbours it serves, and last from elsewhere. The form's `Nie
znaleziono` is a positive not-found, so recognition uses the same lookup. Other numbers are tracked
when Ambro Express is chosen, or from its tracking page with the shipment number in the URL
fragment.

## Testing

`AMBRO_EXPRESS_TRACKING_NUMBER=… npm run test:carriers:live -- carriers/ambro-express`
