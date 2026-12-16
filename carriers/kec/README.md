# KEC

KEC is the short name of [KEC eCommerce](../kec-ecommerce/README.md), the cross-border e-commerce
arm of the Hong Kong logistics group KLN. AfterShip lists it as KEC. Its numbers are KEC
eCommerce's, so `tracking.adapter` is `kec-ecommerce` and there is no adapter here. See
[KEC eCommerce](../kec-ecommerce/README.md) for how it works.

- The `kec` id is kept for display and search by the short name. The tracking link and the canary
  are KEC eCommerce's; pasted links to `kec.kln.com` read as KEC eCommerce's.

## Numbers

No public page shows one of its tracking numbers or states their layout, so there is no rule.

## Testing

```sh
npm run test:carriers:live -- carriers/kec-ecommerce
```
