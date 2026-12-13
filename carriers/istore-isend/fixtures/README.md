# Fixtures

Every number, name, place and date here is invented.

- `orders.json`: the order service's answer for a packed order that left with a courier, in the
  shape the service gives a public order.
- `empty.json`: its answer for a number it holds no order under.
- `courier.json`: the courier service's answer for the order's courier number, in the shape the
  tracking page's script reads: a delivery status, then scans that repeat a wording, a placeholder
  row and a collection that names its collector.
- `no-courier-file.txt`: the courier service's answer when it holds no file for the number: PHP's
  warning, then `false`.
