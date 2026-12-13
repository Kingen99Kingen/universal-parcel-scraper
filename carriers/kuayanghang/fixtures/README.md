# Fixtures

- `not-found.json` is the live reply of `GET kuayanghang.cn/api/track?documentCode=<number>`, the request its
  [tracking page](https://kuayanghang.cn/track) makes, for an invented number.

A found record is read with the Hualei platform's shared synthetic fixtures in
[carriers/gzyl/fixtures](../../gzyl/fixtures/README.md): the page's script draws the same fields
(`trackingNumber`, `consigneeCountry` and `trackDetails[]` of `track_date`, `track_location` and `track_content`).
