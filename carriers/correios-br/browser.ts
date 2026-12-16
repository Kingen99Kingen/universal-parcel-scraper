import { BudgetExceededError, ChallengeError, RateLimitedError, SchemaError, TransportError, UpstreamHttpError } from '../../core/errors/index.js';
import type { CarrierResult } from '../../core/result/index.js';
import { trawlOutOfTime, type TrawlClient } from '../../core/transport/trawl.js';
import { isRecord } from '../../core/types.js';
import { parseCorreios } from './parser.js';

const PROVIDER = 'Correios';
export const CORREIOS_PAGE = 'https://rastreamento.correios.com.br/app/index.php';
const API = 'https://rastreamento.correios.com.br/app/resultado.php';
const MAX_BYTES = 1_000_000;

/**
 * The browser service's own HTTP 500 for a read its helper gave up with no page status, as when the
 * page never loaded or the service replaced the browser mid-read: Correios said nothing.
 */
function browserGaveUp(error: unknown): boolean {
  if (!(error instanceof UpstreamHttpError) || error.status !== 500) return false;
  let reply: unknown;
  try { reply = JSON.parse(error.diagnostics?.body_excerpt ?? ''); } catch { return false; }
  if (!isRecord(reply) || reply.error !== 'Max tier reached without success' || !Array.isArray(reply.timings)) return false;
  const last: unknown = reply.timings.at(-1);
  return isRecord(last) && last.status === 'error' && typeof last.statusCode !== 'number';
}

/**
 * The tracker's own search through the browser service: its share link fills in the number, and the
 * page searches once Cloudflare Turnstile has given it a token. The service keeps the one reply whose
 * request carried this number, the same JSON the direct query read.
 */
export async function correiosBrowser(trawl: TrawlClient, number: string, signal: AbortSignal, remainingMs: number,
  proxy: string | null = null): Promise<CarrierResult> {
  const timeoutMs = Math.floor(remainingMs - 2000);
  if (timeoutMs < 1) throw new BudgetExceededError(PROVIDER, remainingMs);
  const page = await trawl.scrape({ url: `${CORREIOS_PAGE}?objetos=${number}`, skipHttp: true, maxTier: 3,
    captureResponses: [API], maxTimeout: timeoutMs, settleTimeout: timeoutMs, ...(proxy ? { proxy } : {}) },
  { provider: PROVIDER, timeoutMs, signal, requireSolved: false, captureWindow: 'last', maxBytes: 3 * MAX_BYTES }).catch((error: unknown) => {
    if (trawlOutOfTime(error)) throw new BudgetExceededError(PROVIDER, remainingMs, { cause: error });
    if (browserGaveUp(error)) throw new TransportError(PROVIDER, 'The browser service could not open the Correios tracker', { cause: error });
    throw error;
  });
  signal.throwIfAborted();
  const response = page.capturedResponses.filter(row => row.url === API && row.trackingNumberSubmitted === number).at(-1);
  if (!response) {
    if (page.statusCode >= 500) throw new UpstreamHttpError(PROVIDER, page.statusCode);
    throw new ChallengeError(PROVIDER, 'Correios gave no tracking reply after its Turnstile check');
  }
  if (response.status === 429) throw new RateLimitedError(PROVIDER);
  // The tracker answers 403 when it refuses the Turnstile token.
  if ([400, 401, 403].includes(response.status)) throw new ChallengeError(PROVIDER, 'Correios refused the Turnstile check');
  if (response.status >= 400) throw new UpstreamHttpError(PROVIDER, response.status);
  if (response.status !== 200 || response.error || response.truncated || response.base64Encoded || !response.body) {
    throw new TransportError(PROVIDER, 'Correios returned an incomplete browser response');
  }
  let payload: unknown;
  try { payload = JSON.parse(response.body); }
  catch (cause) { throw new SchemaError(PROVIDER, 'Correios returned invalid tracking JSON', { cause }); }
  return parseCorreios(payload, number, true);
}
