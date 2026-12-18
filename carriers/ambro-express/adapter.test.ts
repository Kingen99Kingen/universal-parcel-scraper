import { describe, expect, it, vi } from 'vitest';
import { recognitionAskedCarriers, recognitionCandidates } from '../../core/catalog/recognition.js';
import { detectCarrierMatch } from '../../core/detection/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { outsideCountryLast } from '../../core/testing/recognition.js';
import { adapter } from './adapter.js';
import sample from './fixtures/sample.json' with { type: 'json' };
import unknown from './fixtures/unknown.json' with { type: 'json' };
import { parseTracking } from './parser.js';

describe('Ambro Express tracking', () => {
  it('submits one shipment and reads its Polish scans newest first', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(sample));
    const result = await adapter({ trawl: null, browserExecutablePath: null, env: {}, recorder: NOOP_RECORDER, fetcher }).track({ number: '2060002762700' }, {});
    expect(String(fetcher.mock.calls[0]?.[1]?.body)).toBe('_token=send&shippingNumber=2060002762700');
    expect(result.current_stage).toBe('delivered');
    expect(result.events).toHaveLength(9);
    expect(result.events?.[0]).toMatchObject({ local_time: '2026-09-03T11:39:30', stage: 'delivered' });
    expect(result.events?.at(-1)?.stage).toBe('registered');
  });

  it('distinguishes an unknown number, a browser check, and a missing result table', () => {
    expect(() => parseTracking(JSON.stringify(unknown))).toThrow(expect.objectContaining({ kind: 'not_found' }));
    expect(() => parseTracking('<title>Just a moment</title>')).toThrow(expect.objectContaining({ kind: 'challenge' }));
    expect(() => parseTracking(JSON.stringify({ ...sample, content: { ...sample.content, content: '' } }))).toThrow(expect.objectContaining({ kind: 'schema' }));
  });

  it('recognizes a shipment it finds and not one the form does not, without asking about another shape', async () => {
    const tracker = (reply: unknown) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(reply));
      return { fetcher, adapter: adapter({ trawl: null, browserExecutablePath: null, env: {}, recorder: NOOP_RECORDER, fetcher }) };
    };
    await expect(tracker(sample).adapter.recognize!('2060002762700')).resolves.toMatchObject({ known: true, finished: true });
    await expect(tracker(unknown).adapter.recognize!('2100000000001')).resolves.toEqual({ known: false });
    const other = tracker(sample);
    await expect(other.adapter.recognize!('21000000001')).resolves.toEqual({ known: false });
    expect(other.fetcher).not.toHaveBeenCalled();
  });

  it('is suggested for thirteen digits from 20 or 21, and asked about them from the countries it serves, from elsewhere or no country only last', () => {
    const number = '2100000000001';
    expect(detectCarrierMatch(number).candidates).toContain('ambro-express');
    for (const miss of ['2200000000001', '1100000000001', '210000000001', '21000000000012']) {
      expect(detectCarrierMatch(miss).candidates ?? [], miss).not.toContain('ambro-express');
    }
    expect(recognitionAskedCarriers(number, { countryHint: 'PL' })).toContain('ambro-express');
    expect(recognitionCandidates(number, { countryHint: 'PL' }).find(({ carrier }) => carrier === 'ambro-express'))
      .toEqual(expect.objectContaining({ countryMatch: 'home' }));
    expect(recognitionCandidates(number, { countryHint: 'DE' }).find(({ carrier }) => carrier === 'ambro-express'))
      .toEqual(expect.objectContaining({ countryMatch: 'served' }));
    for (const options of [{}, { countryHint: 'FR' }, { countryHint: 'IT' }]) {
      expect(outsideCountryLast(number, 'ambro-express', options)).toBe(true);
    }
  });
});
