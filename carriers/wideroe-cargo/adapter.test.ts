import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { carrierIdFromName } from '../../core/catalog/hints.js';
import { detectCarrierMatch } from '../../core/detection/index.js';
import { InvalidInputError, NotFoundError } from '../../core/errors/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter, WIDEROE } from './adapter.js';

// A made-up Widerøe waybill whose serial passes the check digit, which the tracker answers as unknown,
// and Copa's no-record reply from the same platform, renumbered for it.
const WAYBILL = '701-99999992';
const notFound = readFileSync(new URL('../copa-airlines-cargo/fixtures/not-found.html', import.meta.url), 'utf8')
  .replaceAll('230-48271635', WAYBILL).replace('value="230"', 'value="701"').replace('\n48271635</textarea>', '\n99999992</textarea>');
const environment = (fetcher: typeof fetch) => ({ fetcher, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null });

it('takes the airline’s names and claims no shape, since every airline’s waybills share it', () => {
  for (const name of ['Widerøe Cargo', 'Wideroe Cargo', 'Widerøe', 'Wideroe', '維德勒航空']) expect(carrierIdFromName(name), name).toBe('wideroe-cargo');
  expect(detectCarrierMatch(WAYBILL).candidates ?? []).not.toContain('wideroe-cargo');
  expect(WIDEROE).toMatchObject({ prefix: '701', route: 'link' });
});

it("opens the tracker's link for the whole waybill, follows its encrypted same-page redirect and reads the no-record answer as not found", async () => {
  const encrypted = 'https://wf.smartkargo.com/FrmAWBTracking.aspx?encrpt=1&AWBPrefix=demo-prefix&AWBNo=demo-serial';
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: encrypted.slice(25) } }))
    .mockResolvedValueOnce(new Response(notFound));
  await expect(adapter(environment(fetcher)).track({ number: ' 70199999992 ' })).rejects.toThrow(NotFoundError);
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual(['https://wf.smartkargo.com/FrmAWBTracking.aspx?AWBPrefix=701&AWBNo=99999992', encrypted]);
});

it('sends nothing for another airline’s prefix or a failed check digit', async () => {
  const fetcher = vi.fn<typeof fetch>();
  for (const number of ['230-99999992', '701-99999993', '99999992']) {
    await expect(adapter(environment(fetcher)).track({ number }), number).rejects.toThrow(InvalidInputError);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
