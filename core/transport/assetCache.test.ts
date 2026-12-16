import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetSharedAssets, refreshedCookies, shareAssets, sharedLifetimeMs } from './assetCache.js';

const NOW = Date.parse('2030-01-01T00:00:00Z');
afterEach(() => { forgetSharedAssets(); vi.useRealTimers(); });

describe('sharedLifetimeMs', () => {
  it.each([
    ['max-age', 200, { 'cache-control': 'public, max-age=3600' }, 3_600_000],
    ['max-age less the age it already has', 200, { 'cache-control': 'max-age=3600', age: '600' }, 3_000_000],
    ['Expires against the reply date', 200, { expires: 'Tue, 01 Jan 2030 02:00:00 GMT', date: 'Tue, 01 Jan 2030 01:00:00 GMT' }, 3_600_000],
    ['the encoding alone varying', 200, { 'cache-control': 'max-age=600', vary: 'Accept-Encoding' }, 600_000],
    ['any origin allowed', 200, { 'cache-control': 'max-age=600', 'access-control-allow-origin': '*' }, 600_000],
    ['no lifetime', 200, { etag: '"a"', 'last-modified': 'Tue, 01 Jan 2030 00:00:00 GMT' }, null],
    ['under a minute', 200, { 'cache-control': 'max-age=30' }, null],
    ['no-store', 200, { 'cache-control': 'no-store, max-age=3600' }, null],
    ['no-cache', 200, { 'cache-control': 'max-age=3600, no-cache' }, null],
    ['private', 200, { 'cache-control': 'private, max-age=3600' }, null],
    ['a cookie, which refreshedCookies weighs', 200, { 'cache-control': 'max-age=3600', 'set-cookie': 'session=1' }, 3_600_000],
    ['varying by origin, which the key holds', 200, { 'cache-control': 'max-age=3600', vary: 'Accept-Encoding, Origin' }, 3_600_000],
    ['one origin allowed', 200, { 'cache-control': 'max-age=3600', 'access-control-allow-origin': 'https://shop.example' }, 3_600_000],
    ['varying by cookie', 200, { 'cache-control': 'max-age=3600', vary: 'Origin, Cookie' }, null],
    ['varying by anything', 200, { 'cache-control': 'max-age=3600', vary: '*' }, null],
    ['a redirect', 302, { 'cache-control': 'max-age=3600' }, null],
    ['a partial reply', 206, { 'cache-control': 'max-age=3600' }, null],
  ] as const)('%s', (_name, status, headers, expected) => {
    expect(sharedLifetimeMs(status, headers, NOW)).toBe(expected);
  });
});

describe('refreshedCookies', () => {
  it.each([
    ['a cookie the request sent', 'route=b', 'session=1; route=a', ['route']],
    ['each line of several', 'route=b; Path=/\nlb=2; Secure', 'lb=1; route=a', ['route', 'lb']],
    ['a cookie set twice', 'route=b\nroute=c', 'route=a', ['route']],
    ['a first cookie', 'route=b', 'session=1', null],
    ['a cookie without a request cookie', 'route=b', undefined, null],
    ["Akamai's", '_abck=x', '_abck=w', null],
    ["Akamai's bm_ ones", 'bm_sv=x', 'bm_sv=w', null],
    ["Cloudflare's", '__cf_bm=x', '__cf_bm=w', null],
    ["DataDome's", 'datadome=x', 'datadome=w', null],
    ["Imperva's", 'incap_ses_123_456=x', 'incap_ses_123_456=w', null],
    ["PerimeterX's", '_pxhd=x', '_pxhd=w', null],
  ] as const)('%s', (_name, set, sent, expected) => {
    expect(refreshedCookies({ 'set-cookie': set }, sent)).toEqual(expected);
  });
});

interface FakeRequest { url: string; kind: string; method?: string; headers?: Record<string, string>; frame?: 'top' | 'inner' }

function request({ url, kind, method = 'GET', headers = {}, frame = 'top' }: FakeRequest) {
  return { url: () => url, resourceType: () => kind, method: () => method, headers: () => headers, allHeaders: async () => headers,
    headerValue: async (name: string) => headers[name] ?? null, frame: () => ({ parentFrame: () => frame === 'inner' ? {} : null }) };
}

