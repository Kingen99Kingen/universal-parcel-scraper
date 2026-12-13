import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter, API } from './adapter.js';
import { parseLiftitReply } from './parser.js';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const delivered = fixture('delivered.json');
const missing = fixture('not-found.json');
const reply = JSON.parse(delivered);
const ORDER = reply.uuid as string;
const withOrder = (fields: Record<string, unknown>) => JSON.stringify({ ...reply, ...fields });
const history = (...entries: Array<[string, string]>) => entries.map(([codename, timestamp]) => ({ codename, timestamp }));
const environment = (fetcher: typeof fetch) => ({ fetcher, recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });

describe('Liftit', () => {
  it('reads a finished order’s statuses newest first, by the page’s labels, and dates its delivery', () => {
    const result = parseLiftitReply(delivered, ` ${ORDER.toLowerCase()} `);
    expect(result.events!.map(({ time, description, provider_code, stage }) => [time, description, provider_code, stage])).toEqual([
      ['2026-03-02T15:42:10-05:00', 'Finalizada', 'finished', 'delivered'],
      ['2026-03-02T11:03:55-05:00', 'En distribución', 'on_delivery', 'out_for_delivery'],
      ['2026-03-02T09:12:40-05:00', 'En recolección', 'on_collect', 'registered'],
      ['2026-03-02T07:30:02-05:00', 'Agendada', 'scheduled', 'registered'],
      ['2026-03-01T21:00:00-05:00', 'En Planeación', 'on_planning', 'registered'],
      ['2026-03-01T19:20:31-05:00', 'Creada', 'created', 'registered'],
    ]);
    expect(result).toEqual(expect.objectContaining({ status: 'delivered', current_stage: 'delivered', current_stage_source: 'carrier_map',
      provider_code: 'finished', last_status_text: 'Finalizada', last_update: '2026-03-02T15:42:10-05:00', expected_delivery: null,
      delivered_at: '2026-03-02T15:42:10-05:00' }));
    expect(result).not.toHaveProperty('expected_delivery_from');
  });

  it('gives an open order its delivery promise, sorts a history the reply lists oldest first, and keeps UTC offsets', () => {
    const open = parseLiftitReply(withOrder({ current_status: { codename: 'on_delivery' },
      status_history: history(['created', '2026-03-01T19:20:31Z'], ['on_delivery', '2026-03-02T16:03:55Z']) }), ORDER);
    expect(open.events!.map(({ time, provider_code }) => [time, provider_code])).toEqual([
      ['2026-03-02T16:03:55Z', 'on_delivery'], ['2026-03-01T19:20:31Z', 'created']]);
    expect(open).toMatchObject({ status: 'out_for_delivery', current_stage: 'out_for_delivery', last_status_text: 'En distribución',
      expected_delivery_from: '2026-03-02T08:00:00-05:00', expected_delivery: '2026-03-02T18:00:00-05:00' });
    expect(open).not.toHaveProperty('delivered_at');
    const days = parseLiftitReply(withOrder({ current_status: { codename: 'on_planning' }, start_delivery_promise_datetime: '2026-03-02',
      end_delivery_promise_datetime: '2026-03-04' }), ORDER);
    expect(days).toMatchObject({ current_stage: 'registered', expected_delivery_from: '2026-03-02', expected_delivery: '2026-03-04' });
    const unpromised = parseLiftitReply(withOrder({ current_status: { codename: 'paused' }, start_delivery_promise_datetime: null,
      end_delivery_promise_datetime: undefined }), ORDER);
    expect(unpromised).toMatchObject({ status: 'exception', current_stage: 'exception', last_status_text: 'Pausada', expected_delivery: null });
  });

  it('keeps a time without an offset as a wall clock, as the page shows it on the viewer’s clock', () => {
    const result = parseLiftitReply(withOrder({ status_history: history(['created', '2026-03-01 19:20'], ['finished', '2026-03-02T15:42:10.5']) }), ORDER);
    expect(result.events!.map(({ time, local_time, provider_code }) => [time, local_time, provider_code])).toEqual([
      [undefined, '2026-03-02T15:42:10', 'finished'], [undefined, '2026-03-01T19:20:00', 'created']]);
    expect(result).toMatchObject({ last_update: null, last_update_local: '2026-03-02T15:42:10', current_stage: 'delivered' });
    expect(result).not.toHaveProperty('delivered_at');
    // A history mixing instants and wall clocks keeps the reply's order, which the page reads as newest first.
    const mixed = parseLiftitReply(withOrder({ status_history: history(['created', '2026-03-01T19:20:31'], ['finished', '2026-03-02T20:42:10Z']) }), ORDER);
    expect(mixed.events!.map(({ provider_code }) => provider_code)).toEqual(['created', 'finished']);
  });

  it('reads returned, cancelled and unknown statuses', () => {
    const returned = parseLiftitReply(withOrder({ current_status: { codename: 'returned' },
      status_history: history(['returned', '2026-03-03T10:00:00-05:00'], ...reply.status_history.slice(1).map((entry: { codename: string; timestamp: string }) =>
        [entry.codename, entry.timestamp] as [string, string])) }), ORDER);
    expect(returned).toMatchObject({ status: 'exception', current_stage: 'returned', last_status_text: 'Devuelta', expected_delivery: null });
    expect(returned).not.toHaveProperty('delivered_at');
    const cancelled = parseLiftitReply(withOrder({ current_status: { codename: 'cancelled' },
      status_history: history(['cancelled', '2026-03-01T20:00:00-05:00'], ['created', '2026-03-01T19:20:31-05:00']) }), ORDER);
    expect(cancelled).toMatchObject({ status: 'exception', current_stage: 'exception', last_status_text: 'Cancelada', expected_delivery: null });
    // A status the page has no label for keeps its codename and no stage; the newest known status sets the parcel's.
    const unknown = parseLiftitReply(withOrder({ current_status: { codename: 'on_hold' },
      status_history: history(['on_hold', '2026-03-02T12:00:00-05:00'], ['on_delivery', '2026-03-02T11:03:55-05:00']) }), ORDER);
    expect(unknown.events![0]).toEqual({ time: '2026-03-02T12:00:00-05:00', description: 'on_hold', provider_code: 'on_hold' });
    expect(unknown).toMatchObject({ provider_code: 'on_hold', last_status_text: 'on_hold', current_stage: 'out_for_delivery' });
  });

  it('reads an order without statuses as no history and another order as inconclusive', () => {
    expect(() => parseLiftitReply(withOrder({ status_history: [] }), ORDER)).toThrow(expect.objectContaining({ name: 'NoHistoryError' }));
    expect(() => parseLiftitReply(withOrder({ uuid: 'O00000000000000002L' }), ORDER)).toThrow(expect.objectContaining({ kind: 'indeterminate' }));
  });

  it('refuses replies it cannot read', () => {
    for (const body of ['<html></html>', '[]', missing, JSON.stringify({ ok: true }), withOrder({ uuid: 1 }), withOrder({ current_status: null }),
      withOrder({ current_status: { codename: 'Finished!' } }), withOrder({ status_history: null }), withOrder({ status_history: [{ codename: 'created' }] }),
      withOrder({ status_history: history(['created', '01/03/2026 - 07:20 pm']) }), withOrder({ status_history: history(['created', '2026-02-30T10:00:00Z']) }),
      withOrder({ status_history: history(['created', '2026-03-01T24:00:00Z']) }), withOrder({ status_history: [{ codename: 4, timestamp: '2026-03-01T10:00:00Z' }] })]) {
      expect(() => parseLiftitReply(body, ORDER), body.slice(0, 80)).toThrow(expect.objectContaining({ kind: 'schema' }));
    }
  });

  it('asks the tracking page’s search for any code, reads its 404 as not found, and another answer as an unavailable tracker', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(missing, { status: 404 }));
    const tracker = adapter(environment(fetcher));
    await expect(tracker.track({ number: 'tzz0 0000 0000 0000 0000l' })).rejects.toMatchObject({ kind: 'not_found' });
    await expect(tracker.recognize!('OZZ00000000000000000L')).resolves.toEqual({ known: false });
    expect(String(fetcher.mock.calls[0]![0])).toBe(`${API}?uuid=TZZ00000000000000000L&validate_parameters=view_pod_in_web_tracking`);
    expect(String(fetcher.mock.calls[1]![0])).toBe(`${API}?uuid=OZZ00000000000000000L&validate_parameters=view_pod_in_web_tracking`);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ method: 'GET', headers: expect.objectContaining({ 'client-type': 'Web', language: 'es' }) });
    const answered = vi.fn<typeof fetch>().mockImplementation(async () => new Response(delivered, { status: 200 }));
    await expect(adapter(environment(answered)).recognize!(ORDER)).resolves.toMatchObject({ known: true });
    for (const number of ['T0;1', 'ABCDEFGH', 'T1', 'T'.repeat(40) + '1']) {
      await expect(tracker.track({ number }), number).rejects.toMatchObject({ kind: 'invalid_input' });
    }
    const answer = (status: number, body = '') => adapter(environment(vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }))))
      .track({ number: ORDER });
    await expect(answer(429)).rejects.toMatchObject({ kind: 'rate_limited' });
    await expect(answer(403)).rejects.toMatchObject({ kind: 'challenge' });
    // The former API's answer to every code, a redirect and a refused query are a moved or changed service.
    await expect(answer(404, JSON.stringify({ errors: { code: 404, message: 'Bienvenido al API de liftit' } }))).rejects.toMatchObject({ kind: 'transport' });
    await expect(answer(404, '<html></html>')).rejects.toMatchObject({ kind: 'transport' });
    await expect(answer(301)).rejects.toMatchObject({ kind: 'transport' });
    await expect(answer(422, JSON.stringify({ status: 422, code: 1010105, details: [{ error: 1010111 }] }))).rejects.toMatchObject({ kind: 'transport' });
  });
});
