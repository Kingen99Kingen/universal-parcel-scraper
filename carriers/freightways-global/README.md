# Freightways Global

The native adapter reads the public GoSweetSpot page at `track.fgmailconnect.co.nz/?id=…`.
It supports the verified single-parcel inbound import labels and their GSS/account aliases. The requested
reference, heading and separate tracking identities must agree, and the shipment must identify
FG International's customs and final-mile handover leg. A partner-only page is insufficient.
DAI Post keeps detection of its labels; there is no new broad number rule or recognition probe.

The same page answers imports labelled for Post Haste, `PHC` and nine digits, from the day the label is
allocated, with the label, a GSS alias and the account's form of the label as identities. Post Haste's
own lookup knows them only once they reach New Zealand. The adapter does not read them yet: before
customs the page shows neither the international forwarding marker nor the handover leg its identity
check needs.

All history rows are read, including the hidden parcel-detail rows used for identity checks.
Customs-data notices are administrative. A scan's wording and place are kept as the page shows them,
up to a link or phone number; a scan is staged without the recipient or signatory its wording names. Scan clocks stay local in source order; service duration
and the page's delivery date are not an ETA. Account links, per-parcel barcodes and freeform
references are omitted: these imported labels need sender-account context at NZ Couriers, so no
bare-number partner lookup is inferred. Empty search results remain inconclusive because histories
expire.

Retrieval uses the caller's transport, cancellation and aggregate budget, with one network-only
retry. Enabled universal providers remain available.

Run `FREIGHTWAYS_GLOBAL_TRACKING_NUMBER=… FREIGHTWAYS_GLOBAL_UNKNOWN_NUMBER=… npm run test:carriers:live -- carriers/freightways-global/adapter.live.test.ts` with private inputs.
