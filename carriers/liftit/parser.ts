/**
 * Liftit's tracker. The tracking page at lms-tracking.liftit.co asks
 * `orders-domain.liftit.co/api/v2/tracking?uuid=<code>&validate_parameters=view_pod_in_web_tracking`.
 * A found reply is the order itself: its code (`uuid`), its status (`current_status.codename`), the
 * statuses it went through, newest first, each a `codename` and a `timestamp` (`status_history`), the
 * delivery promise (`start_delivery_promise_datetime`, `end_delivery_promise_datetime`), the shop's
 * order number and logo, and its trips (`events`) with their vehicle, positions and proof of delivery.
 * An unknown code gets HTTP 404, code 104 and error 1010102, "No entries were found".
 *
 * The page shows each time with moment on the viewer's clock, so a time without an offset is a wall
 * clock in no stated zone.
 */
import { DateTime } from 'luxon';
import { IndeterminateError, InvalidInputError, NoHistoryError, SchemaError } from '../../core/errors/index.js';
import type { CarrierEvent, CarrierResult } from '../../core/result/index.js';
import { leadingScan } from '../../core/result/unstaged.js';
import { windowEstimate } from '../../core/result/window.js';
import { languageStageStatus, type Stage } from '../../core/status/index.js';
import { isRecord } from '../../core/types.js';
import { liftitLabel, liftitStage, statusMap } from './status.js';

export const PROVIDER = 'Liftit';
export const LIFTIT_MAX_BYTES = 512 * 1024;
const MAX_EVENTS = 200;
// Task and order codes are a T or O, hexadecimal digits and an L; the page sends any other code alike.
// 4 to 40 letters and digits, with a digit.
const NUMBER = /^(?=[A-Z]*\d)[A-Z0-9]{4,40}$/;
const CODENAME = /^[a-z][a-z0-9_]{0,39}$/;
// An ISO time, with or without seconds, fractions and an offset.
const CLOCK = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;
// The answer to a code the tracker does not hold.
const NOT_FOUND = { code: 104, error: 1010102 };
// Statuses after which the order has ended, and its delivery promise no longer stands.
const ENDED: ReadonlySet<string> = new Set(['finished', 'cancelled', 'returned']);

/** A Liftit task or order code, upper case and without spaces. */
export function normalizeLiftitNumber(raw: string): string {
  const number = typeof raw === 'string' && raw.length <= 64 ? raw.toUpperCase().replace(/\s+/gu, '') : '';
  if (!NUMBER.test(number)) throw new InvalidInputError(PROVIDER, `${PROVIDER} codes are 4 to 40 letters and digits`);
  return number;
}

/** Whether an HTTP 404 body is the tracker's answer to a code it does not hold, rather than a missing route. */
export function isLiftitNotFound(body: string): boolean {
  let reply: unknown;
  try {
    reply = JSON.parse(body);
  } catch {
    return false;
  }
  return isRecord(reply) && reply.code === NOT_FOUND.code && Array.isArray(reply.details)
    && reply.details.some((detail) => isRecord(detail) && detail.error === NOT_FOUND.error);
}

/** A status time: an instant when the reply gives its offset, else its wall clock to the second. */
function readClock(value: unknown): { time: string } | { local_time: string } {
  const match = typeof value === 'string' && value.length <= 40 ? CLOCK.exec(value.trim()) : null;
  const wall = match ? `${match[1]}T${match[2]}${match[3] ?? ':00'}` : '';
  // Parsing in UTC checks the calendar digits only; Luxon rolls 24:00 over, so only a clock that reads back unchanged is kept.
  const parsed = DateTime.fromISO(wall, { zone: 'UTC' });
  if (!match || !parsed.isValid || parsed.toFormat("yyyy-MM-dd'T'HH:mm:ss") !== wall) {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid time`);
  }
  if (!match[4]) return { local_time: wall };
  const offset = match[4] === 'Z' ? 'Z' : match[4].replace(/^([+-]\d{2}):?(\d{2})$/, '$1:$2');
  const instant = DateTime.fromISO(`${wall}${offset}`, { setZone: true });
  if (!instant.isValid) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid time`);
  return { time: instant.toISO({ suppressMilliseconds: true }) };
}

function readStatus(entry: unknown): CarrierEvent {
  if (!isRecord(entry) || typeof entry.codename !== 'string' || !CODENAME.test(entry.codename)) {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid status`);
  }
  const stage = liftitStage(entry.codename);
  return { ...readClock(entry.timestamp), description: liftitLabel(entry.codename) ?? entry.codename, provider_code: entry.codename,
    ...(stage ? { stage, stage_source: 'carrier_map' } : {}) };
}

/**
 * Newest first: by instant when every status has one, by wall clock when none has, and otherwise in the
 * reply's order, which the page reads as newest first.
 */
function newestFirst(events: CarrierEvent[]): CarrierEvent[] {
  const key = events.every((event) => event.time) ? (event: CarrierEvent) => Date.parse(event.time!)
    : events.every((event) => event.local_time) ? (event: CarrierEvent) => Date.parse(`${event.local_time!}Z`) : null;
  return key ? [...events].sort((a, b) => key(b) - key(a)) : events;
}

/** The reply for one code: the order's statuses as events, newest first, and the parcel's stage from its current status. */
export function parseLiftitReply(body: string, raw: string): CarrierResult {
  const number = normalizeLiftitNumber(raw);
  let reply: unknown;
  try {
    reply = JSON.parse(body);
  } catch {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned a reply that is not JSON`);
  }
  if (!isRecord(reply) || typeof reply.uuid !== 'string') throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid order`);
  if (reply.uuid.replace(/\s+/gu, '').toUpperCase() !== number) throw new IndeterminateError(PROVIDER, `${PROVIDER} answered for another code`);
  const current = isRecord(reply.current_status) ? reply.current_status.codename : undefined;
  if (typeof current !== 'string' || !CODENAME.test(current)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid status`);
  if (!Array.isArray(reply.status_history)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid status history`);
  const events = newestFirst(reply.status_history.map(readStatus)).slice(0, MAX_EVENTS);
  if (!events.length) throw new NoHistoryError(PROVIDER, undefined, { reason: 'listed' });

  const latest = events[0]!;
  const stage = liftitStage(current) ?? (leadingScan(events, statusMap)?.stage as Stage | undefined);
  const deliveredAt = current === 'finished' ? events.find((event) => event.provider_code === 'finished')?.time : undefined;
  const estimate = ENDED.has(current) ? null : windowEstimate(reply.start_delivery_promise_datetime, reply.end_delivery_promise_datetime);
  return {
    status: stage ? languageStageStatus(stage) : 'unknown',
    ...(stage ? { current_stage: stage, current_stage_source: 'carrier_map' } : {}),
    provider_code: current,
    last_status_text: liftitLabel(current) ?? current,
    last_update: latest.time ?? null,
    ...(latest.time ? {} : { last_update_local: latest.local_time }),
    expected_delivery: estimate?.expected_delivery ?? null,
    ...(estimate?.expected_delivery_from ? { expected_delivery_from: estimate.expected_delivery_from } : {}),
    ...(deliveredAt ? { delivered_at: deliveredAt } : {}),
    events,
    ...(reply.status_history.length > MAX_EVENTS ? { history_truncated: true } : {}),
  };
}
