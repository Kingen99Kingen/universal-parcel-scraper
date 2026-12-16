# 1Express

The 1express that TrackingMore lists is [ComOne Express](../comone-express/README.md) (商壹国际物流),
a Shenzhen cross-border forwarder with a Malaysian branch. Its numbers are ComOne Express's, so
`tracking.adapter` is `comone-express` and there is no adapter here. See
[ComOne Express](../comone-express/README.md) for how it works.

- The `1express` id is kept for display and search by TrackingMore's name. The tracking link and
  the canary are ComOne Express's; pasted links to `com1logistics.com` read as ComOne Express's.

## Numbers

No public page shows one of its tracking numbers or states their layout, so there is no rule.

## Testing

```sh
npm run test:carriers:live -- carriers/comone-express
```
