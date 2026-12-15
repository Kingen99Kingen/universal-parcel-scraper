# PMM

PMM parcels use enabled universal providers. There is no dedicated adapter.

PMM (Paquetería y Mensajería) is a Mexican parcel and freight carrier based in Mazatlán.

## Numbers

Its tracker takes a tracking number or a business waybill of ten to twenty letters and digits.
The only example seen, in the help chat on its website, is twelve digits, a letter and four
digits. One example is too little to claim the layout, so no rule is proposed.

## Why there is no adapter

No public number has shown a found reply, so the tracker's movement list cannot be checked
against a real shipment.

## Retrieval lead

The tracking page asks `apibase.pmm.com.mx/pagepmm/api/v1/rastreo?numero={number}` without a key.
The page reads a `guia` summary with origin, destination, shipping and expected delivery dates, a
`detalle` list of movements with state, date and location, and five delivery milestones. An
unknown number answers HTTP 404 `NOT_FOUND`, "El numero de rastreo no existe."

## Links

The tracker's route `pmm.com.mx/rastreo/{number}` looks the number up on load, and is read as a
link.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
