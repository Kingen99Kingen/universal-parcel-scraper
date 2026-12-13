# United Worldwide Couriers

United Worldwide Couriers parcels use enabled universal providers. There is no dedicated
adapter.

United Worldwide Couriers is an international courier based in New Delhi, India. It
forwards shipments through a partner such as UPS and shows the partner's number next to its
own.

## Numbers

A lookup archived from its former tracker shows a seven-digit air waybill. Seven digits are
printed by many carriers, so no rule claims them.

## Why there is no adapter

The tracker's search posts `awb_number` to `https://unitedcouriers.biz/tracking/search`, which
answers JSON without a cookie, token or browser, and answers an unknown number with
`found: false` and a notice. The archived air waybill is no longer found, and no current public
number is known to check a found reply against.

## Links

`/tracking?awb_number={number}` opens one shipment: the tracker's script fills its field from
the address and searches. The former tracker took the number as `afno` on `TrackDetails.asp`;
such links are still read.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
