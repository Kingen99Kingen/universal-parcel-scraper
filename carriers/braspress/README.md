# Braspress

Braspress Transportes Urgentes Ltda., founded in 1977 and based in Guarulhos, carries part loads and
parcels, including online orders, across Brazil from over a hundred branches of its own, and to
Argentina and the rest of Mercosur through Braspress Transportes International. Its site is
braspress.com. Tracked through its own tracker by the recipient's CPF.

## How it works

1. `direct`: the tracker that the site's "Rastreie sua encomenda" form opens in a frame, for the
   CPF alone. `https://blue.braspress.com/w/tracking/?cpfCnpj=<CPF>&pedidoNf=` opens the session
   and sends the browser on to `/w/tracking/find` with the same query, which answers with the
   page. A redirect to a search for another tax id is a schema error. The search can take half a
   minute, so a lookup gets a minute; a request that fails to reach the tracker is tried once more.

- "Nenhuma encomenda foi encontrada!" in place of the list is not found, and "Cpf ou cnpj
  inválido!", Braspress's own check refusing the tax id, is invalid input. Another notice or page
  is a schema error, a bot check or HTTP 403 a challenge.
- A CPF can have several shipments. The adapter reads the one with the newest history entry, or
  the first listed when none has one. Each listed shipment pairs with its history in the page's
  order; a page whose histories do not pair with its shipments is a schema error.

## Numbers

The number is the recipient's CPF: eleven digits with the check digits the form checks
(`isValidCpf` in [core/detection](../../core/detection/cpf.ts)), bare or written 000.000.000-00.
It is a person's tax id, not a number Braspress prints, so there is no detection rule and
recognition never asks Braspress. No universal provider tracks a CPF: `isCpfNumber(number, 'BR')`
lets a consumer keep one away from them.

The tracker also takes a CNPJ with the merchant's order or invoice number, and has no field for
Braspress's own transport documents. The catalog has no input for those.

## Notes

- The layout of a found shipment comes from what public clients of the tracker read: the summary
  table's `dt-status`, `dt-previsao-entrega` and `dt-tipo-entrega` cells, under the headings
  STATUS, PREVISÃO DE ENTREGA and TIPO DE ENTREGA, and the `vertical-time-line-date` and
  `vertical-time-line-info` pairs of each `details-container`, oldest first. No public reply shows
  one, so the fixture for it is synthetic.
- Runs of six or more digits in a status or history entry are not read: they could be a phone or
  tax id number.
- Statuses and history entries come without codes, in Portuguese; the shared wording rules stage
  them. An entry they do not know, such as the closing of the transport document after a
  delivery, leaves the stage of the last one they know.
- Dates are wall clocks, read in the catalog zone, and the expected delivery a day. A delivered
  shipment has no expected day.
- A search keeps Braspress's tracker busy for up to half a minute, and public clients note that it
  blocks frequent use, so the catalog asks for a refresh at most hourly, and two hours after a
  failed one.

## Limitations

- Only the newest shipment of a CPF is read.
- No places, delivery day column or invoice number are read.
- The tracker does not answer every network: a lookup from one it ignores times out.

## Testing

`BRASPRESS_CPF=<your CPF> npm run test:carriers:live -- carriers/braspress`

Without `BRASPRESS_CPF`, only the control runs: a CPF with a wrong check digit, which Braspress's
own check refuses.
