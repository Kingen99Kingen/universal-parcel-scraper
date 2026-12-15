# Fixtures

`delivered.html`, `in-transit.html` and `returned.html` follow the card markup whose ids name
the number, which the parser also reads, without styles, scripts, header and footer: the hidden
notice for an unknown number, the search form, then one card with the progress rail, the origin
and destination, GlobalPost's number, the final-mile partner and its number, the service and
the scans, newest first under one header per day.

- `delivered.html` is a parcel delivered by Royal Mail. One facility scan is listed twice, one
  comes twelve minutes past midnight, one is at a place the tracker shows as "Not Available",
  one at the shipper's ZIP code and one without a place.
- `in-transit.html` is a parcel on its way with Canada Post after customs, with scans relayed
  from USPS and Canada Post, a facility whose place ends in a cut-off ZIP code and a place with
  trailing spaces.
- `returned.html` is a parcel Canada Post failed to deliver and sent back: customs and USPS scans
  on the way home, then "Delivered" at the sender's town, under a heading that names the
  recipient's.

`rendered.html` is the tracking page as the browser leaves it once the site's script has filled
the card in from GlobalPost's API, without scripts and styles but with the templates the page
keeps: a parcel delivered by PHLPost.

`not-found.html` is the search page an unknown number sends the browser to, as the browser
leaves it once the notice shows, trimmed to its search form. The page keeps the not-found wording
in its markup while the notice is hidden.

Numbers, partners' numbers, towns, facilities, ZIP codes and clocks are invented.
