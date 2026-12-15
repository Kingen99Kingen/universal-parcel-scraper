# EMEX

EMEX parcels use enabled universal providers. There is no dedicated adapter yet.

EMEX is a Kazakh courier founded in 2004, FedEx's licensee in Kazakhstan and part of TransInvest
(Militzer & Münch). It delivers across Kazakhstan with its branches, lockers and partners. Its
site is emex.kz. It is not emex.ru or emex.ae, which sell car parts.

## Numbers

No public page shows an EMEX number, so no rule names it.

## Why there is no adapter

No public number is known to check its tracker's replies against, and an archived number gets
the same answer as an unknown one.

## Retrieval lead

The tracking page asks two WordPress actions on `admin-ajax.php` without a cookie, key or
CAPTCHA: `emex_search_order` finds the order by its number, and `emex_get_traces` lists its
scans by the order's id, with UTC clocks. An unknown number gets `success: false` and
"Заказ … не найден".

## Links

The tracking page opens a number from its `id` parameter.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
