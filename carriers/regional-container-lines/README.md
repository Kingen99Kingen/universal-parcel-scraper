# Regional Container Lines

Regional Container Lines parcels use enabled universal providers. There is no dedicated adapter.

Regional Container Lines (RCL, 宏海箱运) is a Bangkok container line. Track123 lists it as 宏海箱运(RCL).

## Numbers

Its containers carry the REGU owner prefix, which the [BIC registry](https://www.bic-code.org/bic-codes/regu/) gives an RCL company, and its tracker takes a bill, a booking or a container. Detection has no rule. The samples and their sources are in [`numbers.json`](numbers.json).

## Why there is no adapter

Its cargo tracker needs a Cloudflare Turnstile token; without one its JSON lookup answers HTTP 401. A browser got the token without a visible challenge.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
