# Ghana Post

Ghana Post is Ghana's national postal service. Its local tracker lists an item's scans in Ghana
and, for items that leave or enter the country, the scans of the leg abroad.

## How it works

One `trawl` step: the tracker at `epstools.ghanapost.com.gh/tracklocal.php` answers only after a
Google reCAPTCHA v2 checkbox, so the browser service opens it, enters the number, ticks the
checkbox or solves it by audio, and sends the form
([helper](../../trawl/ghana-post-browser.mjs)). The form posts the number and the checkbox's
answer back to the same page, which returns the result as HTML. The helper binds that one
request to the whole number and returns the number the page names and the rows of its two
tables. The answer, cookies and page HTML stay in the browser.

## Notes

- "Local Tracking Information for" the number lists Ghana's scans, on Ghana's clock, which keeps
  UTC all year. "Foreign Tracking Information" lists the leg abroad, each row opening with a
  two-letter event code (`OK: DELIVERY.`). The page gives no zone for those rows, and they are
  written where the parcel was, so they keep their wall clocks.
- The two tables are separate legs, so the rows are ordered newest first by their wall clocks.
- The foreign delivery names who collected the item, which becomes the signatory.
- "No tracking information record on parcel." is the page's answer for a number it does not know.
  A page without that notice and without a table is not a missing item.

## Limitations

Without the browser service there is no lookup. Google refuses the reCAPTCHA's audio from
addresses it marks as automated, and the checkbox then asks for pictures, so a browser service on
such an address gets a challenge. The page has no ETA, weight, sender or recipient.

## Numbers

Ghana Post's letters, parcels and EMS items carry UPU S10 numbers ending in `GH`. Generic
postal detection handles these numbers, so no rule for Ghana Post claims them.

## Links

The form posts the number with the checkbox's answer and shows the result on the same page, so
there are no tracking links. The homepage opens this tracker. Its international tracker uses the
UPU's Global Track & Trace, already covered by the UPU provider.

## Testing

`npm run test:carriers:live -- carriers/ghana-post`, with `FLARESOLVERR_URL` and optionally
`GHANA_POST_TRACKING_NUMBER` and `GHANA_POST_UNKNOWN_NUMBER` set outside the repository.