/** A context whose route handler and response listener the test drives as a browser would. */
async function context(cookies: string[] = []) {
  const events = new EventEmitter();
  let handler!: (route: unknown) => Promise<void>;
  const fake = {
    route: vi.fn(async (_pattern: string, routed: typeof handler) => { handler = routed; }),
    on: (name: string, listener: (...args: unknown[]) => void) => events.on(name, listener),
    cookies: vi.fn(async () => cookies.map(name => ({ name }))),
  };
  await shareAssets(fake as never);
  const load = async (sent: FakeRequest) => {
    const route = { request: () => request(sent), fulfill: vi.fn(async () => {}), fallback: vi.fn(async () => {}) };
    await handler(route);
    return route;
  };
  const answer = async (sent: FakeRequest, status: number, headers: Record<string, string>, body = 'body') => {
    events.emit('response', { request: () => request(sent), status: () => status, allHeaders: async () => headers, body: async () => Buffer.from(body) });
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
  return { fake, load, answer };
}

const SCRIPT = { url: 'https://carrier.example/app.js', kind: 'script' };

describe('shareAssets', () => {
  it("serves a later lookup's context the files an earlier one downloaded, without the wire's encoding", async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    const first = await context();
    expect(first.fake.route).toHaveBeenCalledWith('**/*', expect.any(Function));
    expect((await first.load(SCRIPT)).fallback).toHaveBeenCalledOnce();
    await first.answer(SCRIPT, 200, { 'cache-control': 'max-age=3600', 'content-type': 'text/javascript',
      'content-encoding': 'br', 'content-length': '2' }, 'let a;');

    const second = await context();
    const served = await second.load(SCRIPT);
    expect(served.fallback).not.toHaveBeenCalled();
    expect(served.fulfill).toHaveBeenCalledWith({ status: 200, headers: { 'cache-control': 'max-age=3600', 'content-type': 'text/javascript' },
      body: Buffer.from('let a;') });

    vi.setSystemTime(NOW + 3_600_000);
    expect((await second.load(SCRIPT)).fallback).toHaveBeenCalledOnce();
  });

  it('keeps a file for the origin that asked for it, and the pages of frames inside a page', async () => {
    const font = { url: 'https://cdn.example/font.woff2', kind: 'font', headers: { origin: 'https://carrier.example' } };
    const frame = { url: 'https://captcha.example/frame.html', kind: 'document', frame: 'inner' } as const;
    const lookup = await context();
    await lookup.answer(font, 200, { 'cache-control': 'max-age=3600', vary: 'Origin', 'access-control-allow-origin': 'https://carrier.example' });
    await lookup.answer(frame, 200, { 'cache-control': 'max-age=3600' });

    const later = await context();
    expect((await later.load(font)).fulfill).toHaveBeenCalledOnce();
    expect((await later.load({ ...font, headers: { origin: 'https://other.example' } })).fallback).toHaveBeenCalledOnce();
    expect((await later.load(frame)).fulfill).toHaveBeenCalledOnce();
    expect((await later.load({ ...frame, frame: 'top' })).fallback).toHaveBeenCalledOnce();
  });

  it("keeps a file that refreshes the request's cookies without them, for contexts that hold them", async () => {
    const sent = { ...SCRIPT, headers: { cookie: 'route=a; session=1' } };
    await (await context()).answer(sent, 200, { 'cache-control': 'max-age=3600', 'set-cookie': 'route=b; Path=/' }, 'let a;');

    const fresh = await context();
    expect((await fresh.load(SCRIPT)).fallback).toHaveBeenCalledOnce();
    expect(fresh.fake.cookies).toHaveBeenCalledWith(SCRIPT.url);
    const holding = await context(['route', 'session']);
    expect((await holding.load(SCRIPT)).fulfill).toHaveBeenCalledWith({ status: 200, headers: { 'cache-control': 'max-age=3600' },
      body: Buffer.from('let a;') });
  });

  it("downloads files that set a first cookie or a bot manager's", async () => {
    const lookup = await context();
    const sent = { ...SCRIPT, headers: { cookie: '_abck=w' } };
    await lookup.answer(sent, 200, { 'cache-control': 'max-age=3600', 'set-cookie': 'route=b' });
    await lookup.answer(sent, 200, { 'cache-control': 'max-age=3600', 'set-cookie': '_abck=x' });
    expect((await (await context(['_abck', 'route'])).load(SCRIPT)).fallback).toHaveBeenCalledOnce();
  });

  it('keeps a bundle of several megabytes, not one past eight', async () => {
    const bundle = { url: 'https://carrier.example/bundle.js', kind: 'script' };
    const huge = { url: 'https://carrier.example/huge.js', kind: 'script' };
    const lookup = await context();
    await lookup.answer(bundle, 200, { 'cache-control': 'max-age=3600' }, 'a'.repeat(6 * 1024 * 1024));
    await lookup.answer(huge, 200, { 'cache-control': 'max-age=3600' }, 'a'.repeat(9 * 1024 * 1024));
    const later = await context();
    expect((await later.load(bundle)).fulfill).toHaveBeenCalledOnce();
    expect((await later.load(huge)).fallback).toHaveBeenCalledOnce();
  });

  it('lets a request go on its way, without an error, once its context has closed', async () => {
    const lookup = await context(['route']);
    const sent = { ...SCRIPT, headers: { cookie: 'route=a' } };
    await lookup.answer(sent, 200, { 'cache-control': 'max-age=3600', 'set-cookie': 'route=b' });
    lookup.fake.cookies.mockRejectedValueOnce(new Error('Target page, context or browser has been closed'));
    const route = await lookup.load(SCRIPT);
    expect(route.fulfill).not.toHaveBeenCalled();
    expect(route.fallback).toHaveBeenCalledOnce();
  });

  it('downloads top documents, API calls, other methods, ranges and replies a shared cache should not keep', async () => {
    const lookup = await context();
    const never: [FakeRequest, number, Record<string, string>][] = [
      [{ url: 'https://carrier.example/', kind: 'document' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/api', kind: 'fetch' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/post.js', kind: 'script', method: 'POST' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/clip.js', kind: 'script', headers: { range: 'bytes=0-1' } }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/sensor.js', kind: 'script' }, 200, { 'cache-control': 'no-cache', etag: '"a"' }],
      [{ url: 'https://carrier.example/font.woff2', kind: 'font' }, 200, { 'cache-control': 'max-age=3600', vary: 'Cookie' }],
    ];
    for (const [sent, status, headers] of never) await lookup.answer(sent, status, headers);
    for (const [sent] of never) expect((await lookup.load(sent)).fallback, sent.url).toHaveBeenCalledOnce();
  });
});
