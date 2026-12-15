import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetSharedAssets, shareAssets, sharedLifetimeMs } from './assetCache.js';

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
    ['a cookie', 200, { 'cache-control': 'max-age=3600', 'set-cookie': 'session=1' }, null],
    ['varying by origin', 200, { 'cache-control': 'max-age=3600', vary: 'Accept-Encoding, Origin' }, null],
    ['one origin allowed', 200, { 'cache-control': 'max-age=3600', 'access-control-allow-origin': 'https://shop.example' }, null],
    ['a redirect', 302, { 'cache-control': 'max-age=3600' }, null],
    ['a partial reply', 206, { 'cache-control': 'max-age=3600' }, null],
  ] as const)('%s', (_name, status, headers, expected) => {
    expect(sharedLifetimeMs(status, headers, NOW)).toBe(expected);
  });
});

interface FakeRequest { url: string; kind: string; method?: string; headers?: Record<string, string> }

function request({ url, kind, method = 'GET', headers = {} }: FakeRequest) {
  return { url: () => url, resourceType: () => kind, method: () => method, headers: () => headers };
}

/** A context whose route handler and response listener the test drives as a browser would. */
async function context() {
  const events = new EventEmitter();
  let handler!: (route: unknown) => Promise<void>;
  const fake = {
    route: vi.fn(async (_pattern: string, routed: typeof handler) => { handler = routed; }),
    on: (name: string, listener: (...args: unknown[]) => void) => events.on(name, listener),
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

  it('downloads documents, API calls, other methods, ranges and replies a shared cache should not keep', async () => {
    const lookup = await context();
    const never: [FakeRequest, number, Record<string, string>][] = [
      [{ url: 'https://carrier.example/', kind: 'document' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/api', kind: 'fetch' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/post.js', kind: 'script', method: 'POST' }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/clip.js', kind: 'script', headers: { range: 'bytes=0-1' } }, 200, { 'cache-control': 'max-age=3600' }],
      [{ url: 'https://carrier.example/sensor.js', kind: 'script' }, 200, { 'cache-control': 'no-cache', etag: '"a"' }],
      [{ url: 'https://carrier.example/font.woff2', kind: 'font' }, 200, { 'cache-control': 'max-age=3600', 'access-control-allow-origin': 'https://carrier.example' }],
    ];
    for (const [sent, status, headers] of never) await lookup.answer(sent, status, headers);
    for (const [sent] of never) expect((await lookup.load(sent)).fallback, sent.url).toHaveBeenCalledOnce();
  });
});
