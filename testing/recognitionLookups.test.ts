import { describe, expect, it } from 'vitest';
import { recognitionAskedCarriers } from '../core/catalog/recognition.js';
import { loadNumberCorpus } from '../core/testing/corpus.js';
import { NOOP_RECORDER } from '../core/telemetry/index.js';
import { REGISTRY } from '../node.js';

// Recognition asks a carrier about the numbers its catalog entry points at. An adapter that turns such a number down
// without a request answers unknown for every parcel of that shape, and the parcel waits for a universal provider to
// name the carrier. Colis Privé's lookups need the delivery postcode, which recognition never has.
const NEEDS_MORE_THAN_THE_NUMBER = new Set(['colis-prive']);

describe('recognition lookups', () => {
  it('looks up every sample recognition asks its carrier about', async () => {
    const refused: string[] = [];
    for (const { carrier, number } of loadNumberCorpus()) {
      const adapterId = REGISTRY.carriers[carrier];
      if (!adapterId || adapterId === 'universal' || NEEDS_MORE_THAN_THE_NUMBER.has(carrier)
        || !recognitionAskedCarriers(number, {}).includes(carrier)) continue;
      let requests = 0;
      const fetcher = (async () => {
        requests++;
        return new Response('{}', { headers: { 'content-type': 'application/json' } });
      }) as typeof fetch;
      const adapter = REGISTRY.factories[adapterId]!({ fetcher, recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
      if (!adapter.recognize) continue;
      const answer = await adapter.recognize(number, { budgetMs: 1_000 }).catch(() => undefined);
      if (answer?.known === false && requests === 0) refused.push(`${carrier}: ${number}`);
    }
    expect(refused).toEqual([]);
  });
});
