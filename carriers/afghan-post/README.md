# Afghan Post

Afghan Post parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

Afghan Post prints UPU S10 numbers ending in `AF`, and its tracking page asks for the
13-character barcode. An archived lookup on its former tracker shows a letter it sent abroad
under another post's number. Generic postal detection handles S10 numbers, so Afghan Post has
no rule of its own.

## Why there is no adapter

Its site's tracking link leads to `track.afghanpost.gov.af`, which redirects to an
administration page that answers HTTP 403, so Afghan Post has no public tracker.

## Links

No page opens one parcel, so the catalog links none. The former tracker on afghanpost.gov.af
read the number from the `ID` parameter of `/track/index.php`; such links are still read.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
