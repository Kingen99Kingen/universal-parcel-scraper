import { describe, expect, it, vi } from 'vitest';
// The browser helper's reading of the public sample's reply (numbers.json), its rows grouped by status.
import fixture from './fixtures/delivered.json' with { type: 'json' };
import { statusMapAnswer } from '../../core/catalog/statusMaps.js';
import { keepAdapterHolds, resetAdapterHolds, serviceTag, type AdapterHold } from '../../core/runner/holds.js';
import { NOOP_RECORDER, type StepRecord } from '../../core/telemetry/index.js';
import type { RecaptchaFormVisit } from '../../core/transport/devtoolsRecaptcha.js';
import { TrawlClient } from '../../core/transport/trawl.js';
import { ChallengeError, TransportError } from '../../core/errors/index.js';
import { adapter, AudioAllowance, PASAREX_AUDIO_PER_HOUR, PASAREX_AUDIO_REST_MS, PASAREX_OWN_REST_MS, PASAREX_RESULT, pasarexChrome, pasarexFormRequest,
  parsePasarexVisit, PasarexTracker, pasarexUrl, type PasarexChrome } from './adapter.js';
import { normalizePasarexNumber, parsePasarex, readPasarexPage } from './parser.js';
import { pasarexStage } from './status.js';
import statuses from './statuses.json' with { type: 'json' };

const NUMBER = fixture.number;
const capture = (data: unknown = fixture, extra: Record<string, unknown> = {}) => ({ url: PASAREX_RESULT, status: 200, trackingNumberSubmitted: NUMBER,
  headers: {}, body: JSON.stringify(data), ...extra });
const page = (rows: unknown[], statusCode = 200) => new Response(JSON.stringify({ url: pasarexUrl(NUMBER), html: '', statusCode, tier: 3, cookies: [],
  capturedResponses: rows }), { headers: { 'content-type': 'application/json' } });
const PROXY = 'http://proxy.invalid:8080';
type Row = { description: string; city: string; date: string; hour: string };
const group = (status: string, rows: Row[]) => `<div><div class="d-flex align-items-center"><img alt=""><p class="m-0 ml-4">${status}</p></div>`
  + '<div class="table-timeline"><table><caption style="display: none">Estados de tracking</caption><thead><tr><th><p>Description</p></th><th><p>City</p></th>'
  + `<th><p>Date</p></th><th><p>Hour</p></th></tr></thead><tbody>${rows.map(row => `<tr><td><p>${row.description}</p></td><td><p>${row.city}</p></td>`
  + `<td><p>${row.date}</p></td><td><p>${row.hour}</p></td></tr>`).join('')}</tbody></table></div></div>`;
/** The result page in the tracker's shape, the form and its token still in it. */
const resultPage = (number = NUMBER, groups = fixture.groups) => `<html><body><form action="${PASAREX_RESULT}"><input name="awb" value="PRIVATE">`
  + '<textarea name="g-recaptcha-response">PRIVATE</textarea><button type="submit">Buscar</button></form>'
  + `<div class="card-fond-blue"><p><img alt="">AWB Number ${number}</p></div><div class="timeline">${groups.map(g => group(g.status, g.rows)).join('')}</div></body></html>`;
const visited = (capture: Partial<NonNullable<RecaptchaFormVisit['capture']>> | null = {}, documentStatus: number | null = 200): RecaptchaFormVisit => ({
  documentStatus, passed: capture ? 'audio' : null, capture: capture && { status: 200, headers: {}, body: resultPage(), truncated: false, ...capture } });
/** A Chrome that answers each lookup with `visit`, its address allowed audio or not. */
const chrome = (visit: () => Promise<RecaptchaFormVisit> = async () => visited(), allow = true) =>
  ({ allowance: { allow: () => allow, resting: () => !allow }, submit: vi.fn<PasarexChrome['submit']>(visit) });
