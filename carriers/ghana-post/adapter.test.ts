import { describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/delivered.json' with { type: 'json' };
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { GhanaPostTracker, ghanaPostUrl, GHANA_POST_PAGE, adapter } from './adapter.js';
import { normalizeGhanaPostNumber, parseGhanaPost } from './parser.js';
import { ghanaPostStage, statusMap } from './status.js';
import statuses from './statuses.json' with { type: 'json' };

const NUMBER = fixture.number;
const capture = (data: unknown = fixture, extra: Record<string, unknown> = {}) => ({ url: GHANA_POST_PAGE, status: 200, trackingNumberSubmitted: NUMBER, headers: {}, body: JSON.stringify(data), ...extra });
function harness(rows = [capture()], statusCode = 200) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ url: ghanaPostUrl(NUMBER), html: '', statusCode, tier: 3, cookies: [], capturedResponses: rows }), { headers: { 'content-type': 'application/json' } }));
  const environment = { fetcher, recorder: NOOP_RECORDER, env: {}, browserExecutablePath: null, trawl: new TrawlClient('https://trawl.invalid') };
  return { fetcher, environment, tracker: new GhanaPostTracker(environment) };
}

describe('Ghana Post public guest tracking', () => {
  it('reads the local scan on Ghana\'s clock and the foreign scans on their own wall clocks, newest first', () => {
    const result = parseGhanaPost(fixture, NUMBER);
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', current_stage_source: 'carrier_map', signed_by: 'ALEX G',
      last_status_text: 'OK: DELIVERY. Collectd By: ALEX G', last_update: null, last_update_local: '2023-01-09T13:32:00', expected_delivery: null });
    expect(result.events?.map((event) => [event.time ?? event.local_time, event.provider_code, event.stage, event.location])).toEqual([
      ['2023-01-09T13:32:00', 'OK', 'delivered', undefined],
      ['2023-01-09T13:29:00', 'WC', 'out_for_delivery', undefined],
      ['2023-01-09T07:00:00', 'TR', 'in_transit', undefined],
      ['2023-01-09T03:30:00', 'DF', 'in_transit', 'CINCINNATI'],
      ['2023-01-08T23:43:00', 'CR', 'in_transit', 'CINCINNATI'],
      ['2023-01-05T14:20:00+00:00', undefined, 'accepted', 'GENERAL POST OFFICE'],
    ]);
  });

  it('dates the result by a local scan when it is the newest', () => {
    const result = parseGhanaPost({ ...fixture, foreign: [] }, NUMBER);
    expect(result).toMatchObject({ current_stage: 'accepted', last_update: '2023-01-05T14:20:00+00:00' });
    expect(result.last_update_local).toBeUndefined();
    expect(result.signed_by).toBeUndefined();
  });

  it.each(statuses.entries)('maps the real wording $wording', (entry) => {
    expect(ghanaPostStage(entry.code ?? null, entry.wording)).toBe(entry.stage);
    expect(statusMap.stage(entry.code ?? null, entry.wording)).toBe(entry.stage);
  });

  it('leaves an unread code or wording unstaged', () => {
    const result = parseGhanaPost({ ...fixture, local: [], foreign: [{ clock: 'Mon, 9 Jan 2023 13:32:00', location: '', statement: 'ZZ: SOMETHING ELSE.' }] }, NUMBER);
    expect(result).toMatchObject({ status: 'unknown', last_status_text: 'ZZ: SOMETHING ELSE.' });
    expect(result.current_stage).toBeUndefined();
  });

  it('rejects another item, an empty history and malformed clocks', () => {
    expect(() => parseGhanaPost({ ...fixture, number: 'EE123456785GH' }, NUMBER)).toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parseGhanaPost({ ...fixture, local: [], foreign: [] }, NUMBER)).toThrow(expect.objectContaining({ kind: 'indeterminate', name: 'NoHistoryError' }));
    for (const clock of ['Thu, 31 Feb 2023: 02:20:00 PM', 'Thu, 5 Jan 2023: 00:20:00 PM', 'Thu, 5 Jan 2023: 13:20:00 AM', 'Thu, 5 Foo 2023: 02:20:00 PM', '2023-01-05 14:20']) {
      expect(() => parseGhanaPost({ ...fixture, local: [{ ...fixture.local[0], clock }] }, NUMBER), clock).toThrow(expect.objectContaining({ kind: 'schema' }));
    }
  });

  it('keeps explicit absence, verification, mismatch and incomplete pages distinct', () => {
    for (const [kind, expected] of [['not_found', 'not_found'], ['challenge', 'challenge'], ['identity_mismatch', 'indeterminate'], ['unconfirmed', 'indeterminate'], ['schema', 'schema']]) {
      expect(() => parseGhanaPost({ kind }, NUMBER)).toThrow(expect.objectContaining({ kind: expected }));
    }
    // The bound request answers for the number when the page names none.
    expect(parseGhanaPost({ ...fixture, number: null }, NUMBER)).toMatchObject({ current_stage: 'delivered' });
    expect(normalizeGhanaPostNumber(` ${NUMBER.toLowerCase().replace('gh', ' gh')} `)).toBe(NUMBER);
    expect(() => normalizeGhanaPostNumber('https://bad.invalid')).toThrow();
  });

  it('uses the supplied browser transport, cancellation, budget and exact request binding', async () => {
    const h = harness();
    await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(h.fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(h.fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ url: ghanaPostUrl(NUMBER), skipHttp: true, maxTier: 3, captureResponses: [GHANA_POST_PAGE] });
    expect(h.fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(adapter(h.environment).recognize).toBeUndefined();
    expect(adapter(h.environment).recognizeWithBrowser).toBeUndefined();
    await expect(harness([capture(fixture, { trackingNumberSubmitted: undefined })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'schema' });
    await expect(harness([capture(), capture()]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'schema' });
    const c = new AbortController(); c.abort();
    await expect(h.tracker.fetch(NUMBER, { signal: c.signal })).rejects.toThrow();
    await expect(h.tracker.fetch(NUMBER, { budgetMs: 1000 })).rejects.toMatchObject({ kind: 'budget' });
  });

  it('keeps refusals, absence and an unfinished verification apart', async () => {
    await expect(harness([capture(null, { status: 429, headers: { 'retry-after': '120' } })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'rate_limited', retryAfterMs: 120000 });
    await expect(harness([capture(null, { status: 403 })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    await expect(harness([capture(null, { status: 500 })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ name: 'UpstreamHttpError', status: 500 });
    await expect(harness([capture(null, { error: 'body-read', body: null })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'transport' });
    await expect(harness([capture({ kind: 'not_found' })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'not_found' });
    await expect(harness([]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    await expect(harness([], 403).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    const missing = harness(); missing.environment.trawl = undefined as never;
    await expect(missing.tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge', message: expect.stringContaining('browser tracking service') });
  });
});
