import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { normalizeStatusWording } from '../../core/status/statusMap.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter, FLYKING_TRACKER, FlykingTracker } from './adapter.js';
import { normalizeFlykingNumber, parseFlykingResult } from './parser.js';
import { statusMap } from './status.js';
import statuses from './statuses.json' with { type: 'json' };

// The tracker page's own examples, whose answers are `delivered.html` and `in-transit.html`.
const DELIVERED = '302697194';
const MOVING = '262042276';
// A public sample from a 2023 complaint: `listed.html` is the tracker's answer for it.
const LISTED = '221602856';
// Invented: `not-found.html` is the tracker's answer for it.
const UNKNOWN = '999999990';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');
const reply = (body: string | null, init: ResponseInit = {}) => new Response(body, { ...init, headers: { 'Content-Type': 'text/html; charset=utf-8', ...init.headers } });
const carrier = (fetcher: typeof fetch, userAgent?: string) => adapter({ fetcher, recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null, userAgent });
const failure = (run: () => unknown) => { try { run(); } catch (error) { return error; } return undefined; };
/** The moving note's answer with these scans under one day, each `[step, place, time]`. */
const withScans = (day: string, ...rows: [string, string, string][]) => fixture('in-transit').replace(/<div class="events">[\s\S]*?<\/ol>/,
  `<div class="events"><h3 class="day">${day}</h3><ol class="timeline">${rows.map(([what, place, time]) =>
    `<li><div class="what">${what}</div><div class="scan"><span class="at">Scanned at</span> <b>${place}</b> · ${time}</div></li>`).join('')}</ol>`);

describe('Flyking numbers', () => {
  it("takes a C'Note's digits", () => {
    expect(normalizeFlykingNumber(` ${DELIVERED} `)).toBe(DELIVERED);
    expect(normalizeFlykingNumber('93900050')).toBe('93900050');
    for (const other of ['', '123456', '1234567890123', '30269719A', 'X'.repeat(70)]) {
      expect(() => normalizeFlykingNumber(other), other).toThrow(expect.objectContaining({ kind: 'invalid_input' }));
    }
  });
});

