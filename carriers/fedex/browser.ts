import type { CDPSession } from 'playwright-core';
import { BudgetExceededError, ChallengeError, TransportError, UpstreamHttpError } from '../../core/errors/index.js';
import { withRemoteBrowser } from '../../core/transport/localBrowser.js';
import { pageHttpError, type TrawlCapturedResponse } from '../../core/transport/trawl.js';

/** One answer to the page's tracking call, in the shape the browser service reports it. */
export type TrackingReply = Pick<TrawlCapturedResponse, 'url' | 'status' | 'headers' | 'body' | 'truncated' | 'error'>;
/** A read of the page: the answers to its tracking calls in the order they ended, and the page when none decides. */
export interface PageRead { replies: TrackingReply[]; html: string }

const PROVIDER = 'FedEx';
const MAX_BODY = 2_000_000;
// The page makes one tracking call; more than these are noise.
const MAX_CALLS = 5;
// The least time worth opening the page for: a read takes most of ten seconds.
const MIN_READ_MS = 6_000;
// The page calls a few seconds after it loads; one that has not by then was served a shell that never does.
const FIRST_CALL_MS = 25_000;
// How long after an accepted reply another call may still start.
const SETTLE_MS = 750;
// Kept for reading the rendered page and closing the connection.
const CLEANUP_MS = 1_000;
// A refused call's status can arrive a moment after the call has ended.
const STATUS_GRACE_MS = 250;

interface Call { status?: number; retryAfter?: string; ended?: 'finished' | 'failed' }

function retryAfter(headers: Record<string, unknown> | undefined): string | undefined {
  const value = Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === 'retry-after')?.[1];
  return typeof value === 'string' && value ? value.slice(0, 100) : undefined;
}

/** Resolves false after `ms`, or true as soon as `changed` does; rejects with the signal's reason once it ends. */
function changedWithin(changed: Promise<void>, ms: number, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', ended); };
    const ended = () => { done(); reject(signal.reason); };
    const timer = setTimeout(() => { done(); resolve(false); }, ms);
    signal.addEventListener('abort', ended, { once: true });
    void changed.then(() => { done(); resolve(true); });
  });
}

/**
 * The page's tracking calls, as Chrome's network reports them. The edge refuses a call with a page that has no
 * CORS header, which Chrome hands to the page, and to Playwright, as a failed request: only the network's own
 * events carry that refusal's status.
 */
function watchCalls(network: CDPSession, api: string) {
  const calls = new Map<string, Call>();
  let wake = () => {};
  const note = (id: string, change: (call: Call) => void) => {
    const call = calls.get(id);
    if (call) { change(call); wake(); }
  };
  network.on('Network.requestWillBeSent', ({ requestId, request }) => {
    if (request.method !== 'POST' || request.url !== api || calls.has(requestId) || calls.size >= MAX_CALLS) return;
    calls.set(requestId, {});
    wake();
  });
  network.on('Network.responseReceived', ({ requestId, response }) => note(requestId, (call) => {
    call.status ??= response.status;
    call.retryAfter ??= retryAfter(response.headers);
  }));
  network.on('Network.responseReceivedExtraInfo', ({ requestId, statusCode, headers }) => note(requestId, (call) => {
    call.status = statusCode;
    call.retryAfter = retryAfter(headers) ?? call.retryAfter;
  }));
  network.on('Network.loadingFinished', ({ requestId }) => note(requestId, (call) => { call.ended = 'finished'; }));
  network.on('Network.loadingFailed', ({ requestId }) => note(requestId, (call) => { call.ended = 'failed'; }));
  return {
    /** Resolves at the next call, status or end. */
    changed: () => new Promise<void>((resolve) => { wake = resolve; }),
    all: () => [...calls],
  };
}

/**
 * Open FedEx's tracking page for one number in a private windowed Chrome, in a fresh context, and hand back the
 * answers to the tracking call the page makes itself. The context keeps that Chrome's own user agent and client
 * hints: the edge checks the two against each other. A refused call loads the page once more, since the page
 * does not ask again; an accepted one ends the read once no other call follows. The read stops there, before the
 * rest of the page has loaded.
 */
