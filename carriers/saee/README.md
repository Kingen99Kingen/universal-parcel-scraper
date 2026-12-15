# Saee

Saee parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

Saee waybills are `OS`, eight digits and `KS`. `saee-1` claims that shape; archived lookups on
Saee's tracking page show no other layout for its shipments.

## Why there is no adapter

Saee's sites, its tracking form included, answer only HTTP 503 from their load balancer,
and its apps have left the App Store, so no Saee tracker is left to read.

## Links

The tracking form opened one waybill from `saee.sa/en/track-your-shipment?waybill={number}`, and
older links used `trackingnum` on `saee.sa/trackingpage`; the library reads both. The catalog links
no page, since neither answers.

## Retrieval limits

The Android package `com.saee.customers` is listed as
[HalaBag](https://play.google.com/store/apps/details?id=com.saee.customers), a luggage service from
BAGGAGE SOLUTIONS COMPANY. That listing does not establish coverage of Saee’s historical waybills.
Other similarly named apps are not a supported source for this Saudi network. Among them is Sa'ee
Logistic Services, on saee-logistics.com and in the App Store: it gives `SAE-` references, and its
site's public tracking API answers HTTP 404.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
