import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withRemoteBrowser } from '../../core/transport/localBrowser.js';
import { readInBrowser } from './browser.js';

vi.mock('../../core/transport/localBrowser.js', () => ({ withRemoteBrowser: vi.fn() }));
const API = 'https://api.fedex.com/track/v2/shipments';
const PAGE = 'https://www.fedex.com/fedextrack/?trknbr=999999999999';
const BODY = JSON.stringify({ output: { packages: [] } });

type Emit = (event: string, payload: Record<string, unknown>) => void;
/** The page's tracking call as Chrome's network announces it. */
const sent = (requestId: string, url = API, method = 'POST') => ['Network.requestWillBeSent', { requestId, request: { url, method } }] as const;
const status = (requestId: string, statusCode: number, headers: Record<string, string> = {}) =>
  ['Network.responseReceivedExtraInfo', { requestId, statusCode, headers }] as const;

type Navigation = number | null | Error;
interface Scene {
  /** The page's status at each load, or at every load. */
  navigation?: Navigation | Navigation[];
  /** What the network reports after each load, counted from 0. */
  play?: (emit: Emit, load: number) => void;
  html?: string;
  remaining?: () => number;
  body?: () => Promise<{ body: string; base64Encoded: boolean }>;
}

function harness({ navigation = 200, play = () => {}, html = '<body>Tracking app</body>', remaining = () => 9_000,
  body = async () => ({ body: BODY, base64Encoded: false }) }: Scene = {}) {
  const handlers = new Map<string, (payload: never) => void>();
  const emit: Emit = (event, payload) => handlers.get(event)?.(payload as never);
  const network = {
    on: vi.fn((event: string, handler: (payload: never) => void) => { handlers.set(event, handler); }),
    send: vi.fn(async (method: string) => method === 'Network.getResponseBody' ? body() : {}),
  };
  let loads = 0;
  const page = {
    goto: vi.fn(async () => {
      const load = loads++;
      const status = Array.isArray(navigation) ? navigation[load] ?? 200 : navigation;
      if (status instanceof Error) throw status;
      setTimeout(() => play(emit, load), 100);
      return status === null ? null : { status: () => status, headers: () => ({ 'retry-after': '30' }) };
    }),
    content: vi.fn(async () => html),
  };
  const newContext = vi.fn(async () => ({ newPage: async () => page, newCDPSession: async () => network }));
  const signal = new AbortController().signal;
  vi.mocked(withRemoteBrowser).mockImplementation(async (_options, run) => run({ browser: { newContext } as never, signal, remainingMs: remaining }));
  return { page, network, newContext, emit, run: async () => {
    const read = readInBrowser('ws://browser.test/synthetic', PAGE, API, signal, 10_000);
    void read.catch(() => {});
    await vi.advanceTimersByTimeAsync(30_000);
    return read;
  } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('FedEx private browser read', () => {
  it('opens the page in a fresh context under the Chrome\'s own identity and hands back the reply to its tracking call', async () => {
    const h = harness({ play: (emit) => {
      // Neither the preflight, a read of the same address nor another address is the page's tracking call.
      emit(...sent('preflight', API, 'OPTIONS')); emit(...sent('get', API, 'GET')); emit(...sent('other', `${API}/more`));
      emit(...sent('call')); emit(...status('call', 200));
      emit('Network.responseReceived', { requestId: 'call', response: { status: 200, headers: {} } });
      emit('Network.loadingFinished', { requestId: 'call' });
      emit('Network.loadingFinished', { requestId: 'other' });
    } });
    await expect(h.run()).resolves.toEqual({ html: '', replies: [{ url: API, status: 200, headers: {}, body: BODY, truncated: false, error: null }] });
    expect(withRemoteBrowser).toHaveBeenCalledWith({ provider: 'FedEx', endpoint: 'ws://browser.test/synthetic', signal: expect.any(AbortSignal),
      timeoutMs: 10_000, ownTurns: true }, expect.any(Function));
    expect(h.newContext).toHaveBeenCalledWith({ locale: 'en-US', serviceWorkers: 'block', acceptDownloads: false });
    expect(h.page.goto).toHaveBeenCalledWith(PAGE, { waitUntil: 'domcontentloaded', timeout: 8_000 });
    expect(h.network.send.mock.invocationCallOrder[0]).toBeLessThan(h.page.goto.mock.invocationCallOrder[0]!);
    expect(h.network.send.mock.calls).toEqual([['Network.enable'], ['Network.getResponseBody', { requestId: 'call' }]]);
    expect(h.page.content).not.toHaveBeenCalled();
  });

  it('reads a refused call\'s status from the network, although Chrome reports the call as failed', async () => {
    const refused = harness({ play: (emit, load) => {
      emit(...sent(`call-${load}`)); emit('Network.loadingFailed', { requestId: `call-${load}` });
      setTimeout(() => emit(...status(`call-${load}`, 403, { 'Retry-After': '7' })), 100);
    } });
    const denied = { url: API, status: 403, headers: { 'retry-after': '7' }, body: null, truncated: false, error: null };
    await expect(refused.run()).resolves.toEqual({ html: '', replies: [denied, denied] });
    expect(refused.network.send).toHaveBeenCalledTimes(1);
    // A call that failed with no status, or within an accepted answer, did not complete.
    for (const events of [[], [status('call', 200)]]) {
      const cut = harness({ play: (emit) => {
        emit(...sent('call')); for (const event of events) emit(...event); emit('Network.loadingFailed', { requestId: 'call' });
      } });
      await expect(cut.run()).resolves.toMatchObject({ replies: [{ status: 0, body: null, error: 'fedex-tracking-request-failed' }] });
    }
  });

  it('loads the page once more after a refused call, and the newest answer comes last', async () => {
    const play = (emit: Emit, load: number) => {
      emit(...sent(`call-${load}`)); emit(...status(`call-${load}`, load === 0 ? 403 : 200));
      emit(`Network.loading${load === 0 ? 'Failed' : 'Finished'}`, { requestId: `call-${load}` });
    };
    const h = harness({ play });
    await expect(h.run()).resolves.toEqual({ html: '', replies: [
      { url: API, status: 403, headers: {}, body: null, truncated: false, error: null },
      { url: API, status: 200, headers: {}, body: BODY, truncated: false, error: null },
    ] });
    expect(h.page.goto).toHaveBeenCalledTimes(2);
    expect(h.newContext).toHaveBeenCalledTimes(1);
    expect(h.network.send).toHaveBeenLastCalledWith('Network.getResponseBody', { requestId: 'call-1' });
    // Once only: a second refusal stands.
    const twice = harness({ play: (emit, load) => { emit(...sent(`call-${load}`)); emit(...status(`call-${load}`, 403)); emit('Network.loadingFinished', { requestId: `call-${load}` }); } });
    await expect(twice.run()).resolves.toMatchObject({ replies: [{ status: 403 }, { status: 403 }] });
    expect(twice.page.goto).toHaveBeenCalledTimes(2);
  });

  it('leaves the refusal when too little time is left to load the page again, or it does not load', async () => {
    const play = (emit: Emit, load: number) => {
      emit(...sent(`call-${load}`)); emit(...status(`call-${load}`, 403)); emit('Network.loadingFailed', { requestId: `call-${load}` });
    };
    let left = 9_000;
    const late = harness({ play, remaining: () => left });
    late.page.goto.mockImplementationOnce(async () => {
      setTimeout(() => { left = 5_999; play(late.emit, 0); }, 100);
      return { status: () => 200, headers: () => ({ 'retry-after': '30' }) };
    });
    await expect(late.run()).resolves.toMatchObject({ replies: [{ status: 403 }] });
    expect(late.page.goto).toHaveBeenCalledTimes(1);
    for (const navigation of [[200, 403], [200, new Error('net::ERR_CONNECTION_RESET')], [200, 503]]) {
      const h = harness({ play, navigation });
      await expect(h.run()).resolves.toEqual({ html: '', replies: [{ url: API, status: 403, headers: {}, body: null, truncated: false, error: null }] });
      expect(h.page.goto).toHaveBeenCalledTimes(2);
    }
    // A page that made no call is never loaded again.
    const silent = harness({});
    await expect(silent.run()).resolves.toMatchObject({ replies: [] });
    expect(silent.page.goto).toHaveBeenCalledTimes(1);
  });

  it('keeps a call the page makes after an accepted one, and ends at the deadline with a call still open', async () => {
    const twice = harness({ play: (emit) => {
      emit(...sent('first')); emit(...status('first', 200)); emit('Network.loadingFinished', { requestId: 'first' });
      setTimeout(() => { emit(...sent('second')); emit(...status('second', 200)); emit('Network.loadingFinished', { requestId: 'second' }); }, 500);
    } });
    await expect(twice.run()).resolves.toMatchObject({ replies: [{ status: 200, body: BODY }, { status: 200, body: BODY }] });
    expect(twice.network.send).toHaveBeenLastCalledWith('Network.getResponseBody', { requestId: 'second' });
    const open = harness({ play: (emit) => { emit(...sent('call')); emit(...status('call', 200)); } });
    await expect(open.run()).resolves.toMatchObject({ replies: [{ status: 0, error: 'fedex-tracking-request-failed' }] });
  });

  it('marks an answer it could not read whole, and decodes one Chrome hands over encoded', async () => {
    const encoded = harness({ play: (emit) => { emit(...sent('call')); emit(...status('call', 200)); emit('Network.loadingFinished', { requestId: 'call' }); },
      body: async () => ({ body: Buffer.from(BODY).toString('base64'), base64Encoded: true }) });
    await expect(encoded.run()).resolves.toMatchObject({ replies: [{ status: 200, body: BODY, truncated: false }] });
    for (const body of [async () => ({ body: 'x'.repeat(2_000_001), base64Encoded: false }), async () => { throw new Error('No data found'); }]) {
      const h = harness({ play: (emit) => { emit(...sent('call')); emit(...status('call', 200)); emit('Network.loadingFinished', { requestId: 'call' }); }, body });
      await expect(h.run()).resolves.toMatchObject({ replies: [{ status: 200, body: null, truncated: true }] });
    }
  });

  it('hands back the rendered page when the page made no call, and names a page that did not load or was refused', async () => {
    const silent = harness({ html: '<body><h1>System Down</h1></body>' });
    await expect(silent.run()).resolves.toEqual({ replies: [], html: '<body><h1>System Down</h1></body>' });
    await expect(harness({ navigation: 403 }).run()).rejects.toMatchObject({ kind: 'challenge', status: 403 });
    await expect(harness({ navigation: 429 }).run()).rejects.toMatchObject({ kind: 'rate_limited', retryAfterMs: 30_000 });
    await expect(harness({ navigation: 502 }).run()).rejects.toMatchObject({ status: 502 });
    for (const navigation of [null, new Error('net::ERR_TUNNEL_CONNECTION_FAILED at ws://browser.test/synthetic')]) {
      const error = await harness({ navigation }).run().catch((reason: unknown) => reason);
      expect(error).toMatchObject({ kind: 'transport', message: "FedEx's tracking page did not load" });
      expect(String(error)).not.toContain('synthetic');
    }
  });

  it('opens no page for a turn that comes too late for a read, and reports a page cut by the deadline as out of time', async () => {
    const late = harness({ remaining: () => 5_999 });
    await expect(late.run()).rejects.toMatchObject({ kind: 'budget' });
    expect(late.newContext).not.toHaveBeenCalled();
    let left = 9_000;
    const cut = harness({ remaining: () => left, navigation: new Error('Timeout 8000ms exceeded') });
    cut.page.goto.mockImplementationOnce(async () => { left = 1_000; throw new Error('Timeout 8000ms exceeded'); });
    await expect(cut.run()).rejects.toMatchObject({ kind: 'budget' });
  });
});
