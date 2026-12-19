/** What a platform's reply says of the order: its number, when it was placed, and where the shop says it stands. */
import type { ShopOrder, ShopOrderStage } from './types.js';

/** A shop's order number is a few characters: `#1001`, `DE-2030-000123`. */
const ORDER_NUMBER = /^[\p{L}\p{N}#][\p{L}\p{N}#/._ -]{0,63}$/u;

/**
 * An ISO 8601 time with its zone, as an instant (`2030-01-02T09:30:00.000Z`). A time without a zone, or a calendar
 * date that does not exist (`2030-02-30`, which `Date.parse` rolls into March), is none: a shop's clock is not guessed.
 */
export function zonedInstant(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:?\d\d)$/i.exec(value.trim());
  if (!match) return undefined;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map((part) => Number(part ?? 0));
  const calendar = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  if (calendar.getUTCMonth() !== (month ?? 0) - 1 || calendar.getUTCDate() !== day || (hour ?? 0) > 23 || (minute ?? 0) > 59 || (second ?? 0) > 59) return undefined;
  const time = Date.parse(value.trim().replace(' ', 'T').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

/** An order number as the shop shows it, without the spaces around it. */
export function orderNumber(value: unknown): string | undefined {
  const number = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : typeof value === 'string' ? value.trim() : '';
  return ORDER_NUMBER.test(number) ? number : undefined;
}

/** The order of the fields given, without the absent ones; nothing when none is known. */
export function shopOrder(fields: { number?: unknown; placedAt?: unknown; stage?: ShopOrderStage; stageAt?: unknown }): ShopOrder | undefined {
  const number = orderNumber(fields.number);
  const placedAt = zonedInstant(fields.placedAt);
  const stageAt = fields.stage ? zonedInstant(fields.stageAt) : undefined;
  const order: ShopOrder = {
    ...(number ? { number } : {}), ...(placedAt ? { placedAt } : {}),
    ...(fields.stage ? { stage: fields.stage } : {}), ...(stageAt ? { stageAt } : {}),
  };
  return Object.keys(order).length ? order : undefined;
}

/** Stages from the earliest to the last; `cancelled` ends an order wherever it stood. */
const STAGES: ShopOrderStage[] = ['ordered', 'preparing', 'shipped', 'out_for_delivery', 'delivered'];

/** A platform's status code folded for lookup: `In transit`, `IN_TRANSIT` and `InTransit` are `intransit`. */
export function statusKey(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.replace(/[\s_-]+/g, '').toLowerCase() : undefined;
}

/** A platform's status codes by the stage each shows, read as `statusKey` folds them; a code not listed shows none. */
export function stageCodes(byStage: Partial<Record<ShopOrderStage, readonly string[]>>): (code: unknown) => ShopOrderStage | undefined {
  const table = new Map<string, ShopOrderStage>();
  for (const [stage, codes] of Object.entries(byStage) as [ShopOrderStage, readonly string[]][]) {
    for (const code of codes) table.set(statusKey(code)!, stage);
  }
  return (code) => table.get(statusKey(code) ?? '');
}

/**
 * Where an order of several shipments stands: the stage its least advanced shipment has reached, so that an order with
 * one parcel delivered and another on its way is still on its way, dated when the last of those reached it, if each
 * says. Shipments with no stage are left out, and cancelled ones too unless all are.
 */
export function orderStage(shipments: readonly { stage?: ShopOrderStage | undefined; stageAt?: string | undefined }[]): { stage?: ShopOrderStage; stageAt?: string } {
  const known = shipments.filter((shipment): shipment is { stage: ShopOrderStage; stageAt?: string } => shipment.stage !== undefined);
  const live = known.filter(({ stage }) => stage !== 'cancelled');
  const stage = live.length ? STAGES[Math.min(...live.map((shipment) => STAGES.indexOf(shipment.stage)))]! : known.length ? 'cancelled' : undefined;
  if (!stage) return {};
  const times = known.filter((shipment) => shipment.stage === stage).map(({ stageAt }) => stageAt);
  const stageAt = times.every((time) => time !== undefined) ? times.sort().at(-1) : undefined;
  return { stage, ...(stageAt ? { stageAt } : {}) };
}
