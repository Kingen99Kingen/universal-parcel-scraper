import { describe, expect, it } from 'vitest';
import { DealfyTracker } from './adapter.js';

describe('Dealfy live tracking', () => {
  it.skipIf(!process.env.DEALFY_TRACKING_NUMBER)('returns identity-bound history', async () => {
    const result = await new DealfyTracker().fetch(process.env.DEALFY_TRACKING_NUMBER!);
    expect(result.events?.length).toBeGreaterThan(0);
  });

  it.skipIf(!process.env.DEALFY_UNKNOWN_NUMBER)('keeps a number Dealfy does not hold inconclusive', async () => {
    await expect(new DealfyTracker().fetch(process.env.DEALFY_UNKNOWN_NUMBER!))
      .rejects.toMatchObject({ kind: 'indeterminate', reason: 'portal_not_found' });
  });
});
