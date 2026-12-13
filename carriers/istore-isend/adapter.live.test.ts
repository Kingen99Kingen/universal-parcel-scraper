import { describe, expect, it } from 'vitest';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { adapter } from './adapter.js';

const direct = () => adapter({ recorder: NOOP_RECORDER, env: {}, trawl: null, browserExecutablePath: null });
const number = process.env.ISTORE_ISEND_TRACKING_NUMBER;
const unknown = process.env.ISTORE_ISEND_UNKNOWN_NUMBER;

describe('iStore iSend live retrieval', () => {
  it.skipIf(!number)('reads the order and its dated warehouse steps', async () => {
    const result = await direct().track({ number: number! });
    expect(result.events!.length).toBeGreaterThan(0);
    expect(result.events!.every(event => event.local_time && event.description && !event.time)).toBe(true);
  });

  it.skipIf(!unknown)('reads an order number it holds nothing under as not found', async () => {
    await expect(direct().track({ number: unknown! })).rejects.toMatchObject({ kind: 'not_found' });
  });
});
