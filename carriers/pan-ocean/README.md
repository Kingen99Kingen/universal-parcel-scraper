# Pan Ocean

Pan Ocean parcels use enabled universal providers. There is no dedicated adapter.

Pan Ocean (팬오션), formerly STX Pan Ocean and part of the Harim group since 2015, is a Seoul shipping company with a container line. Track123 lists it under its current and former names, as 韩国世腾泛洋船务有限公司(PAN OCEAN) and 世腾船务(STX).

## Numbers

Its containers carry the POLU owner prefix, which the [BIC registry](https://www.bic-code.org/bic-codes/polu/) gives it, and older ones STXU. Its tracker's script takes bills of 16 characters starting with POBU, bookings of 14 and containers of 11. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its easyCon portal reads a JSON lookup that answered public container numbers without a cookie or CAPTCHA, with a key the page derives from the date, but no adapter has been built on it yet.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