let services = 0;
/** A browser service of its own, so a rest one test starts never reaches another's lookups. */
const service = () => new TrawlClient(`https://trawl-${services += 1}.invalid`);
/** A tracker whose service answers the own address and the proxy apart; `asked` lists the reads in order. */
function routes(own: () => Response, proxied: () => Response = () => page([capture()]), env: Record<string, string> = { PASAREX_BROWSER_PROXY_URL: PROXY },
  trawl = service(), chrome?: PasarexChrome | null) {
  const proxyOf = (init?: RequestInit) => (JSON.parse(String(init?.body)) as { proxy?: string }).proxy;
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => (proxyOf(init) ? proxied() : own()));
  const records: StepRecord[] = [];
  const tracker = new PasarexTracker({ fetcher, recorder: { step: record => records.push(record), lookup: () => undefined }, env,
    browserExecutablePath: null, trawl }, chrome);
  return { tracker, trawl, records, asked: () => fetcher.mock.calls.map(call => proxyOf(call[1]) ?? 'own') };
}
function harness(rows = [capture()], statusCode = 200) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ url: pasarexUrl(NUMBER), html: '', statusCode,
    tier: 3, cookies: [], capturedResponses: rows }), { headers: { 'content-type': 'application/json' } }));
  const environment = { fetcher, recorder: NOOP_RECORDER, env: {}, browserExecutablePath: null, trawl: new TrawlClient('https://trawl.invalid') };
  return { fetcher, environment, tracker: new PasarexTracker(environment) };
}

