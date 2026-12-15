# WINION LOGIS

WINION LOGIS parcels use enabled universal providers. There is no dedicated adapter.

## Numbers

WINION LOGIS (위니온로지스) delivers small and heavy parcels in Korea, including AliExpress orders
after customs clearance. It passes some parcels on to partner carriers such as Kunyoung, Logen,
Kyoungdong, Ilyang and CJ Logistics, which then track them under their own numbers.

Its tracker takes ten to fourteen digits. Customers report twelve-digit waybills starting 1206
for AliExpress parcels; older waybills started WL. Twelve digits are a shape many carriers
share, so no rule claims them.

## Why there is no adapter

The only public waybill answers the home page's lookup with a delivered notice and no scans, so no
reply with scans has been seen to check a parser against.

## Retrieval lead

The home page reads the waybill from `winionlogistics.com/api/winion_home/WIN_Tracking?T={number}`,
which answers JSON in three lists without credentials and does not repeat the number. A waybill
it does not hold comes back with all three lists empty.

The former tracker's page posts `jsQuery`, JSON with `PROC_KIND` `selTrackingInfoUser` and
`tracking_no`, to `winionlogis.com/GetSmartData`, which answers without a session. Its `LIST`
gives each scan's date, branch and status, beside the delivering agent, delivery photos and the
receiver's name, phone and address, which an adapter must not keep. A waybill it does not hold
comes back with empty lists.

## Links

The home page's lookup reads the number from `num`, so
`winionlogistics.com/home.html?num={number}` opens one parcel. The former tracker,
`winionlogis.com/Trace.do?T={number}`, also opens one parcel.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
