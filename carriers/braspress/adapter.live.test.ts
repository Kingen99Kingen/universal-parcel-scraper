import { describe, expect, it } from 'vitest';
import { createTracker } from '../../facade/index.js';
import { BraspressTracker } from './adapter.js';

// Eleven digits whose second check digit is wrong: no one's CPF. Braspress's own check refuses it.
const CONTROL = '12345678901';
const WALL_CLOCK = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/;

describe('Braspress live retrieval', () => {
  // A recipient's CPF, given from outside Git by its owner.
  it.skipIf(!process.env.BRASPRESS_CPF)('retrieves the newest shipment of the CPF with providers disabled', async () => {
    const answer = await createTracker({ providers: [] }).track({ number: process.env.BRASPRESS_CPF!, carrier: 'braspress' });
    expect(answer).toMatchObject({ carrier: 'braspress', source: 'braspress' });
    expect(answer.attempts[0]).toMatchObject({ source: 'braspress', kind: 'ok' });
    expect(answer.result.events.every(event => event.description && !event.time && WALL_CLOCK.test(String(event.local_time)))).toBe(true);
  }, 90_000);

  it('reaches Braspress\'s own check, which refuses a CPF with wrong check digits', async () => {
    await expect(new BraspressTracker().search(CONTROL, AbortSignal.timeout(75_000), 75_000))
      .rejects.toMatchObject({ kind: 'invalid_input', message: expect.stringMatching(/refused the CPF/) });
  }, 90_000);
});