describe('PasarEX tracking', () => {
  it('puts the status groups\' rows in time order on their wall clocks', () => {
    const result = parsePasarex(fixture, NUMBER);
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', current_stage_source: 'carrier_map', last_update: null,
      last_update_local: '2026-08-13T15:31:03', last_status_text: 'Shipment delivered in perfect condition' });
    expect(result.events).toHaveLength(14);
    expect(result.events!.map(event => event.local_time)).toEqual([...result.events!.map(event => event.local_time)].sort().reverse());
    expect(result.events!.at(-1)).toMatchObject({ local_time: '2026-08-07T13:51:01', stage: 'registered', description: 'Information (Manifest) of the shipment received.' });
    expect(result.events!.at(-1)).not.toHaveProperty('location');
    expect(result.events![1]).toMatchObject({ stage: 'out_for_delivery' });
    expect(result.events!.every(event => !event.time && event.stage_source === 'carrier_map')).toBe(true);
  });

  it.each(statuses.entries)('maps the wording $wording', entry => expect(pasarexStage(entry.wording)?.stage).toBe(entry.stage ?? undefined));

  it('leaves an arrangement with the recipient during the round without a stage, on purpose', () => {
    expect(statusMapAnswer({ carrier: 'pasarex', providerCode: null, description: 'A delivery agreement has been made with the consignee' }))
      .toMatchObject({ kind: 'intentional_gap' });
    expect(statusMapAnswer({ carrier: 'pasarex', providerCode: null, description: 'No one at home at the time of delivery' }))
      .toEqual({ kind: 'mapped', stage: 'failed_attempt' });
  });

  it('rejects another number, an empty history and a bad clock', () => {
    expect(() => parsePasarex({ ...fixture, number: 'PSRTEST000001' }, NUMBER)).toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parsePasarex({ ...fixture, groups: [] }, NUMBER)).toThrow(expect.objectContaining({ name: 'NoHistoryError' }));
    const row = fixture.groups[0]!.rows[0]!;
    for (const date of ['31/02/2026', '2026-08-13']) {
      expect(() => parsePasarex({ ...fixture, groups: [{ status: 'DELIVERED', rows: [{ ...row, date }] }] }, NUMBER)).toThrow(expect.objectContaining({ kind: 'schema' }));
    }
    expect(() => parsePasarex({ ...fixture, groups: [null] }, NUMBER)).toThrow(expect.objectContaining({ kind: 'schema' }));
  });

  it('keeps the notice, verification, another shipment and an unread page apart', () => {
    for (const [kind, expected] of [['not_found', 'not_found'], ['challenge', 'challenge'], ['identity_mismatch', 'indeterminate'], ['unconfirmed', 'indeterminate'], ['schema', 'schema']]) {
      expect(() => parsePasarex({ kind }, NUMBER)).toThrow(expect.objectContaining({ kind: expected }));
    }
    expect(normalizePasarexNumber(` ${NUMBER.toLowerCase()} `)).toBe(NUMBER);
    expect(() => normalizePasarexNumber('https://bad.invalid')).toThrow();
  });

  it('asks the browser service for the tracking page, bound to the whole number, within the budget', async () => {
    const h = harness();
    await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(h.fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(h.fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ url: `https://tracking.pasarex.com/?awb=${NUMBER}`, skipHttp: true, maxTier: 3,
      captureResponses: [PASAREX_RESULT] });
    expect(adapter(h.environment).recognize).toBeUndefined();
    await expect(harness([capture(fixture, { trackingNumberSubmitted: undefined })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'schema' });
    const c = new AbortController(); c.abort();
    await expect(h.tracker.fetch(NUMBER, { signal: c.signal })).rejects.toThrow();
    await expect(h.tracker.fetch(NUMBER, { budgetMs: 1000 })).rejects.toMatchObject({ kind: 'budget' });
    await expect(new PasarexTracker({ ...h.environment, trawl: null }).fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
  });

  it('reads again through the configured proxy only after the checkbox was not passed', async () => {
    const proxied = (first: unknown[], env: Record<string, string> = { PASAREX_BROWSER_PROXY_URL: PROXY }) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(page(first)).mockResolvedValue(page([capture()]));
      return { fetcher, tracker: new PasarexTracker({ fetcher, recorder: NOOP_RECORDER, env, browserExecutablePath: null, trawl: service() }) };
    };
    const retried = proxied([]);
    await expect(retried.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    const bodies = retried.fetcher.mock.calls.map((call) => JSON.parse(String(call[1]?.body)) as { proxy?: string });
    expect(bodies.map((body) => body.proxy)).toEqual([undefined, PROXY]);
    // A history, a rate limit or no proxy at all asks once.
    for (const [first, env] of [[[capture()], undefined], [[capture(null, { status: 429 })], undefined], [[], {}]] as const) {
      const once = proxied([...first], env);
      await once.tracker.fetch(NUMBER).catch(() => undefined);
      expect(once.fetcher).toHaveBeenCalledOnce();
    }
  });

  it('goes straight through the proxy for a while once the service\'s own address did not get past the checkbox', async () => {
    const h = routes(() => page([]));
    await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(h.asked()).toEqual(['own', PROXY]);
    await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(h.asked()).toEqual(['own', PROXY, PROXY]);
    expect(h.records.at(-1)).toMatchObject({ step: 'retry', outcome: 'ok', fallbackFrom: null });
    // Another browser service, and a tracker without a proxy on this one, still ask the own address.
    const other = routes(() => page([capture()]));
    await other.tracker.fetch(NUMBER);
    expect(other.asked()).toEqual(['own']);
    const alone = routes(() => page([capture()]), undefined, {}, h.trawl);
    await alone.tracker.fetch(NUMBER);
    expect(alone.asked()).toEqual(['own']);
    // The rest over, the own address is asked first again.
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + PASAREX_OWN_REST_MS + 1);
    try {
      await h.tracker.fetch(NUMBER);
      expect(h.asked().slice(3)).toEqual(['own', PROXY]);
    } finally { later.mockRestore(); }
  });

  it('asks the own address first again once a proxied read in the rest does not get past the checkbox or does not load', async () => {
    for (const failing of [() => page([]), () => page([], 0)]) {
      let proxied = () => page([capture({ kind: 'not_found' })]);
      const h = routes(() => page([]), () => proxied());
      await expect(h.tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'not_found' });
      // A parcel the tracker does not hold keeps the rest.
      await expect(h.tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'not_found' });
      expect(h.asked()).toEqual(['own', PROXY, PROXY]);
      // A failed proxied read does not fall back to the own address in the same lookup, and ends the rest.
      proxied = failing;
      await expect(h.tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: expect.stringMatching(/^(challenge|transport)$/) });
      expect(h.asked()).toEqual(['own', PROXY, PROXY, PROXY]);
      proxied = () => page([capture()]);
      await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
      expect(h.asked().slice(4)).toEqual(['own', PROXY]);
    }
  });

  it('saves the rest to the host\'s holds, which a restarted host takes up for that service alone', async () => {
    const saved: AdapterHold[] = [];
    await keepAdapterHolds({ load: async () => [], save: async hold => { saved.push(hold); } });
    try {
      const h = routes(() => page([]));
      await h.tracker.fetch(NUMBER);
      const key = `pasarex-own-rest/${serviceTag(h.trawl.endpoint.href)}`;
      expect(saved).toEqual([{ key, until: expect.any(Number) }]);
      expect(saved[0]!.until - Date.now()).toBeGreaterThan(PASAREX_OWN_REST_MS - 60_000);
      expect(JSON.stringify(saved)).not.toContain('invalid');
    } finally { resetAdapterHolds(); }
    // The next process rests a service it never asked, for the rule's length at most whatever the hold says.
    const restarted = service();
    const key = `pasarex-own-rest/${serviceTag(restarted.endpoint.href)}`;
    await expect(keepAdapterHolds({ load: async () => [{ key, until: Date.now() + 7 * 86_400_000 }], save: async () => undefined })).resolves.toBe(1);
    try {
      const h = routes(() => page([capture()]), undefined, undefined, restarted);
      await h.tracker.fetch(NUMBER);
      expect(h.asked()).toEqual([PROXY]);
      const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + PASAREX_OWN_REST_MS + 1);
      try {
        await h.tracker.fetch(NUMBER);
        expect(h.asked()).toEqual([PROXY, 'own']);
      } finally { later.mockRestore(); }
    } finally { resetAdapterHolds(); }
  });

  it('keeps refusals, rate limits and an unfinished checkbox apart from a history', async () => {
    await expect(harness([capture(null, { status: 429, headers: { 'retry-after': '120' } })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'rate_limited', retryAfterMs: 120000 });
    await expect(harness([capture(null, { status: 403 })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    await expect(harness([capture(null, { error: 'unexpected-redirect', body: null })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'transport' });
    await expect(harness([]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'challenge' });
    await expect(harness([], 0).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'transport', message: expect.stringContaining('did not load') });
    await expect(harness([capture(null, { status: 404, body: null })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'schema' });
    await expect(harness([], 404).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'transport', status: 404 });
    await expect(harness([capture({ kind: 'not_found' })]).tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'not_found' });
  });
});

describe('PasarEX in a Chrome of its own', () => {
  it('reads the result page as the browser service\'s helper does, without the form or its token', () => {
    expect(readPasarexPage(resultPage(), NUMBER)).toEqual(fixture);
    expect(JSON.stringify(readPasarexPage(resultPage(), NUMBER))).not.toContain('PRIVATE');
    expect(readPasarexPage(resultPage(), `${NUMBER}1`)).toEqual({ kind: 'identity_mismatch' });
    expect(readPasarexPage(resultPage().replace('<div class="timeline">', `<p>AWB Number ${NUMBER}</p><div class="timeline">`), NUMBER)).toEqual({ kind: 'schema' });
    expect((readPasarexPage(resultPage().replace('<p>Hour</p>', '<p>Time</p>'), NUMBER) as { groups: unknown[] }).groups[0]).toBeNull();
    expect(readPasarexPage('<html><body><h3>¡ERROR!</h3><p>Guía no encontrada</p></body></html>', NUMBER)).toEqual({ kind: 'not_found' });
    expect(readPasarexPage('<html><body><div hidden>Guía no encontrada</div></body></html>', NUMBER)).toEqual({ kind: 'unconfirmed' });
    expect(readPasarexPage('<html><body>Please verify you are not a robot</body></html>', NUMBER)).toEqual({ kind: 'challenge' });
    expect(readPasarexPage(`<p>${'x'.repeat(1_000_001)}</p>`, NUMBER)).toEqual({ kind: 'schema' });
  });

  it('binds the form\'s GET with the whole number once and one token', () => {
    const form = (query: string) => `${PASAREX_RESULT}?${query}`;
    expect(pasarexFormRequest(form(`old_awb=${NUMBER}&awb=${NUMBER}&g-recaptcha-response=token`), 'GET', NUMBER)).toBe(true);
    expect(pasarexFormRequest(form(`awb=${NUMBER}&g-recaptcha-response=token`), 'GET', NUMBER)).toBe(true);
    for (const [query, method] of [[`awb=${NUMBER}&g-recaptcha-response=token`, 'POST'], [`awb=${NUMBER.slice(0, -1)}&g-recaptcha-response=token`, 'GET'],
      [`awb=${NUMBER}&g-recaptcha-response=`, 'GET'], [`awb=${NUMBER}&awb=${NUMBER}&g-recaptcha-response=token`, 'GET'],
      [`awb=${NUMBER}&g-recaptcha-response=token&x=1`, 'GET'], [`old_awb=OTHER1&awb=${NUMBER}&g-recaptcha-response=token`, 'GET']]) {
      expect(pasarexFormRequest(form(query!), method!, NUMBER)).toBe(false);
    }
    expect(pasarexFormRequest(`https://tracking.pasarex.com/other?awb=${NUMBER}&g-recaptcha-response=token`, 'GET', NUMBER)).toBe(false);
  });

  it('reads the form\'s reply as the browser service\'s, and a page that never sent it by its own status', () => {
    expect(parsePasarexVisit(visited(), NUMBER)).toEqual(parsePasarex(fixture, NUMBER));
    expect(() => parsePasarexVisit(visited({ body: '<p>Guía no encontrada</p>' }), NUMBER)).toThrow(expect.objectContaining({ kind: 'not_found' }));
    expect(() => parsePasarexVisit(visited({ status: 429, headers: { 'retry-after': '120' } }), NUMBER)).toThrow(expect.objectContaining({ kind: 'rate_limited', retryAfterMs: 120_000 }));
    expect(() => parsePasarexVisit(visited({ status: 419 }), NUMBER)).toThrow(expect.objectContaining({ kind: 'challenge' }));
    expect(() => parsePasarexVisit(visited({ status: 404 }), NUMBER)).toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parsePasarexVisit(visited({ status: 502 }), NUMBER)).toThrow(expect.objectContaining({ name: 'UpstreamHttpError', status: 502 }));
    expect(() => parsePasarexVisit(visited({ body: null, truncated: true }), NUMBER)).toThrow(expect.objectContaining({ kind: 'transport' }));
    expect(() => parsePasarexVisit(visited(null, 403), NUMBER)).toThrow(expect.objectContaining({ kind: 'challenge' }));
    expect(() => parsePasarexVisit(visited(null, 429), NUMBER)).toThrow(expect.objectContaining({ kind: 'rate_limited' }));
    expect(() => parsePasarexVisit(visited(null, 503), NUMBER)).toThrow(expect.objectContaining({ name: 'UpstreamHttpError', status: 503 }));
    expect(() => parsePasarexVisit(visited(null), NUMBER)).toThrow(expect.objectContaining({ kind: 'transport' }));
  });

  it('asks the Chrome first, for the tracker page with its number, and leaves the browser service unasked when it answers', async () => {
    const fake = chrome();
    const h = routes(() => page([capture()]), undefined, undefined, undefined, fake);
    await expect(h.tracker.fetch(NUMBER)).resolves.toEqual(parsePasarex(fixture, NUMBER));
    expect(h.asked()).toEqual([]);
    expect(h.records.map(record => [record.step, record.outcome])).toEqual([['browser', 'ok']]);
    const [visit] = fake.submit.mock.calls[0]!;
    expect(visit).toMatchObject({ page: pasarexUrl(NUMBER), submit: 'form button[type="submit"]' });
    // The browser service's two reads keep the time they need.
    expect(visit.timeoutMs).toBeGreaterThan(70_000);
    expect(visit.timeoutMs).toBeLessThanOrEqual(75_000);
    expect(visit.request(`${PASAREX_RESULT}?awb=${NUMBER}&g-recaptcha-response=token`, 'GET')).toBe(true);
    expect(visit.request(`${PASAREX_RESULT}?awb=${NUMBER}1&g-recaptcha-response=token`, 'GET')).toBe(false);
    expect(adapter({ fetcher: fetch, recorder: NOOP_RECORDER, env: {}, browserExecutablePath: null, trawl: null }).steps).toEqual(['browser', 'trawl', 'retry']);
  });

  it('falls back to the browser service when the Chrome does not get past the checkbox, and ends on a definite answer', async () => {
    const refused = chrome(async () => { throw new ChallengeError('PasarEX', 'PasarEX\'s reCAPTCHA asked for pictures'); });
    const h = routes(() => page([]), undefined, undefined, undefined, refused);
    await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
    expect(h.asked()).toEqual(['own', PROXY]);
    expect(h.records.map(record => [record.step, record.outcome])).toEqual([['browser', 'challenge'], ['trawl', 'challenge'], ['retry', 'ok']]);

    const missing = routes(() => page([capture()]), undefined, undefined, undefined, chrome(async () => visited({ body: '<p>Guía no encontrada</p>' })));
    await expect(missing.tracker.fetch(NUMBER)).rejects.toMatchObject({ kind: 'not_found' });
    expect(missing.asked()).toEqual([]);
  });

  it('leaves the Chrome out once its address has no audio left, and of a lookup too short for it', async () => {
    const spent = chrome(undefined, false);
    const h = routes(() => page([capture()]), undefined, undefined, undefined, spent);
    await h.tracker.fetch(NUMBER);
    expect(spent.submit).not.toHaveBeenCalled();
    expect(h.asked()).toEqual(['own']);

    const short = chrome();
    const s = routes(() => page([capture()]), undefined, undefined, undefined, short);
    await s.tracker.fetch(NUMBER, { budgetMs: 30_000 });
    expect(short.submit).not.toHaveBeenCalled();
    expect(s.asked()).toEqual(['own']);
  });

  it('goes through the proxy after any failure a read may mend while the own address rests', async () => {
    const trawl = service();
    await keepAdapterHolds({ load: async () => [{ key: `pasarex-own-rest/${serviceTag(trawl.endpoint.href)}`, until: Date.now() + 3_600_000 }], save: async () => undefined });
    try {
      const down = chrome(async () => { throw new TransportError('PasarEX', 'PasarEX browser service is unavailable'); });
      const h = routes(() => page([capture()]), undefined, undefined, trawl, down);
      await expect(h.tracker.fetch(NUMBER)).resolves.toMatchObject({ current_stage: 'delivered' });
      expect(h.asked()).toEqual([PROXY]);
    } finally { resetAdapterHolds(); }
  });

  it('takes the Chrome and the speech address from the environment, and keeps the address\'s key out of a setup error', () => {
    const environment = (env: Record<string, string>) => ({ fetcher: fetch, recorder: NOOP_RECORDER, env, browserExecutablePath: null, trawl: null });
    expect(pasarexChrome(environment({}))).toBeNull();
    expect(pasarexChrome(environment({ PASAREX_DEVTOOLS_WS_ENDPOINT: 'ws://chrome.invalid:3002/path', SPEECH_RECOGNITION_URL: 'https://speech.invalid/recognize?key=k' })))
      .toMatchObject({ allowance: expect.any(AudioAllowance) });
    const setup = () => pasarexChrome(environment({ PASAREX_DEVTOOLS_WS_ENDPOINT: 'ws://chrome.invalid:3002/path', SPEECH_RECOGNITION_URL: 'http://speech.invalid/?key=SECRETKEY' }));
    expect(setup).toThrow(TypeError);
    expect(() => adapter(environment({ PASAREX_DEVTOOLS_WS_ENDPOINT: 'ws://chrome.invalid:3002/path', SPEECH_RECOGNITION_URL: 'speech' }))).toThrow(TypeError);
    try { setup(); } catch (error) { expect(String(error)).not.toContain('SECRETKEY'); }
  });

  it('allows an address a few clips an hour, and rests it once Google refuses it audio, across restarts', async () => {
    const audio = new AudioAllowance(`test-${Math.random()}`);
    for (let clip = 0; clip < PASAREX_AUDIO_PER_HOUR; clip += 1) { expect(audio.allow()).toBe(true); audio.asked(); }
    expect(audio.allow()).toBe(false);
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_001);
    try { expect(audio.allow()).toBe(true); } finally { later.mockRestore(); }

    const saved: AdapterHold[] = [];
    await keepAdapterHolds({ load: async () => [], save: async hold => { saved.push(hold); } });
    const key = `test-${Math.random()}`;
    try {
      new AudioAllowance(key).blocked();
      expect(new AudioAllowance(key).allow()).toBe(false);
      expect(new AudioAllowance(key).resting()).toBe(true);
      expect(saved).toEqual([{ key: `pasarex-audio-rest/${key}`, until: expect.any(Number) }]);
      expect(saved[0]!.until - Date.now()).toBeGreaterThan(PASAREX_AUDIO_REST_MS - 60_000);
    } finally { resetAdapterHolds(); }
    const restarted = `test-${Math.random()}`;
    await keepAdapterHolds({ load: async () => [{ key: `pasarex-audio-rest/${restarted}`, until: Date.now() + 7 * 86_400_000 }], save: async () => undefined });
    try {
      expect(new AudioAllowance(restarted).allow()).toBe(false);
      const after = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + PASAREX_AUDIO_REST_MS + 1);
      try { expect(new AudioAllowance(restarted).allow()).toBe(true); } finally { after.mockRestore(); }
    } finally { resetAdapterHolds(); }
  });
});
