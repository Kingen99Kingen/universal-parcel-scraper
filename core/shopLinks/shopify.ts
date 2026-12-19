/**
 * Shopify's order pages. A Shopify shop's order and shipping emails link the order's page on the shop's own domain,
 * `<shop>/<shop id>/orders/<order token>/authenticate?key=…` ("View your order"). That address signs the visitor in to
 * the one order (Shopify calls it soft authentication) and lands on the customer account's page,
 * `shopify.com/<shop id>/account/orders/<order token>`, or the shop's own `account.` host. The page draws itself with
 * scripts; what it shows comes from the customer account API: `oauth/token?resource_id=<order token>` gives an hour's
 * token for the session's cookie, and the API's `order.fulfillments` names each shipment's tracking number, carrier and
 * carrier link once the shop ships.
 *
 * Shopify lets the email's link show the whole order without signing in for three weeks in one browser, or two weeks
 * in at most five; after that the API refuses the tracking fields. So the visit's cookies are the resolution's
 * `session`, given back to the next resolution of the same link, which then asks as the same browser and never spends
 * another of the five. Of the order, only its number, when it was placed, whether it was cancelled and how far its
 * shipments have gone are read beside their tracking numbers and carriers (Order and Fulfillment,
 * https://shopify.dev/docs/api/customer/latest/objects/Order).
 */
import { CARRIER_CATALOG, type CarrierId } from '#catalog';
import { carrierIdFromName } from '../catalog/hints.js';
import { normalizeTrackingNumber } from '../detection/normalize.js';
import { orderStage, shopOrder, stageCodes, zonedInstant } from './order.js';
import { carrierLinkParcel, linkParcel } from './parcel.js';
import { boundedText } from './request.js';
import type {
  ShopLinkFailure, ShopLinkParcel, ShopLinkResolution, ShopLinkResolveOptions, ShopOrder, ShopOrderStage, ShopTrackingLink,
} from './types.js';

const SHOPIFY = 'shopify.com';
/** The order's page on the shop's domain, as the emails link it: `/<shop id>/orders/<token>[/authenticate]`. */
const SHOP_ORDER = /^\/(\d{5,15})\/orders\/([0-9a-f]{32})(?:\/authenticate)?\/?$/i;
/** The order's page in the customer account, on shopify.com: `/<shop id>/account/orders/<token>[/authenticate]`. */
const ACCOUNT_ORDER = /^\/(\d{5,15})\/account\/orders\/([0-9a-f]{32})(?:\/authenticate)?\/?$/i;
/** Where a visit lands: the account's order page, the account's own path before it. */
const LANDED = /^(.*)\/orders\/([0-9a-f]{32})\/?$/i;
/** The redirects a visit takes: the shop's domain, the account, Shopify's sign-in check and back. */
const MOST_HOPS = 8;
/** A session is a few cookies; one grown larger than this keeps only Shopify's own. */
const MOST_SESSION = 4096;
/** An answer is a few kilobytes; the account's page, never read, a few hundred. */
const MOST_BYTES = 256 * 1024;

/**
 * The fields the order's page reads for its shipments, without their items, events or addresses, and the order's
 * number, date and progress. A `plain` query leaves the order's own fields out, for an API that refuses one of them.
 */
const fulfillments = (plain: boolean) => `query OrderFulfillments($orderId: ID!) {
  order(id: $orderId) {${plain ? '' : `
    name processedAt cancelledAt fulfillmentStatus`}
    fulfillments(first: 20, sortKey: CREATED_AT, reverse: true, query: "NOT status:CANCELLED") {
      edges { node { status${plain ? '' : ' latestShipmentStatus isPickedUp'} trackingInformation { number company url } } }
    }
  }
}`;

/** A shipment's latest status (FulfillmentEventStatus) by the stage the order's page shows; none is `shipped`. */
const shipmentStageOf = stageCodes({
  preparing: ['LABEL_PURCHASED', 'LABEL_PRINTED'],
  shipped: ['CONFIRMED', 'CARRIER_PICKED_UP', 'IN_TRANSIT', 'DELAYED', 'ATTEMPTED_DELIVERY', 'FAILURE'],
  out_for_delivery: ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'],
  delivered: ['DELIVERED', 'PICKED_UP'],
});