describe('Flyking tracking adapter', () => {
  it('asks the tracker for the number alone, as its page does, with the supplied transport, signal and User-Agent', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => reply(fixture('delivered')));
    await expect(carrier(fetcher, 'SyntheticHost/1.0').track({ number: ` ${DELIVERED} ` })).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe(`${FLYKING_TRACKER}?cn=${DELIVERED}`);
    expect(init).toMatchObject({ method: 'GET', redirect: 'manual', signal: expect.any(AbortSignal),
      headers: expect.objectContaining({ 'User-Agent': 'SyntheticHost/1.0', 'HX-Request': 'true' }) });
    expect(carrier(fetcher)).toMatchObject({ id: 'flyking', recordsSteps: true, steps: ['direct'] });
  });

  it('refuses a number Flyking does not issue without asking', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(carrier(fetcher).track({ number: '30269' })).rejects.toMatchObject({ kind: 'invalid_input' });
    await expect(new FlykingTracker({ fetcher }).fetch(DELIVERED, { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('recognizes a note the tracker knows, with or without scans', async () => {
    await expect(carrier(vi.fn<typeof fetch>().mockResolvedValue(reply(fixture('delivered')))).recognize!(DELIVERED))
      .resolves.toMatchObject({ known: true });
    await expect(carrier(vi.fn<typeof fetch>().mockResolvedValue(reply(fixture('not-found')))).recognize!(UNKNOWN))
      .resolves.toEqual({ known: false });
  });

  it('keeps the network refusal, rate limits, verification pages, error pages and moved routes apart from a missing note', async () => {
    const answer = async (response: () => Response) => carrier(vi.fn<typeof fetch>().mockImplementation(async () => response()))
      .track({ number: UNKNOWN }, { budgetMs: 2000 }).catch((error: unknown) => error);
    expect(await answer(() => reply(fixture('not-found')))).toMatchObject({ kind: 'not_found' });
    expect(await answer(() => reply('Not available from your country.', { status: 403 }))).toMatchObject({ kind: 'transport', message: expect.stringMatching(/Indian networks/) });
    expect(await answer(() => reply('', { status: 429, headers: { 'Retry-After': '30' } }))).toMatchObject({ kind: 'rate_limited' });
    expect(await answer(() => reply('<title>Access Denied</title>', { status: 403 }))).toMatchObject({ kind: 'transport' });
    expect(await answer(() => reply('<title>Just a moment...</title><script>window._cf_chl_opt={}</script>'))).toMatchObject({ kind: 'challenge' });
    expect(await answer(() => reply('<title>Error</title>', { status: 500 }))).toMatchObject({ kind: 'indeterminate' });
    for (const status of [404, 410]) expect(await answer(() => reply('<h1>Not Found</h1>', { status }))).toMatchObject({ kind: 'transport' });
    expect(await answer(() => reply(null, { status: 301, headers: { Location: '/track/' } }))).toMatchObject({ kind: 'transport' });
    expect(await answer(() => reply(''))).toMatchObject({ kind: 'schema' });
  });

  it('ends with the budget when the host does not answer', async () => {
    const hanging = vi.fn<typeof fetch>().mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true });
    }));
    const started = performance.now();
    const ended = await carrier(hanging).track({ number: DELIVERED }, { budgetMs: 50 }).catch((error: unknown) => error);
    expect(ended).toMatchObject({ kind: expect.stringMatching(/^(?:budget|transport)$/) });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('Flyking answers', () => {
  it("reads a delivered note's scans on India's wall clock, its receiver kept out of the wording", () => {
    const result = parseFlykingResult(fixture('delivered'), DELIVERED);
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', current_stage_source: 'carrier_map',
      last_status_text: 'Delivered', last_update: null, last_update_local: '2026-10-10T20:47:00', expected_delivery: null });
    // The tracker writes SIGN when the receipt names nobody.
    expect(result.signed_by).toBeUndefined();
    expect(result.events!.map((event) => [event.local_time, event.description, event.location, event.stage])).toEqual([
      ['2026-10-10T20:47:00', 'Delivered', 'RAIPUR', 'delivered'],
      ['2026-10-10T18:47:00', 'Out for delivery · area PARCEL DELIVERY', 'RAIPUR', 'out_for_delivery'],
    ]);
    expect(result.events!.every((event) => event.time === undefined && event.stage_source === 'carrier_map')).toBe(true);
  });

  it('reads a moving note from its booking', () => {
    const result = parseFlykingResult(fixture('in-transit'), MOVING);
    expect(result).toMatchObject({ status: 'in_transit', current_stage: 'in_transit', last_status_text: 'Forwarded to BLR -KT-VRL', last_update_local: '2026-10-10T23:07:00' });
    expect(result.events!.map((event) => [event.local_time, event.description, event.location, event.stage])).toEqual([
      ['2026-10-10T23:07:00', 'Forwarded to BLR -KT-VRL', 'MUMBAI-HUB', 'in_transit'],
      ['2026-10-10T13:56:00', 'Booked · for YELLAPUR', 'MUMBAI-HUB', 'accepted'],
    ]);
  });

  it('names a receiver the tracker names', () => {
    const page = fixture('delivered').replace(/received by <b>SIGN<\/b>/g, 'received by <b>Example Receiver</b>');
    expect(parseFlykingResult(page, DELIVERED)).toMatchObject({ signed_by: 'Example Receiver', last_status_text: 'Delivered' });
    expect(JSON.stringify(parseFlykingResult(page, DELIVERED).events)).not.toContain('Example Receiver');
  });

  it('reads days in order and scans across them newest first', () => {
    const page = fixture('in-transit').replace(/<div class="events">[\s\S]*?<\/ol>\s*<\/div>/, `<div class="events">
      <h3 class="day">2 Nov 2026</h3><ol class="timeline"><li><div class="what">Forwarded to <b>B</b></div><div class="scan"><span class="at">Scanned at</span> <b>A</b> · 01:05</div></li></ol>
      <h3 class="day">1 Nov 2026</h3><ol class="timeline"><li><div class="what">Booked · for <b>B</b></div><div class="scan"><span class="at">Scanned at</span> <b>A</b> · 22:40</div></li></ol></div>`);
    expect(parseFlykingResult(page, MOVING).events!.map((event) => event.local_time)).toEqual(['2026-11-02T01:05:00', '2026-11-01T22:40:00']);
  });

  it('binds the answer to the whole number asked', () => {
    expect(failure(() => parseFlykingResult(fixture('delivered'), MOVING))).toMatchObject({ kind: 'indeterminate' });
    expect(failure(() => parseFlykingResult(fixture('delivered').replace(`C'Note ${DELIVERED}</div>`, `C'Note ${DELIVERED}0</div>`), DELIVERED))).toMatchObject({ kind: 'indeterminate' });
    expect(failure(() => parseFlykingResult(fixture('delivered').replace(`C'Note ${DELIVERED}</div>`, '</div>'), DELIVERED))).toMatchObject({ kind: 'schema' });
    expect(failure(() => parseFlykingResult(fixture('delivered') + fixture('in-transit'), DELIVERED))).toMatchObject({ kind: 'schema' });
  });

  it("reads the tracker's own answers without scans: unknown, known without a scan yet, not a C'Note", () => {
    expect(failure(() => parseFlykingResult(fixture('not-found'), UNKNOWN))).toMatchObject({ kind: 'not_found' });
    expect(failure(() => parseFlykingResult(fixture('listed'), LISTED))).toMatchObject({ kind: 'indeterminate', reason: 'listed' });
    expect(failure(() => parseFlykingResult(fixture('not-found').replace('state-notfound', 'state-invalid'), UNKNOWN))).toMatchObject({ kind: 'invalid_input' });
    expect(failure(() => parseFlykingResult(fixture('not-found').replace('We could not find this number', 'Something went wrong'), UNKNOWN))).toMatchObject({ kind: 'schema' });
  });

  it('refuses a changed scan rather than dropping it', () => {
    for (const page of [withScans('31 Feb 2026', ['Forwarded to <b>B</b>', 'A', '10:00']), withScans('1 Mar 2026', ['Forwarded to <b>B</b>', 'A', '24:10']),
      withScans('1 Mar 2026', ['', 'A', '10:00']), withScans('1 March 2026', ['Forwarded to <b>B</b>', 'A', '10:00'])]) {
      expect(failure(() => parseFlykingResult(page, MOVING))).toMatchObject({ kind: 'schema' });
    }
    expect(failure(() => parseFlykingResult(fixture('in-transit').replace(/<h3 class="day">[^<]*<\/h3>/, ''), MOVING))).toMatchObject({ kind: 'schema' });
  });

  it("takes Flyking's own state when the newest scan has no stage", () => {
    const page = withScans('1 Mar 2026', ['Synthetic unmapped step at <b>B</b>', 'A', '11:00'], ['Booked · for <b>B</b>', 'A', '10:00']);
    expect(parseFlykingResult(page, MOVING)).toMatchObject({ status: 'in_transit', current_stage: 'in_transit', last_status_text: 'Synthetic unmapped step at B' });
  });

  it('answers each step statuses.json records by its stage', () => {
    for (const entry of statuses.entries) {
      expect(statusMap.stage(entry.code ?? null, normalizeStatusWording(entry.wording)), entry.wording).toBe(entry.stage);
    }
  });
});
