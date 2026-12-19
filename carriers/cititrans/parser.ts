/**
 * Cititrans's tracking page on cititrans.com. It posts a list of numbers to `/proxy-api/track/batchQueryCommonTracks`,
 * which answers `{code, message, datas}` with one entry per number: the `number`, a `status` of FOUND or EMPTY, and the
 * `track`. A track of type 1 lists the consignment's rows in `data` (`occurrenceDate`, `occurrenceTime`, `namee`,
 * `name`, `descen`, `desc`), or one list of rows per carton (`commonNos` and `fbxBoxTrailDTOList`). Types 2 and 3 are
 * freight tables: a column per step (`data.data.trail01` to `trail7`), each a list of rows (`statuse`, `statusc`,
 * `dealData`, `addressDec`). The page shows EMPTY as no tracking.
 */
import { IndeterminateError, InvalidInputError, NoHistoryError, NotFoundError, SchemaError } from '../../core/errors/index.js';
import type { CarrierEvent, CarrierResult } from '../../core/result/index.js';
import { leadingScan } from '../../core/result/unstaged.js';
import { classifyWording, languageStageStatus, type Stage } from '../../core/status/index.js';
import type { CarrierStatusMap } from '../../core/status/statusMap.js';
import { clean } from '../../core/transport/text.js';
import { isRecord } from '../../core/types.js';

export const PROVIDER = 'Cititrans';
export const CITITRANS_MAX_BYTES = 512 * 1024;
const MAX_ROWS = 300;
const MAX_CARTONS = 200;
// The page takes numbers separated by commas or line breaks; taken here as one number of 5 to 40 letters, digits and
// hyphens with a digit.
const NUMBER = /^(?=[A-Z-]*\d)[A-Z0-9-]{5,40}$/;
// "2026-03-02 05:40:00", or with a T, without seconds or with a fraction.
const WALL_CLOCK = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?$/;
// The freight tables' columns, in the page's order: order, pickup, warehouse, booking, sailing or Hong Kong, trunk
// line, customs, distribution centre and delivery.
const COLUMNS = ['trail01', 'trail02', 'trail1', 'trail2', 'trail3', 'trail4', 'trail5', 'trail6', 'trail7'];
// No wording of Cititrans's own has been seen: rows take the shared wording rules alone.
const STATUS_MAP: CarrierStatusMap = { stage: () => undefined, gaps: [] };

type Row = { event: CarrierEvent; index: number };

const text = (value: unknown, max: number) => (typeof value === 'string' || typeof value === 'number' ? clean(String(value), max) : '');
const squeeze = (value: string) => value.toUpperCase().replace(/\s+/gu, '');
const pad = (value: string) => value.padStart(2, '0');

/** A Cititrans number, upper case and without spaces. */
export function normalizeCititransNumber(raw: string): string {
  const number = typeof raw === 'string' && raw.length <= 64 ? squeeze(raw) : '';
  if (!NUMBER.test(number)) throw new InvalidInputError(PROVIDER, `${PROVIDER} numbers are 5 to 40 letters, digits and hyphens`);
  return number;
}

/** A row's wall clock. The rows give no zone and are written in China and the countries the freight goes to. */
function wallClock(value: string): string {
  const match = WALL_CLOCK.exec(value);
  const local = match ? `${match[1]}-${pad(match[2]!)}-${pad(match[3]!)}T${pad(match[4]!)}:${match[5]}:${match[6] ?? '00'}` : '';
  const at = Date.parse(`${local}Z`);
  if (!match || Number.isNaN(at) || new Date(at).toISOString().slice(0, 19) !== local) {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid row time`);
  }
  return local;
}

function listOf(value: unknown, max: number): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) throw new SchemaError(PROVIDER, `${PROVIDER} returned invalid rows`);
  return value;
}

function event(local_time: string, description: string, location = ''): CarrierEvent {
  const worded = classifyWording(description, 'in_transit');
  return { local_time, description, ...(location ? { location } : {}),
    ...(worded.source === 'none' ? {} : { stage: worded.stage, stage_source: worded.source }) };
}

/** A consignment row as the page draws it: the step, then its note in brackets. English first, else Chinese. */
function consignmentRow(row: unknown): CarrierEvent | null {
  if (!isRecord(row)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid row`);
  const name = text(row.namee, 300) || text(row.name, 300);
  const note = text(row.descen, 300) || text(row.desc, 300);
  const description = name && note ? `${name} (${note})` : name || note;
  if (!description) return null;
  return event(wallClock([text(row.occurrenceDate, 20), text(row.occurrenceTime, 20)].filter(Boolean).join(' ')), description);
}

