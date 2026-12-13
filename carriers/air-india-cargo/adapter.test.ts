import { expect, it, vi } from 'vitest';
import { carrierIdFromName } from '../../core/catalog/hints.js';
import { detectCarrierMatch } from '../../core/detection/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter, AIR_INDIA } from './adapter.js';

// A made-up Air India waybill whose serial passes the check digit, which the portal answers with nothing.
const WAYBILL = '09899999992';
const token = 'guest.session.token';
const login = JSON.stringify({ data: { loginAsAnonymousUser: { security: { id_token: token, exp: 1 } } } });
const empty = JSON.stringify({ data: { GetShipmentsByAwbs: [] } });
const none = JSON.stringify({ data: { GetShipmentActivityByAwb: { items: [] } } });
const tracker = (fetcher: typeof fetch) => adapter({ fetcher, recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });

it('takes the airline’s names and claims no shape, since every airline’s waybills share it', () => {
  for (const name of ['Air India Cargo', 'Air India', 'Air Vistara Cargo', 'Vistara', '印度快运航空', '塔拉航空']) expect(carrierIdFromName(name), name).toBe('air-india-cargo');
  expect(detectCarrierMatch(WAYBILL).candidates ?? []).not.toContain('air-india-cargo');
  expect(AIR_INDIA).toMatchObject({ prefix: '098', origin: 'https://aicargoportal.airindia.com' });
});

it('opens a guest session on Air India’s portal and reads an empty answer for the whole waybill as not found', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(login))
    .mockImplementation(async (_url, init) => new Response(String(init?.body).includes('GetShipmentsByAwbs(') ? empty : none));
  await expect(tracker(fetcher).track({ number: '098-9999 9992' })).rejects.toMatchObject({ kind: 'not_found' });
  expect(fetcher).toHaveBeenCalledTimes(3);
  const [url, signIn] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe('https://aicargoportal.airindia.com/portalgateway/graphql');
  expect(new Headers(signIn?.headers).get('Origin')).toBe('https://aicargoportal.airindia.com');
  for (const [, request] of fetcher.mock.calls.slice(1)) {
    expect(new Headers(request?.headers).get('Authorization')).toBe(`Bearer ${token}`);
    expect(String(request?.body)).toContain(WAYBILL);
  }
});

it('sends nothing for another airline’s prefix or a failed check digit', async () => {
  const fetcher = vi.fn<typeof fetch>();
  for (const number of ['603-99999992', '098-99999993']) {
    await expect(tracker(fetcher).track({ number }), number).rejects.toMatchObject({ kind: 'invalid_input' });
  }
  expect(fetcher).not.toHaveBeenCalled();
});
