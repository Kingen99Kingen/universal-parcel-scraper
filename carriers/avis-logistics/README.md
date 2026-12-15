# Avis Logistics

Avis Logistics parcels use enabled universal providers. There is no dedicated adapter yet.

Avis Logistics is an Almaty courier for documents and cargo across Kazakhstan, with a Moscow
branch.

## Numbers

Waybills are thirteen zero-padded digits, a length many carriers share, so no rule names it.

## Why there is no adapter

The site's tracking form posts `trackNumber` to `/backend/modal_trace.php` without a login or
CAPTCHA and answers an unknown waybill with "Курьерская накладная не найдена". With no public
waybill, no found reply has been seen.

## Links

The home page reads the waybill from its `trace` parameter and looks it up.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
