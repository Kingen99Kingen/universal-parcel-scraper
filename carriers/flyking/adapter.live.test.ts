import { describe, expect, it } from 'vitest';
import { ProxyAgent } from 'undici';
import { FlykingTracker } from './adapter.js';

describe('flyking country-scoped retrieval', () => {
  const ready = Boolean(process.env.FLYKING_PROXY_URL);
  async function lookup(number: string) {
    const proxy = new URL(process.env.FLYKING_PROXY_URL!);
    const dispatcher = new ProxyAgent({ uri: proxy.origin,
      token: `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}` });
    try {
      const fetcher: typeof fetch = (input, init) => fetch(input, { ...init, dispatcher } as RequestInit);
      return await new FlykingTracker({ fetcher }).fetch(number, { budgetMs: 30_000 });
    } finally { await dispatcher.close(); }
  }

  it.skipIf(!ready || !process.env.FLYKING_TRACKING_NUMBER)('reads the note’s scans through Indian egress', async () => {
    const result = await lookup(process.env.FLYKING_TRACKING_NUMBER!);
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.events!.every((event) => event.description && event.local_time && !event.time)).toBe(true);
  }, 40_000);

  it.skipIf(!ready || !process.env.FLYKING_UNKNOWN_NUMBER)('preserves the carrier negative-answer semantics', async () => {
    await expect(lookup(process.env.FLYKING_UNKNOWN_NUMBER!)).rejects.toHaveProperty('kind', 'not_found');
  }, 40_000);
});
