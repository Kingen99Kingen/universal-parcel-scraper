# Flyking Courier Services

Flyking Courier Services is a domestic courier network based in Mumbai, India. Tracked through
the tracker on www.flyking.in.

## How it works

`direct`: one `GET https://www.flyking.in/track/?cn={number}` with the `HX-Request` header the
tracker page's own script sends, so the reply is the result alone, a few kilobytes. No cookie,
session, token, browser or CAPTCHA is needed.

- A note's result prints its number, which must be the number asked: a result for another number
  is indeterminate.
- "We could not find this number" is a number the tracker does not know: not found.
- "This C'Note has no tracking updates yet" is a note the tracker knows without a scan: no
  history, with the reason `listed`.
- "Not a C'Note number" is an invalid input. HTTP 429 is a rate limit; a redirect or a missing
  route is a moved page, a bot check is a challenge, and any other answer is a schema failure.
- Recognition makes the same request.

## Network access

The tracking host answers only Indian networks; others get HTTP 403, "Not available from your
country". Consumers elsewhere supply an appropriately routed `fetcher` through the adapter
environment; proxy credentials stay with the consumer. A routed read can be slow, so the default
budget is twenty seconds.

## Notes

- Scans stand under their day's heading, newest first, with the time to the minute on India's wall
  clock and no offset. Each keeps it in `local_time`, and the catalog's Kolkata clock dates it.
- A scan's wording is its step, then the place the step names: the branch a note is booked for,
  the hub it is forwarded to, the delivery area. Its location is the branch or hub that scanned it.
- A delivery names who received the note after its step. The adapter keeps the receiver out of
  the wording and puts it in `signed_by`, unless the tracker writes only SIGN or STAMP.
- [`status.ts`](status.ts) stages a scan by its step, `{place}` standing for the place in the
  wordings of [`statuses.json`](statuses.json). When the newest scan's step is not there, the note
  takes the stage of Flyking's own state for it, the badge beside its number.

## Limitations

- No delivery estimate, weight, service or proof of delivery.
- The steps seen are booking, forwarding, delivery rounds and deliveries. Others, such as returns,
  are read by the shared wording rules or stay unstaged.

## Numbers

The tracker takes C'Note numbers, which are digits; the adapter takes seven to twelve.
Complaints give eight-digit numbers up to 2015 and nine-digit numbers from 2014 on, and the
tracker's examples have nine. Digit runs of these lengths are printed by many other carriers, so
no rule claims them: a caller names Flyking or pastes its link. The samples and their sources are
in [`numbers.json`](numbers.json).

## Links

`/track/?cn={number}` opens one note, and the library reads the number from that address.

## Testing

Set `FLYKING_TRACKING_NUMBER`, optionally `FLYKING_UNKNOWN_NUMBER`, and `FLYKING_PROXY_URL`, a
proxy with Indian egress, outside Git, then run:

```sh
npm run test:carriers:live -- carriers/flyking
```
