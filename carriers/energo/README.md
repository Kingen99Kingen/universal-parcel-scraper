# Energo Logistic

Energo Logistic parcels use enabled universal providers. There is no dedicated adapter.

Energo Logistic is an Italian carrier that delivers household appliances and other bulky
goods for retailers and manufacturers, with delivery appointments agreed by phone.

## Numbers

Shipment numbers are `EN`, two digits, six digits and a final digit, printed with dashes, as
complaints addressed to Energo Logistic show. `energo-1` claims the dashed form. Without the
dashes the number is two letters and nine digits, which GLS Italy's low rule also reads as one
of its depot codes, so the undashed form stays unclaimed.

## Why there is no adapter

Every lookup needs the customer's e-mail address or mobile number beside the order number.

## Links

Energo's tracking page passes the order number and the e-mail address or mobile number to its
result page, which embeds Bluelinks' tracker at `app1.bluelinks.it/tracking/tracking.php`. No
address opens a parcel from its number alone.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
