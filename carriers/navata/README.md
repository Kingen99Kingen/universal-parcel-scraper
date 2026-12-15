# Navata Road Transport

Navata Road Transport parcels use enabled universal providers. There is no dedicated adapter.

Navata Road Transport is a road carrier based in Vijayawada, Andhra Pradesh. It carries parcels,
part loads and full truckloads across India through its branches and franchises. Its site is
navata.com.

## Numbers

The tracking form's example shows a waybill as one letter and six digits. That shape is shared
with other carriers.

## Why there is no adapter

Its tracker finds a waybill only with its booking date, and the library takes no booking date
as a tracking input.

## Retrieval

The tracking page sends the waybill number and its booking date together as `wbstdets`, the
number and the date as dd/mm/yyyy joined by a colon, to
`online.navata.com/SENDMAIL/wbtrackjson.jsp`, which answers JSON.

## Links

The tracking page opens a waybill only when the address also carries its booking date, so no
address opens one parcel from its number.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
