/**
 * What the shop platforms' resolvers share to ask a platform: one deadline for the whole resolution, an answer read
 * within a size, a shop's page read only as far as what is looked for, and an answer's status as a failure.
 */
import type { ShopLinkFailure, ShopLinkResolveOptions } from './types.js';

/** The longest match `textMatch` looks for: a script's line naming a key or an account. */
const OVERLAP = 512;

/** A signal for each request that ends at the resolution's deadline, or when the caller's signal aborts. */
export function deadlineSignal(options: ShopLinkResolveOptions): () => AbortSignal {
  const deadline = Date.now() + (options.timeoutMs ?? 10_000);
  return () => AbortSignal.any([AbortSignal.timeout(Math.max(1, deadline - Date.now())), ...(options.signal ? [options.signal] : [])]);
}

/** The headers every request sends: what it accepts, and the caller's user agent. */
export function requestHeaders(options: ShopLinkResolveOptions, accept: string): Record<string, string> {
  return { Accept: accept, ...(options.userAgent ? { 'User-Agent': options.userAgent } : {}) };
}

/** An answer's text, refused past `most` characters. */
export async function boundedText(response: Response, most: number): Promise<string> {
  if (Number(response.headers.get('content-length') ?? 0) > most) throw new Error('too large');
  const text = await response.text();
  if (text.length > most) throw new Error('too large');
  return text;
}

/**
 * The first match of `pattern` in a page, read only as far as the match and `most` characters at most: a shop's page
 * can be large and names what is looked for once. The rest is not downloaded.
 */
export async function textMatch(response: Response, pattern: RegExp, most: number): Promise<RegExpExecArray | undefined> {
  const reader = response.body?.getReader();
  if (!reader) return pattern.exec(await boundedText(response, most)) ?? undefined;
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      // Each read looks again from a little before the new text, as a match can straddle two reads.
      const from = Math.max(0, text.length - OVERLAP);
      text += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const match = pattern.exec(text.slice(from));
      if (match) return match;
      if (done || text.length > most) return undefined;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Why an answer of this status named no parcel. */
export function statusFailure(status: number): ShopLinkFailure {
  if (status === 404 || status === 410) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'refused';
  return 'unavailable';
}

/** A small cache of what a shop's page names (its platform key or account), by host, the oldest forgotten first. */
export class HostCache {
  readonly #values = new Map<string, string>();
  constructor(readonly most = 64) {}
  get(host: string): string | undefined {
    return this.#values.get(host);
  }
  set(host: string, value: string): void {
    this.#values.delete(host);
    this.#values.set(host, value);
    if (this.#values.size > this.most) this.#values.delete(this.#values.keys().next().value!);
  }
  delete(host: string): void {
    this.#values.delete(host);
  }
}
