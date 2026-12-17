# WMYC

WMYC parcels use enabled universal providers. There is no dedicated adapter.

17TRACK and ParcelsApp list it as WM and WMYC.

ParcelsApp files Yanwen parcels' whole trip under WMYC too, the Canadian delivering partner's steps included. A rule scoped to WMYC and ParcelsApp ([core/status/scoped.ts](../../core/status/scoped.ts)) reads that partner's `TASK ASSIGNED` as in transit, as JS Express's map reads the same step.

## Numbers

No public page shows one of its tracking numbers or states their layout, so there is no rule.

## Why there is no adapter

The page those lists give for it no longer answers, so the catalog has no live official page for it and tracks it through the universal providers only.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
