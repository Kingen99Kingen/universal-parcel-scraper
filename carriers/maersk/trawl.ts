import { BudgetExceededError, ChallengeError, RateLimitedError, SchemaError, TransportError, UpstreamHttpError, UpstreamNetworkError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { retryAfterMs } from '../../core/transport/retryAfter.js';
import { TRAWL_TRANSPORT_ALLOWANCE_MS, type TrawlClient } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';
import { MAERSK_MAX_BYTES, maerskLookupUrl, maerskPageUrl, maerskResult, notHeld, PROVIDER, type MaerskQuery } from './parser.js';

/** The longest the browser service may spend on one lookup; the page asks in seconds. */
export const TRAWL_LIMIT_MS = 45_000;

/**
 * The browser service opens the tracking page for the whole number, which Akamai lets through,
 * and hands back the page's own lookup, decoded.
 */
export async function fetchMaerskThroughTrawl(query: MaerskQuery, trawl: TrawlClient, fetcher: typeof fetch | undefined,
  signal: AbortSignal, remainingMs: number): Promise<CarrierResult> {
  const url = maerskPageUrl(query), lookup = maerskLookupUrl(query);
  const allowance = Math.min(TRAWL_TRANSPORT_ALLOWANCE_MS, Math.max(1000, Math.floor(remainingMs / 10)));
  const timeoutMs = Math.floor(Math.min(TRAWL_LIMIT_MS, remainingMs - allowance));
  if (timeoutMs < 10_000) throw new BudgetExceededError(PROVIDER, remainingMs);
  try {
    const page = await trawl.scrape({ url, skipHttp: true, maxTier: 3, maxTimeout: timeoutMs, captureResponses: [lookup], settleTimeout: timeoutMs },
      { provider: PROVIDER, timeoutMs, signal, fetcher, maxBytes: 4 * MAERSK_MAX_BYTES, requireSolved: false, captureWindow: 'last' });
    signal.throwIfAborted();
    if (page.url !== url) throw new SchemaError(PROVIDER, 'Maersk left its tracking page');
    const replies = page.capturedResponses.filter(row => row.url === lookup);
    if (replies.length > 2) throw new SchemaError(PROVIDER, 'Maersk returned too many tracking replies');
    if (replies.some(row => row.trackingNumberSubmitted !== query.number)) throw new SchemaError(PROVIDER, 'Maersk did not bind the whole tracking request');
    const row = replies.at(-1);
    if (row) {
      if (row.error === 'challenge-html') throw new ChallengeError(PROVIDER, 'Akamai refused Maersk\'s tracking lookup', { status: row.status });
      if (row.error === 'invalid-json') throw new SchemaError(PROVIDER, 'Maersk returned tracking data that is not JSON');
      if (row.error || row.truncated || row.base64Encoded || typeof row.body !== 'string'
        || new TextEncoder().encode(row.body).byteLength > MAERSK_MAX_BYTES) throw new TransportError(PROVIDER, 'Maersk returned incomplete tracking data');
      // Akamai refuses a lookup without the page's sensor data with a 403 of its own.
      if (row.status === 403) throw new ChallengeError(PROVIDER, 'Akamai refused Maersk\'s tracking lookup', { status: row.status });
      const retryAfter = retryAfterMs(Object.entries(row.headers).find(([k]) => k.toLowerCase() === 'retry-after')?.[1]);
      if (row.status === 429) throw new RateLimitedError(PROVIDER, retryAfter);
      if (row.status >= 500) throw new UpstreamHttpError(PROVIDER, row.status, retryAfter);
      if (row.status === 404) throw notHeld(row.body, query) ?? new TransportError(PROVIDER, 'Maersk\'s tracking lookup is unavailable', { status: row.status });
      if (row.status !== 200) throw new TransportError(PROVIDER, 'Maersk\'s tracking lookup is unavailable', { status: row.status });
      let reply: unknown;
      try { reply = JSON.parse(row.body); } catch (cause) { throw new SchemaError(PROVIDER, 'Maersk returned tracking data that is not JSON', { cause }); }
      return maerskResult(reply, query);
    }
    // Akamai's refusal of the page itself: the page never asks.
    if (page.statusCode === 403) throw new ChallengeError(PROVIDER, 'Akamai refused Maersk\'s tracking page', { status: page.statusCode });
    if (page.statusCode === 429) throw new RateLimitedError(PROVIDER);
    if (page.statusCode >= 400) throw new UpstreamHttpError(PROVIDER, page.statusCode);
    const timing: unknown = Array.isArray(page.raw.timings) ? page.raw.timings.at(-1) : undefined;
    const reason = isRecord(timing) && typeof timing.reason === 'string' ? timing.reason : '';
    if (reason === 'maersk-runtime') throw new TransportError(PROVIDER, 'Maersk could not open its tracking page');
    throw new TransportError(PROVIDER, 'Maersk\'s page sent no lookup in time');
  } catch (error) {
    // The outer browser-service request can contain the input or session state.
    if (error instanceof UpstreamHttpError) throw new UpstreamHttpError(error.provider, error.status, error.retryAfterMs);
    if (error instanceof UpstreamNetworkError) throw new UpstreamNetworkError(error.provider, error.cause);
    throw error;
  }
}
