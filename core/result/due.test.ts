import { describe, expect, it } from 'vitest';
import { dueScans, withoutEvents } from './due.js';
import type { CarrierResult } from './index.js';

// Synthetic clocks and wording.
const READ_AT = Date.parse('2026-01-03T10:00:00Z');
const departed = { time: '2026-01-03T13:00:00+02:00', description: 'Departed facility', stage: 'in_transit' };
const arrived = { time: '2026-01-03T09:30:00Z', description: 'Arrived at facility', stage: 'in_transit' };
const accepted = { time: '2026-01-02T18:00:00Z', description: 'Accepted', stage: 'accepted' };
const answer = {
  status: 'in_transit', current_stage: 'in_transit', current_stage_source: 'carrier_map', provider_code: 'DP',
  last_status_text: departed.description, last_update: departed.time, events: [departed, arrived, accepted],
} satisfies CarrierResult;

describe('scans entered at their planned time', () => {
  it('are held back until due, and the status is read from the scans left', () => {
    const due = dueScans(answer, 'example', READ_AT);
    expect(due).toMatchObject({ status: 'unknown', last_status_text: 'Arrived at facility', last_update: arrived.time, events: [arrived, accepted] });
    for (const field of ['current_stage', 'current_stage_source', 'provider_code']) expect(due).not.toHaveProperty(field);
    // Due a few minutes after the lookup is a clock running fast, and no plan.
    expect(dueScans(answer, 'example', Date.parse('2026-01-03T10:57:00Z'))).toBe(answer);
  });

  it('leave an answer of nothing but them without history', () => {
    expect(() => dueScans({ ...answer, events: [departed] }, 'example', READ_AT)).toThrow(expect.objectContaining({ name: 'NoHistoryError', reason: 'listed' }));
    expect(() => dueScans({ status: 'in_transit', last_update: departed.time, summary_only: true, events: [] }, 'example', READ_AT)).toThrow(expect.objectContaining({ name: 'NoHistoryError', reason: 'listed' }));
  });

  it('keep the summary when an older row goes', () => {
    expect(withoutEvents(answer, event => event === accepted)).toMatchObject({ current_stage: 'in_transit', provider_code: 'DP', events: [departed, arrived] });
    expect(withoutEvents(answer, () => false)).toBe(answer);
  });

  it('take when and by whom the parcel was taken with the delivery they hold back', () => {
    const planned = { time: '2026-01-03T19:00:00+02:00', description: 'Delivered', stage: 'delivered' };
    const delivered = { ...answer, status: 'delivered', current_stage: 'delivered', last_status_text: 'Delivered', last_update: planned.time,
      delivered_at: planned.time, signed_by: 'Sample Name', events: [planned, arrived, accepted] } satisfies CarrierResult;
    const due = dueScans(delivered, 'example', READ_AT);
    expect(due).toMatchObject({ status: 'unknown', last_status_text: 'Arrived at facility', events: [arrived, accepted] });
    for (const field of ['delivered_at', 'signed_by']) expect(due).not.toHaveProperty(field);
    // A row written ahead goes by its words, whatever its clock.
    const written = withoutEvents({ ...delivered, delivered_at: arrived.time, last_update: arrived.time }, event => event === planned);
    for (const field of ['delivered_at', 'signed_by']) expect(written).not.toHaveProperty(field);
    // A notice after the delivery leaves it.
    const notice = { time: '2026-01-03T13:00:00+02:00', description: 'Rate your delivery' };
    const kept = { ...delivered, delivered_at: arrived.time, last_update: notice.time, events: [notice, { ...arrived, stage: 'delivered' }, accepted] };
    expect(dueScans(kept, 'example', READ_AT)).toMatchObject({ delivered_at: arrived.time, signed_by: 'Sample Name' });
  });
});
