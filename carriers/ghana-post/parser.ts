import { DateTime } from 'luxon';
import { normalizeTrackingNumber } from '../../core/detection/index.js';
import { ChallengeError, IndeterminateError, InvalidInputError, NoHistoryError, NotFoundError, SchemaError } from '../../core/errors/index.js';
import type { CarrierEvent, CarrierResult } from '../../core/result/index.js';
import { leadingScan } from '../../core/result/unstaged.js';
import { languageStageStatus, type Stage } from '../../core/status/index.js';
import { isoTime } from '../../core/time/index.js';
import { clean } from '../../core/transport/text.js';
import { isRecord } from '../../core/types.js';
import { ghanaPostStage, statusMap } from './status.js';

export const PROVIDER = 'Ghana Post';
export const MAX_BYTES = 600_000;
const ZONE = 'Africa/Accra';
const MAX_ROWS = 300;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The local table writes "Thu, 5 Jan 2023: 02:20:00 PM", the foreign one "Mon, 9 Jan 2023 13:32:00".
const CLOCK = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) ([A-Z][a-z]{2}) (\d{4}):? (\d{1,2}):(\d{2}):(\d{2})(?: (AM|PM))?$/;
const CODE = /^([A-Z]{2}): /;
const COLLECTED = /\bCollecte?d By: (.+)$/i;

export function normalizeGhanaPostNumber(raw: string): string {
  const number = raw.length <= 80 && /^[A-Za-z0-9\s-]+$/.test(raw) ? normalizeTrackingNumber(raw) : '';
  if (!/^[A-Z0-9]{8,30}$/.test(number) || !/\d/.test(number)) throw new InvalidInputError(PROVIDER);
  return number;
}

function wallClock(raw: string): string {
  const match = CLOCK.exec(raw);
  const month = match ? MONTHS.indexOf(match[2]!) + 1 : 0;
  let hour = match ? +match[4]! : -1;
  if (match?.[7]) hour = hour < 1 || hour > 12 ? -1 : hour % 12 + (match[7] === 'PM' ? 12 : 0);
  const clock = match && month && hour >= 0 ? DateTime.fromObject({ year: +match[3]!, month, day: +match[1]!, hour,
    minute: +match[5]!, second: +match[6]! }, { zone: 'UTC' }) : null;
  if (!clock?.isValid) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid scan clock`);
  return clock.toFormat("yyyy-MM-dd'T'HH:mm:ss");
}

interface Row { wall: string; index: number; event: CarrierEvent & { description: string }; signer?: string }

/**
 * A table's rows. The local table's clocks are Ghana's, which keeps UTC all year. The foreign
 * table's rows open with an event code and keep their wall clocks: the page gives no zone for
 * them, and they are written where the parcel was abroad.
 */
function rowsOf(rows: unknown, foreign: boolean, offset: number): Row[] {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid history`);
  return rows.map((row: unknown, index) => {
    if (!isRecord(row) || typeof row.clock !== 'string' || typeof row.location !== 'string' || typeof row.statement !== 'string'
      || row.location.length > 200 || row.statement.length > 1000) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid row`);
    const wall = wallClock(row.clock), description = clean(row.statement, 1000), location = clean(row.location, 200);
    if (!description) throw new SchemaError(PROVIDER, `${PROVIDER} returned a row without a statement`);
    const code = foreign ? CODE.exec(description)?.[1] ?? null : null;
    const stage = ghanaPostStage(code, description);
    const time = foreign ? null : isoTime(wall, ZONE);
    if (!foreign && !time) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid scan clock`);
    const signer = stage === 'delivered' ? COLLECTED.exec(description)?.[1] : undefined;
    return { wall, index: offset + index, ...(signer ? { signer: clean(signer, 120) } : {}), event: {
      ...(time ? { time: time.iso } : { local_time: wall }), description, ...(location ? { location } : {}),
      ...(code ? { provider_code: code } : {}), ...(stage ? { stage, stage_source: 'carrier_map' as const } : {}),
    } };
  });
}

/**
 * The projection of the page the tracker's form returns: `history` with the number the local
 * table names and both tables' rows, or the page's own outcome. Only the explicit notice that no
 * record exists is a missing parcel.
 */
export function parseGhanaPost(data: unknown, raw: string): CarrierResult {
  const number = normalizeGhanaPostNumber(raw);
  if (!isRecord(data)) throw new SchemaError(PROVIDER, `${PROVIDER} returned invalid tracking data`);
  if (data.kind === 'not_found') throw new NotFoundError(PROVIDER, `${PROVIDER} has no record of this item`);
  if (data.kind === 'challenge') throw new ChallengeError(PROVIDER, `${PROVIDER} refused the reCAPTCHA answer`);
  if (data.kind === 'identity_mismatch') throw new IndeterminateError(PROVIDER, `${PROVIDER} answered for another item`);
  if (data.kind === 'unconfirmed') throw new IndeterminateError(PROVIDER, `${PROVIDER} did not return a tracking result`);
  if (data.kind !== 'history' || (data.number !== null && data.number !== number)) throw new SchemaError(PROVIDER);
  const local = rowsOf(data.local, false, 0);
  const rows = [...local, ...rowsOf(data.foreign, true, local.length)];
  const seen = new Set<string>();
  // Newest first by wall clock: the two tables are separate legs, and only Ghana's states its zone.
  const read = rows.sort((left, right) => (left.wall < right.wall ? 1 : left.wall > right.wall ? -1 : left.index - right.index))
    .filter((row) => { const key = JSON.stringify(row.event); return !seen.has(key) && !!seen.add(key); });
  if (!read.length) throw new NoHistoryError(PROVIDER, `${PROVIDER} lists the item without a row`, { reason: 'listed' });
  const events = read.map((row) => row.event);
  const latest = events[0]!, staged = leadingScan(events, statusMap), stage = staged?.stage as Stage | undefined;
  const signer = stage === 'delivered' ? read.find((row) => row.event === staged)?.signer : undefined;
  return {
    status: stage ? languageStageStatus(stage) : 'unknown',
    ...(stage ? { current_stage: stage, current_stage_source: staged!.stage_source } : {}),
    last_status_text: latest.description,
    last_update: latest.time ?? null,
    ...(latest.local_time ? { last_update_local: latest.local_time } : {}),
    expected_delivery: null,
    ...(signer ? { signed_by: signer } : {}),
    events,
  };
}
