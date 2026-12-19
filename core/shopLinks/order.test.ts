import { describe, expect, it } from 'vitest';
import { orderNumber, orderStage, shopOrder, stageCodes, zonedInstant } from './order.js';

describe('shop orders', () => {
  it('reads a time only with its zone, and only a day that exists', () => {
    expect(zonedInstant('2030-01-02T09:30:00Z')).toBe('2030-01-02T09:30:00.000Z');
    expect(zonedInstant('2030-01-02T09:30:00.123456+0100')).toBe('2030-01-02T08:30:00.123Z');
    expect(zonedInstant('2030-01-02 09:30:00+01:00')).toBe('2030-01-02T08:30:00.000Z');
    for (const other of ['2030-01-02T09:30:00', '2030-02-30T09:30:00Z', '2030-01-02T24:00:00Z', '2030-01-02', 'soon', 1_900_000_000, null]) {
      expect(zonedInstant(other), String(other)).toBeUndefined();
    }
  });

  it('keeps an order number as the shop shows it', () => {
    expect(orderNumber(' #1001 ')).toBe('#1001');
    expect(orderNumber(1001)).toBe('1001');
    expect(orderNumber('DE-2030/000123')).toBe('DE-2030/000123');
    for (const other of ['', '   ', '<b>1001</b>', 'x'.repeat(65), -1, 1.5]) expect(orderNumber(other), String(other)).toBeUndefined();
  });

  it('places an order at its least advanced shipment, cancelled ones aside', () => {
    expect(orderStage([{ stage: 'delivered', stageAt: '2030-01-05T00:00:00.000Z' }, { stage: 'shipped', stageAt: '2030-01-03T00:00:00.000Z' }]))
      .toEqual({ stage: 'shipped', stageAt: '2030-01-03T00:00:00.000Z' });
    expect(orderStage([{ stage: 'shipped', stageAt: '2030-01-03T00:00:00.000Z' }, { stage: 'shipped', stageAt: '2030-01-04T00:00:00.000Z' }]))
      .toEqual({ stage: 'shipped', stageAt: '2030-01-04T00:00:00.000Z' });
    expect(orderStage([{ stage: 'shipped', stageAt: '2030-01-03T00:00:00.000Z' }, { stage: 'shipped' }])).toEqual({ stage: 'shipped' });
    expect(orderStage([{ stage: 'cancelled' }, { stage: 'delivered' }, {}])).toEqual({ stage: 'delivered' });
    expect(orderStage([{ stage: 'cancelled' }, {}])).toEqual({ stage: 'cancelled' });
    expect(orderStage([{}])).toEqual({});
  });

  it('reads status codes however a platform writes them', () => {
    const stage = stageCodes({ shipped: ['InTransit'], delivered: ['DELIVERED'] });
    expect([stage('in transit'), stage('IN_TRANSIT'), stage('delivered'), stage('Returned'), stage(undefined)]).toEqual(['shipped', 'shipped', 'delivered', undefined, undefined]);
  });

  it('gives an order only with something known of it', () => {
    expect(shopOrder({})).toBeUndefined();
    expect(shopOrder({ number: '', placedAt: 'soon' })).toBeUndefined();
    expect(shopOrder({ stageAt: '2030-01-02T09:30:00Z' })).toBeUndefined();
    expect(shopOrder({ number: '1001', stage: 'ordered', stageAt: '2030-01-02T09:30:00Z' })).toEqual({ number: '1001', stage: 'ordered', stageAt: '2030-01-02T09:30:00.000Z' });
  });
});
