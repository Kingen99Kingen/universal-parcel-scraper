# TOTE Maritime

TOTE Maritime parcels use enabled universal providers. There is no dedicated adapter.

TOTE Maritime, of Jacksonville and part of Saltchuk's TOTE Group, carries containers, trailers and vehicles between the US mainland and Puerto Rico, and between Tacoma and Anchorage. Track123 lists it by its code, TOTE, under a Chinese name that means Tropical Shipping, another Saltchuk line.

## Numbers

TOTE Maritime Puerto Rico's bookings and bills begin with VSSL000, as its [bill of lading instructions](https://www.totemaritime.com/wp-content/uploads/TMPR-Master-Bill-of-Lading-Instructions.pdf) say, and TOTE Maritime Alaska's shipments with SEA000 and six digits, as its [bill of lading](https://www.totemaritime.com/wp-content/uploads/TMAK-Bill-of-Lading.pdf) says. Its tracker shows containers with the STRU prefix. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its tracking search runs inside a Blazor Server page over a websocket, with an invisible reCAPTCHA Enterprise token, so there is no plain HTTP lookup to call. A browser got results without a visible challenge.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
