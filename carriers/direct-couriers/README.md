# Direct Couriers

Direct Couriers parcels use enabled universal providers. There is no dedicated adapter.

Direct Couriers is an Australian same-day courier with its own drivers in Sydney, Melbourne,
Brisbane, Perth, Adelaide and Auckland. Its Direct Home service delivers online orders to
homes. It is a different company from Direct Freight Express.

## Numbers

Its tracker takes a job number, a reference or an order number. No public source shows a whole
job number, so the corpus is empty and no rule claims a layout.

## Why there is no adapter

Its tracker answers a GET or POST to `online/jobtrackgen.cl` with the job as `job_id`, the
reference as `reference` or the order as `order_no`, without a session, and says "Job not
found" for an unknown one. No public page shows a whole job number, so no found reply has been
seen.

## Links

`appsrv.directcouriers.com.au/online/jobtrackgen.cl?job_id={number}` opens one job: the
tracker reads `job_id` by GET as well as from its form.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
