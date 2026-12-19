import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { carrierIdFromName } from '../../core/catalog/hints.js';
import { detectCarrierMatch } from '../../core/detection/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter, CITITRANS_LOOKUP, CITITRANS_PAGE, cititransRequest, CititransTracker, normalizeCititransNumber, parseCititransReply } from './adapter.js';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const found = fixture('found.json');
const missing = fixture('not-found.json');
const NUMBER = 'CT1000000001';
// The invented number of the live not-found answer.
const UNKNOWN = 'CT1234567890';
const json = (body: string, status = 200) => () => new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
const environment = (fetcher: typeof fetch) => ({ fetcher, recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
const answer = (...datas: unknown[]) => JSON.stringify({ code: 200, message: 'success', data: null, datas });
const entry = (track: unknown, number = NUMBER, status = 'FOUND') => ({ number, status, track });
const consignment = (...data: unknown[]) => entry({ trackType: 1, data });
const row = (at: string, namee: string, descen = '') => ({ occurrenceDate: at.slice(0, 10), occurrenceTime: at.slice(11), name: '', namee, desc: '', descen });
const step = (dealData: string, statuse: string, addressDec = '') => ({ statusc: '', statuse, dealData, addressDec });

describe('Cititrans replies', () => {
  it('reads a consignment’s cartons as one history newest first, delivered once every carton is', () => {
    const result = parseCititransReply(found, NUMBER.toLowerCase());
    expect(result.events!.map(({ local_time, description }) => [local_time, description])).toEqual([
      ['2026-03-11T14:20:00', 'Delivered (Dubai)'],
      ['2026-03-10T08:05:00', 'Out for delivery (Dubai)'],
      ['2026-03-08T16:30:00', '货物完成清关 (杰贝阿里)'],
      ['2026-03-04T22:10:00', 'Out of the warehouse (Dongguan e-commerce warehouse)'],
      ['2026-03-02T09:30:00', 'Shipment information received'],
    ]);
    expect(result).toMatchObject({ status: 'out_for_delivery', current_stage: 'out_for_delivery', last_status_text: 'Delivered (Dubai)',
      last_update: null, last_update_local: '2026-03-11T14:20:00', expected_delivery: null });
    const delivered = JSON.parse(found) as { datas: [{ track: { data: unknown[] } }] };
    delivered.datas[0].track.data.pop();
    expect(parseCititransReply(JSON.stringify(delivered), NUMBER)).toMatchObject({ status: 'delivered', current_stage: 'delivered' });
  });

  it('reads a consignment’s own rows, a carton’s in its place, in the order given for one minute', () => {
    const carton = { ...row('2026-03-02 09:30:00', 'Received at warehouse'),
      fbxBoxTrailDTOList: [row('2026-03-08 10:00:00', 'Shipped'), row('2026-03-08 10:00:00', 'Loaded into container')] };
    const chinese = { occurrenceDate: '2026-03-01', occurrenceTime: '08:00:00', name: '运单创建', namee: '', desc: '', descen: '' };
    const result = parseCititransReply(answer(consignment(row('2026-03-09 07:00', 'Arrived at the port', 'Jeddah'), carton, chinese)), NUMBER);
    expect(result.events!.map(({ local_time, description }) => [local_time, description])).toEqual([
      ['2026-03-09T07:00:00', 'Arrived at the port (Jeddah)'], ['2026-03-08T10:00:00', 'Shipped'],
      ['2026-03-08T10:00:00', 'Loaded into container'], ['2026-03-01T08:00:00', '运单创建']]);
    expect(result).toMatchObject({ status: 'in_transit', last_update_local: '2026-03-09T07:00:00' });
  });

  it('reads a freight table’s columns as one history with their places', () => {
    const table = (trackType: number) => answer(entry({ trackType, data: { data: { trail01: { trails: [step('2026-03-01 08:00:00', 'Order placed')] },
      trail1: { trails: [{ statusc: '已入仓', statuse: '', dealData: '2026-03-02 09:30:00', addressDec: '东莞' }] },
      trail5: { trails: [step('2026-03-08 16:30:00', 'Customs clearance completed', 'Jeddah')] },
      trail7: { trails: [step('2026-03-10 08:05:00', 'Delivering', 'Riyadh'), step('2026-03-11 14:20:00', 'Delivered', 'Riyadh')] },
      trail6: null } } }));
    for (const trackType of [2, 3]) {
      const result = parseCititransReply(table(trackType), NUMBER);
      expect(result.events!.map(({ local_time, description, location }) => [local_time, description, location ?? null])).toEqual([
        ['2026-03-11T14:20:00', 'Delivered', 'Riyadh'], ['2026-03-10T08:05:00', 'Delivering', 'Riyadh'],
        ['2026-03-08T16:30:00', 'Customs clearance completed', 'Jeddah'], ['2026-03-02T09:30:00', '已入仓', '东莞'],
        ['2026-03-01T08:00:00', 'Order placed', null]]);
      expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered' });
    }
  });

  it('reads EMPTY as not found, and failures and other numbers as inconclusive', () => {
    expect(() => parseCititransReply(missing, UNKNOWN)).toThrow(expect.objectContaining({ kind: 'not_found' }));
    for (const body of [JSON.stringify({ code: -1, message: 'Provide at least one tracking number', data: null, datas: null }),
      answer(entry(null, NUMBER, 'FAILED')), answer(entry(null, NUMBER, 'ERROR')), answer(entry(null, 'CT1000000002', 'EMPTY')), answer()]) {
      expect(() => parseCititransReply(body, NUMBER), body).toThrow(expect.objectContaining({ kind: 'indeterminate' }));
    }
    expect(parseCititransReply(answer(entry(null, 'CT1000000002', 'EMPTY'), consignment(row('2026-03-02 01:30:00', 'Delivered'))), NUMBER))
      .toMatchObject({ status: 'delivered' });
  });

  it('reads a consignment without rows as without history, and other replies as schema errors', () => {
    for (const track of [{ trackType: 1, data: [] }, { trackType: 1, data: null }, { trackType: 3, data: { data: {} } }, { trackType: 2, data: null }]) {
      expect(() => parseCititransReply(answer(entry(track)), NUMBER)).toThrow(expect.objectContaining({ name: 'NoHistoryError', reason: 'listed' }));
    }
    for (const body of ['<html></html>', '{}', JSON.stringify({ code: 200, datas: {} }), answer('x'), answer(entry(null)),
      answer(entry({ trackType: 4, data: [] })), answer(entry({ trackType: 1, data: {} })), answer(consignment('x')),
      answer(consignment(row('soon', 'Delivered'))), answer(consignment(row('2026-02-30 10:00', 'Delivered'))),
      answer(entry({ trackType: 3, data: { data: { trail7: { trails: {} } } } })), answer(entry({ trackType: 3, data: { data: [] } }))]) {
      expect(() => parseCititransReply(body, NUMBER), body).toThrow(expect.objectContaining({ kind: 'schema' }));
    }
  });

  it('takes 5 to 40 letters, digits and hyphens with a digit', () => {
    expect(normalizeCititransNumber(` ${NUMBER.toLowerCase()} `)).toBe(NUMBER);
    for (const other of ['CT12', 'CITITRANS', `${NUMBER},${NUMBER}`, '1'.repeat(41)]) {
      expect(() => normalizeCititransNumber(other), other).toThrow(expect.objectContaining({ kind: 'invalid_input' }));
    }
  });

  it('takes the firm’s names and claims no shape', () => {
    for (const name of ['Cititrans', 'CITITRANS', '亦邦物流']) expect(carrierIdFromName(name), name).toBe('cititrans');
    expect(detectCarrierMatch(NUMBER).candidates ?? []).not.toContain('cititrans');
  });
});

describe('Cititrans tracker', () => {
  const tracker = (reply: () => Response, number = NUMBER) => {
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect([String(url), init?.method, init?.body, headers.get('referer'), headers.get('content-type'), headers.get('companyid')])
        .toEqual([CITITRANS_LOOKUP, 'POST', cititransRequest(number), CITITRANS_PAGE, 'application/json', '100']);
      return reply();
    });
    return { fetcher, tracker: new CititransTracker({ fetcher, recorder: NOOP_RECORDER }) };
  };

  it('posts the number as the tracking page does and reads its answers', async () => {
    expect([CITITRANS_LOOKUP, cititransRequest(NUMBER)])
      .toEqual(['https://www.cititrans.com/proxy-api/track/batchQueryCommonTracks', `["${NUMBER}"]`]);
    await expect(tracker(json(found)).tracker.fetch(NUMBER)).resolves.toMatchObject({ status: 'out_for_delivery' });
    await expect(tracker(json(missing), UNKNOWN).tracker.fetch(UNKNOWN)).rejects.toMatchObject({ kind: 'not_found' });
    const { fetcher } = tracker(json(missing), UNKNOWN);
    await expect(adapter(environment(fetcher)).recognize!(UNKNOWN)).resolves.toEqual({ known: false });
  });

  it('reads blocked, limited and moved answers', async () => {
    await expect(tracker(json('<html><title>Just a moment...</title></html>', 403)).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    await expect(tracker(json('{}', 429)).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'rate_limited' });
    await expect(tracker(json('<html><title>405 Not Allowed</title></html>', 405)).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'transport' });
  });
});