export function readInBrowser(endpoint: string, pageUrl: string, api: string, signal: AbortSignal, timeoutMs: number): Promise<PageRead> {
  return withRemoteBrowser({ provider: PROVIDER, endpoint, signal, timeoutMs, ownTurns: true }, async ({ browser, signal: stopped, remainingMs }) => {
    const left = () => Math.max(1, remainingMs() - CLEANUP_MS);
    // A turn that comes too late for a read costs neither the page's data nor the next lookup's time.
    if (remainingMs() < MIN_READ_MS) throw new BudgetExceededError(PROVIDER, timeoutMs);
    const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block', acceptDownloads: false });
    stopped.throwIfAborted();
    const page = await context.newPage();
    const network = await context.newCDPSession(page);
    // Observed before navigation.
    const watch = watchCalls(network, api);
    await network.send('Network.enable');
    const open = async () => {
      const navigation = await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: left() }).catch(() => {
        stopped.throwIfAborted();
        // Out of time rather than out of reach.
        if (left() <= 1) throw new BudgetExceededError(PROVIDER, timeoutMs);
        throw new TransportError(PROVIDER, "FedEx's tracking page did not load");
      });
      if (!navigation) throw new TransportError(PROVIDER, "FedEx's tracking page did not load");
      if (navigation.status() === 429) throw pageHttpError(PROVIDER, 429, navigation.headers());
      if ([401, 403].includes(navigation.status())) throw new ChallengeError(PROVIDER, 'FedEx refused its tracking page', { status: navigation.status() });
      if (navigation.status() !== 200) throw new UpstreamHttpError(PROVIDER, navigation.status());
    };
    /** Waits for the calls a load makes, those after the first `since`. */
    const settle = async (since: number) => {
      const callBy = performance.now() + FIRST_CALL_MS;
      for (;;) {
        const calls = watch.all().slice(since).map(([, call]) => call);
        const pending = calls.some((call) => !call.ended);
        const last = calls.at(-1);
        // A call that ended without its status waits a moment for it.
        const unsettled = calls.some((call) => call.ended === 'failed' && call.status === undefined);
        const accepted = last?.ended === 'finished' && last.status === 200;
        if (calls.length > 0 && !pending && !unsettled && !accepted) break;
        const budget = Math.min(left(), calls.length === 0 ? callBy - performance.now() : Infinity,
          pending || calls.length === 0 ? Infinity : unsettled ? STATUS_GRACE_MS : SETTLE_MS);
        if (budget <= 1 || !await changedWithin(watch.changed(), budget, stopped)) break;
      }
    };
    await open();
    await settle(0);
    // The edge refuses a fresh context's call now and then, most often one the page makes before the edge has
    // checked the context's first signals. The page does not ask again, but loaded again in the same context it
    // calls with what the first load earned, its files already cached. A reload that fails leaves the refusal.
    const made = watch.all().length;
    const refused = watch.all().at(-1)?.[1];
    if (refused?.ended && [401, 403].includes(refused.status ?? 0) && remainingMs() >= MIN_READ_MS) {
      try {
        await open();
        await settle(made);
      } catch {
        stopped.throwIfAborted();
      }
    }

    const replies: TrackingReply[] = [];
    for (const [id, call] of watch.all()) {
      const entry: TrackingReply = { url: api, status: call.status ?? 0, headers: call.retryAfter ? { 'retry-after': call.retryAfter } : {},
        body: null, truncated: false, error: null };
      // A call still open at the deadline, or cut before or within its answer, did not complete.
      if (!call.ended || (call.ended === 'failed' && (call.status === undefined || call.status === 200))) {
        replies.push({ ...entry, status: 0, error: 'fedex-tracking-request-failed' });
        continue;
      }
      if (call.status === 200) {
        try {
          const { body, base64Encoded } = await network.send('Network.getResponseBody', { requestId: id });
          const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
          if (Buffer.byteLength(text) > MAX_BODY) Object.assign(entry, { truncated: true, error: 'tracking response budget exceeded' });
          else entry.body = text;
        } catch {
          stopped.throwIfAborted();
          Object.assign(entry, { truncated: true, error: 'tracking response could not be read' });
        }
      }
      replies.push(entry);
    }
    // The rendered page only tells a challenge from a load without a call.
    const html = replies.length > 0 ? '' : await Promise.race([
      page.content().catch(() => ''),
      new Promise<string>((resolve) => {
        setTimeout(() => resolve(''), CLEANUP_MS / 2).unref();
        stopped.addEventListener('abort', () => resolve(''), { once: true });
      }),
    ]);
    return { replies, html };
  });
}