/** An order's fulfillment status (OrderFulfillmentStatus) by the stage of what it has not shipped yet. */
const unshippedStageOf = stageCodes({
  ordered: ['UNFULFILLED', 'OPEN', 'ON_HOLD', 'SCHEDULED'],
  preparing: ['IN_PROGRESS', 'PENDING_FULFILLMENT', 'PARTIALLY_FULFILLED'],
});

/** Two-letter country domains that sell names one level down (`shop.co.uk`), for telling a shop's own hosts. */
const SECOND_LEVEL = /^(?:co|com|net|org|ac|gov|edu|ltd|plc|ne|or|go)$/;

/** The shop's domain without its hosts' prefixes: `ch.example.com` is `example.com`, `shop.example.co.uk` `example.co.uk`. */
function site(host: string): string {
  const labels = host.toLowerCase().split('.');
  const keep = labels.length > 2 && labels.at(-1)!.length === 2 && SECOND_LEVEL.test(labels.at(-2)!) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/** The shop's name its domain gives (`example-shop` for `www.example-shop.it`), as a wait names the shop it waits for. */
function shopName(host: string): string | undefined {
  const name = site(host).split('.')[0];
  return name && /^[a-z\d][a-z\d-]{0,79}$/.test(name) ? name : undefined;
}

/** A Shopify order page's link, read without fetching it. */
export function shopifyLink(url: URL): ShopTrackingLink | undefined {
  if (url.protocol !== 'https:') return undefined;
  const host = url.hostname.toLowerCase();
  if (host === SHOPIFY || host === `www.${SHOPIFY}`) return ACCOUNT_ORDER.test(url.pathname) ? { platform: 'shopify', url: url.href } : undefined;
  if (!SHOP_ORDER.test(url.pathname)) return undefined;
  const shop = shopName(host);
  return { platform: 'shopify', url: url.href, ...(shop ? { shop } : {}) };
}

interface Session {
  /** The customer account's address the order's page sits under: `https://shopify.com/<shop id>/account`. */
  account?: string;
  /** The cookies the visit was given, as a browser keeps them: by domain, path and name. */
  cookies: [domain: string, path: string, name: string, value: string][];
}

function readSession(raw: string | undefined): Session {
  if (!raw || raw.length > MOST_SESSION) return { cookies: [] };
  try {
    const value = JSON.parse(raw) as Partial<Session> | null;
    const cookies = Array.isArray(value?.cookies)
      ? value.cookies.filter((cookie): cookie is Session['cookies'][number] => Array.isArray(cookie) && cookie.length === 4 && cookie.every((part) => typeof part === 'string'))
      : [];
    const account = typeof value?.account === 'string' && /^https:\/\/[^/]+(?:\/[\w-]+)*$/.test(value.account) ? value.account : undefined;
    return { ...(account ? { account } : {}), cookies };
  } catch {
    return { cookies: [] };
  }
}

function writeSession(session: Session): string | undefined {
  if (!session.cookies.length) return undefined;
  const whole = JSON.stringify(session);
  if (whole.length <= MOST_SESSION) return whole;
  const own = JSON.stringify({ ...session, cookies: session.cookies.filter(([domain]) => domain === SHOPIFY) });
  return own.length <= MOST_SESSION ? own : undefined;
}

const pathMatches = (path: string, cookiePath: string) =>
  path === cookiePath || (path.startsWith(cookiePath) && (cookiePath.endsWith('/') || path[cookiePath.length] === '/'));

/** The cookies an address is sent: its host's and its parent domains', on its path, the most specific path first. */
function cookieHeader(session: Session, address: URL): string {
  const host = address.hostname.toLowerCase();
  return session.cookies
    .filter(([domain, path]) => (host === domain || host.endsWith(`.${domain}`)) && pathMatches(address.pathname, path))
    .sort((a, b) => b[1].length - a[1].length)
    .map(([, , name, value]) => `${name}=${value}`).join('; ');
}

/** Keeps what an answer's cookies set, and forgets those it ends. */
function keepCookies(session: Session, response: Response, address: URL): void {
  const host = address.hostname.toLowerCase();
  const set = (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  for (const line of set) {
    const [pair = '', ...attributes] = line.split(';').map((part) => part.trim());
    const at = pair.indexOf('=');
    if (at <= 0) continue;
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    const attribute = (key: string) => attributes.find((part) => part.toLowerCase().startsWith(`${key}=`))?.slice(key.length + 1).trim();
    const declared = attribute('domain')?.replace(/^\./, '').toLowerCase();
    const domain = declared && (host === declared || host.endsWith(`.${declared}`)) ? declared : host;
    const given = attribute('path');
    const path = given?.startsWith('/') ? given : address.pathname.replace(/\/[^/]*$/, '') || '/';
    const ended = !value || /^(?:0|-\d+)$/.test(attribute('max-age') ?? '');
    session.cookies = session.cookies.filter(([d, p, n]) => d !== domain || p !== path || n !== name);
    if (!ended) session.cookies.push([domain, path, name, value]);
  }
}

function failure(status: number): ShopLinkFailure {
  if (status === 404 || status === 410) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'refused';
  return 'unavailable';
}

interface TrackingInformation {
  number?: unknown;
  company?: unknown;
  url?: unknown;
}

/** The catalog carrier a Shopify carrier name names, if one only. */
function namedCarrier(company: unknown): CarrierId | undefined {
  const id = typeof company === 'string' && company.trim() ? carrierIdFromName(company.trim()) : undefined;
  return id && id in CARRIER_CATALOG && id !== 'unknown' ? id as CarrierId : undefined;
}

/**
 * The parcel one shipment's tracking makes: the carrier's own link, when it carries the same number, names the
 * carrier; else the carrier name the shop chose, unless the number's shape is surely another's; else the shape.
 */
export function shopifyParcel(tracking: TrackingInformation): ShopLinkParcel | undefined {
  if (typeof tracking.number !== 'string' || !tracking.number.trim()) return undefined;
  const number = tracking.number.trim();
  if (typeof tracking.url === 'string') {
    try {
      const fromLink = carrierLinkParcel(new URL(tracking.url));
      if (fromLink && fromLink.carrier !== 'unknown' && normalizeTrackingNumber(fromLink.trackingNumber) === normalizeTrackingNumber(number)) {
        return { ...fromLink, trackingNumber: number, confidence: 'high' };
      }
    } catch {
      // Not an address: the number and the carrier's name decide.
    }
  }
  return linkParcel(number, namedCarrier(tracking.company));
}

interface ShopifyOrder {
  name?: unknown;
  processedAt?: unknown;
  cancelledAt?: unknown;
  fulfillmentStatus?: unknown;
  fulfillments?: { edges?: unknown };
}

interface FulfillmentNode {
  latestShipmentStatus?: unknown;
  isPickedUp?: unknown;
  trackingInformation?: unknown;
}

interface GraphqlError {
  path?: unknown;
  extensions?: { code?: unknown };
}

/** The fields the order's own query asks beyond the plain one. */
const ORDER_FIELDS = new Set(['name', 'processedAt', 'cancelledAt', 'fulfillmentStatus', 'latestShipmentStatus', 'isPickedUp']);

/**
 * Whether the API refused what the order's own fields add: the whole query, as one asking a field it lacks is refused
 * with errors and no data, or one of those fields. The shipments are then asked for again without them.
 */
export function refusedOrderFields(reply: unknown): boolean {
  const answer = reply as { data?: unknown; errors?: unknown } | null;
  if (!answer || typeof answer !== 'object' || !Array.isArray(answer.errors) || !answer.errors.length) return false;
  const errors = answer.errors as (GraphqlError | null)[];
  if (errors.some((error) => ORDER_FIELDS.has(Array.isArray(error?.path) ? String(error.path.at(-1)) : ''))) return true;
  const codes = errors.map((error) => error?.extensions?.code);
  return answer.data == null && !codes.some((code) => code === 'THROTTLED' || code === 'ACCESS_DENIED' || code === 'UNAUTHENTICATED');
}

/** A shipment's stage: delivered once picked up, else as its latest status says, else on its way. */
function shipmentStage(node: FulfillmentNode): ShopOrderStage {
  return node.isPickedUp === true ? 'delivered' : shipmentStageOf(node.latestShipmentStatus) ?? 'shipped';
}

/** What the customer account API answers of an order: its parcels, none before the shop ships, and the order. */
export interface ShopifyReading {
  parcels: ShopLinkParcel[];
  order?: ShopOrder;
}

/**
 * The parcels and the order of the customer account API's answer, or why it names none. Each parcel has its shipment's
 * stage where the answer gives the order's own fields; the order has its number, the time it was placed, and its stage:
 * cancelled, else that of its least advanced part, shipped or not.
 */
export function shopifyReply(reply: unknown): ShopifyReading | ShopLinkFailure {
  const answer = reply as { data?: { order?: ShopifyOrder | null }; errors?: unknown } | null;
  const errors = Array.isArray(answer?.errors) ? answer.errors as (GraphqlError | null)[] : [];
  const codes = new Set(errors.map((error) => error?.extensions?.code));
  if (codes.has('THROTTLED')) return 'rate_limited';
  // The link's three weeks are over, or it never opened the order: the API shows the order without its tracking.
  if (codes.has('ACCESS_DENIED') || codes.has('UNAUTHENTICATED')) return 'not_found';
  const order = answer?.data?.order;
  if (order === null) return 'not_found';
  const edges = order?.fulfillments?.edges;
  if (!order || !Array.isArray(edges)) return 'unavailable';
  // The plain query, asked again after a refusal, gives no shipment's status: a parcel's stage is then unsaid.
  const statuses = 'fulfillmentStatus' in order;
  const parcels: ShopLinkParcel[] = [];
  const shipped: { stage: ShopOrderStage }[] = [];
  const seen = new Set<string>();
  for (const edge of edges as ({ node?: FulfillmentNode | null } | null)[]) {
    const node = edge?.node;
    if (!node) continue;
    const stage = statuses ? shipmentStage(node) : undefined;
    if (stage) shipped.push({ stage });
    const trackings = node.trackingInformation;
    for (const tracking of Array.isArray(trackings) ? trackings as TrackingInformation[] : []) {
      const parcel = tracking && shopifyParcel(tracking);
      const key = parcel && normalizeTrackingNumber(parcel.trackingNumber);
      if (parcel && key && !seen.has(key)) {
        seen.add(key);
        parcels.push(stage ? { ...parcel, stage } : parcel);
      }
    }
  }
  const placedAt = zonedInstant(order.processedAt);
  const cancelledAt = zonedInstant(order.cancelledAt);
  // What the shop has not shipped yet stands where the order's fulfillment status says.
  const unshipped = unshippedStageOf(order.fulfillmentStatus);
  const progress = cancelledAt ? { stage: 'cancelled' as const, stageAt: cancelledAt }
    : orderStage([...shipped, ...(unshipped ? [{ stage: unshipped }] : [])]);
  const read = shopOrder({ number: order.name, placedAt, ...progress, ...(progress.stage === 'ordered' ? { stageAt: placedAt } : {}) });
  return { parcels, ...(read ? { order: read } : {}) };
}

/**
 * The parcels a Shopify order page names. With `options.session`, the earlier visit's cookies, it asks as the same
 * browser and visits the link again only when its token is refused; the answer gives the session back, updated.
 */
export async function resolveShopifyLink(link: ShopTrackingLink, options: ShopLinkResolveOptions = {}): Promise<ShopLinkResolution> {
  const base = { platform: 'shopify' as const, ...(link.shop ? { shop: link.shop } : {}) };
  const url = new URL(link.url);
  const path = SHOP_ORDER.exec(url.pathname) ?? ACCOUNT_ORDER.exec(url.pathname);
  if (!shopifyLink(url) || !path) return { ...base, status: 'unresolved', reason: 'unsupported' };
  const token = path[2]!.toLowerCase();
  const session = readSession(options.session);
  const fetcher = options.fetcher ?? fetch;
  const deadline = Date.now() + (options.timeoutMs ?? 10_000);
  const signal = () => AbortSignal.any([AbortSignal.timeout(Math.max(1, deadline - Date.now())), ...(options.signal ? [options.signal] : [])]);
  const agent: Record<string, string> = options.userAgent ? { 'User-Agent': options.userAgent } : {};
  const ask = async (address: URL, init: { method?: string; headers: Record<string, string>; body?: string }) => {
    const cookie = cookieHeader(session, address);
    const headers: Record<string, string> = { ...agent, ...init.headers, ...(cookie ? { Cookie: cookie } : {}) };
    const response = await fetcher(address.href, {
      ...init, headers, signal: signal(), redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    keepCookies(session, response, address);
    return response;
  };
  const done = (resolution: ShopLinkResolution): ShopLinkResolution => {
    const kept = writeSession(session);
    return kept ? { ...resolution, session: kept } : resolution;
  };
  const unresolved = (reason: ShopLinkFailure) => done({ ...base, status: 'unresolved', reason });
  /** Opens the link as a browser does, through Shopify's sign-in check, to the account's page of the order. */
  const visit = async (): Promise<{ account: string } | { reason: ShopLinkFailure }> => {
    const own = site(url.hostname);
    let at = url;
    for (let hops = 0; hops < MOST_HOPS; hops++) {
      const response = await ask(at, { headers: { Accept: 'text/html' } });
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        at = new URL(location, at);
        const host = at.hostname.toLowerCase();
        // Only the shop's own hosts and Shopify's: a redirect elsewhere is no order page.
        if (at.protocol !== 'https:' || (host !== SHOPIFY && site(host) !== own)) return { reason: 'unsupported' };
        continue;
      }
      if (!response.ok) return { reason: failure(response.status) };
      const landed = LANDED.exec(at.pathname);
      // A sign-in page in the order's place: the link no longer opens it.
      return landed && landed[2]!.toLowerCase() === token ? { account: `${at.origin}${landed[1]}` } : { reason: 'not_found' };
    }
    return { reason: 'unavailable' };
  };
  /** The account's hour-long token for the order, or the status that refused it. */
  const accessToken = async (account: string): Promise<string | number> => {
    const response = await ask(new URL(`${account}/oauth/token?resource_id=${token}`), { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return response.status;
    }
    const value = (JSON.parse(await boundedText(response, MOST_BYTES)) as { access_token?: unknown } | null)?.access_token;
    return typeof value === 'string' && value ? value : 401;
  };
  try {
    let account = session.account;
    let access = account && session.cookies.length ? await accessToken(account) : 401;
    if (typeof access === 'number') {
      const visited = await visit();
      if ('reason' in visited) return unresolved(visited.reason);
      account = session.account = visited.account;
      access = await accessToken(account);
      if (typeof access === 'number') return unresolved(access >= 300 && access < 400 ? 'not_found' : failure(access));
    }
    const query = async (plain: boolean): Promise<{ reply: unknown } | { failed: ShopLinkFailure }> => {
      const response = await ask(new URL(`${account}/customer/api/unstable/graphql?operation=OrderFulfillments`), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: access, 'X-Shopify-Resource-Context': token },
        body: JSON.stringify({ operationName: 'OrderFulfillments', query: fulfillments(plain), variables: { orderId: `gid://shopify/Order/${token}` } }),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        // A query the API cannot read may be refused with 400 rather than with errors.
        return !plain && response.status === 400 ? query(true) : { failed: failure(response.status) };
      }
      const reply: unknown = JSON.parse(await boundedText(response, MOST_BYTES));
      return !plain && refusedOrderFields(reply) ? query(true) : { reply };
    };
    const answer = await query(false);
    const reading = 'failed' in answer ? answer.failed : shopifyReply(answer.reply);
    if (typeof reading === 'string') return unresolved(reading);
    const order = reading.order ? { order: reading.order } : {};
    // An order the shop has not shipped yet has no shipment, or one without tracking.
    return reading.parcels.length
      ? done({ ...base, status: 'resolved', parcels: reading.parcels, ...order })
      : done({ ...base, status: 'unresolved', reason: 'no_tracking_yet', ...order });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return unresolved('unavailable');
  }
}