/** A freight table's row: the step, its time and its place. English first, else Chinese. */
function tableRow(row: unknown): CarrierEvent | null {
  if (!isRecord(row)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid row`);
  const description = text(row.statuse, 300) || text(row.statusc, 300);
  if (!description) return null;
  return event(wallClock(text(row.dealData, 40)), description, text(row.addressDec, 200));
}

/**
 * The track's rows, newest first, in groups that move on their own: one per carton, else one for the consignment or
 * its table.
 */
function groupsOf(track: Record<string, unknown>): CarrierEvent[][] {
  const read = (rows: unknown[], reader: (row: unknown) => CarrierEvent | null) =>
    newestFirst(rows.map(reader).filter((row): row is CarrierEvent => row !== null));
  if (track.trackType === 1) {
    const entries = listOf(track.data, MAX_CARTONS).map((entry) => {
      if (!isRecord(entry)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid row`);
      return entry;
    });
    const cartons = entries.filter((entry) => text(entry.commonNos, 64) && listOf(entry.fbxBoxTrailDTOList, MAX_ROWS).length);
    // The page draws the cartons alone when the consignment has some, else every row, a carton's rows in its place.
    if (cartons.length) return cartons.map((carton) => read(listOf(carton.fbxBoxTrailDTOList, MAX_ROWS), consignmentRow));
    const rows = entries.flatMap((entry) => {
      const carton = listOf(entry.fbxBoxTrailDTOList, MAX_ROWS);
      return carton.length ? carton : [entry];
    });
    if (rows.length > MAX_ROWS) throw new SchemaError(PROVIDER, `${PROVIDER} returned invalid rows`);
    return [read(rows, consignmentRow)];
  }
  if (track.trackType === 2 || track.trackType === 3) {
    const table = isRecord(track.data) ? track.data.data : undefined;
    if (table !== undefined && table !== null && !isRecord(table)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid table`);
    return [merge(COLUMNS.map((column) => {
      const cell = table?.[column];
      if (cell !== undefined && cell !== null && !isRecord(cell)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid table`);
      return read(listOf(cell?.trails, MAX_ROWS), tableRow);
    }))];
  }
  throw new SchemaError(PROVIDER, `${PROVIDER} returned a track of an unknown type`);
}

/** A list newest first: one given oldest first is turned, so rows of one minute keep their order. */
function newestFirst(events: CarrierEvent[]): CarrierEvent[] {
  const first = events[0]?.local_time ?? '';
  const last = events.at(-1)?.local_time ?? '';
  return first < last ? [...events].reverse() : events;
}

/** Lists given newest first, as one: rows of one clock keep the lists' order, and a row they share is kept once. */
function merge(lists: readonly CarrierEvent[][]): CarrierEvent[] {
  const seen = new Set<string>();
  const kept: Row[] = [];
  for (const row of lists.flat()) {
    const key = JSON.stringify([row.local_time, row.description, row.location ?? '']);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ event: row, index: kept.length });
  }
  return kept.sort((a, b) => b.event.local_time!.localeCompare(a.event.local_time!) || a.index - b.index).map(({ event }) => event);
}

/** The scan whose stage the consignment is at: its cartons move apart, so it is delivered once every carton is. */
function currentScan(groups: readonly CarrierEvent[][]): CarrierEvent | undefined {
  const leads = groups.map((events) => leadingScan(events, STATUS_MAP))
    .filter((scan): scan is CarrierEvent => scan?.stage !== undefined);
  const open = leads.filter((scan) => scan.stage !== 'delivered');
  return merge([open.length ? open : leads])[0];
}

/** The service's reply for one number: the consignment's rows newest first, on their wall clocks. */
export function parseCititransReply(body: string, raw: string): CarrierResult {
  const number = normalizeCititransNumber(raw);
  let reply: unknown;
  try {
    reply = JSON.parse(body.replace(/^\s+/, ''));
  } catch {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned a reply that is not its tracking JSON`);
  }
  if (!isRecord(reply) || !('code' in reply)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid reply`);
  if (String(reply.code) !== '200') throw new IndeterminateError(PROVIDER, `${PROVIDER} did not complete the lookup`);
  if (!Array.isArray(reply.datas) || reply.datas.length > 20 || !reply.datas.every(isRecord)) {
    throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid reply`);
  }
  const entry = (reply.datas as Record<string, unknown>[]).find((item) => squeeze(text(item.number, 64)) === number);
  if (!entry) throw new IndeterminateError(PROVIDER, `${PROVIDER} answered for another number`);
  // FOUND and EMPTY are the service's answers; the page reads anything else as a failed lookup.
  if (entry.status === 'EMPTY') throw new NotFoundError(PROVIDER, `${PROVIDER} has no tracking under this number`);
  if (entry.status !== 'FOUND') throw new IndeterminateError(PROVIDER, `${PROVIDER} did not complete the lookup`);
  if (!isRecord(entry.track)) throw new SchemaError(PROVIDER, `${PROVIDER} returned an invalid track`);

  const groups = groupsOf(entry.track);
  const events = merge(groups);
  // The service found the number but holds no row for it yet.
  if (!events.length) throw new NoHistoryError(PROVIDER, undefined, { reason: 'listed' });
  const latest = events[0]!;
  const lead = currentScan(groups);
  const stage = lead?.stage as Stage | undefined;
  return {
    status: stage ? languageStageStatus(stage) : 'unknown',
    ...(stage ? { current_stage: stage, current_stage_source: lead!.stage_source ?? 'carrier_map' } : {}),
    last_status_text: latest.description!,
    last_update: null,
    last_update_local: latest.local_time!,
    expected_delivery: null,
    ...(events.length > MAX_ROWS ? { history_truncated: true } : {}),
    events: events.slice(0, MAX_ROWS),
  };
}
