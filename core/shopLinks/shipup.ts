/**
 * Shipup's tracking pages. A shop's Shipup emails link `api.shipup.co/v1/notifications/tracking_link?notification_uuid=…`,
 * often behind SendGrid's click redirect on `links.shipup.co`, and its text messages `shp.ai/<code>`: both redirect to
 * the shop's tracking page, `<company>.shipup.co/?trackerUuid=…` (or `orderUuid`, `trackingNumber`, `orderNumber` with
 * `zipCode` or `customerEmail`), or the shop's own page with Shipup's script. The page starts that script with the
 * company's public key, `new ShipupJS.default('<key>')`, and the script asks
 * `api.shipup.co/v1/orders/tracking_page_order` with the key for what the page's query names (Shipup's script,
 * `cdn.shipup.co/latest_v2/shipup-js.js`). The reply lists the order's trackers: each one's number, Shipup's carrier
 * code (https://developers.shipup.co/reference/carrier-services-codes), its tracking link and its delivery status
 * (https://developers.shipup.co/reference/delivery-statuses); the order's fulfillments, each with its status
 * (https://developers.shipup.co/reference/fulfillment-statuses); and the order's number and date. A company's key is
 * kept by its page's host, read again when the API refuses it.
 */
import type { CarrierId } from '#catalog';
import { normalizeTrackingNumber } from '../detection/normalize.js';
import { orderStage, shopOrder, stageCodes, zonedInstant } from './order.js';
import { carrierFromName, codedCarrier, courierParcel } from './parcel.js';
import { HostCache, boundedText, deadlineSignal, requestHeaders, statusFailure, textMatch } from './request.js';
import type {
  ShopLinkFailure, ShopLinkParcel, ShopLinkResolution, ShopLinkResolveOptions, ShopOrder, ShopOrderStage, ShopTrackingLink,
} from './types.js';

const API = 'https://api.shipup.co';
const NOTIFICATION_PATH = /^\/v1\/notifications\/tracking_link\/?$/;
const SHORT_HOST = 'shp.ai';
const SHORT_PATH = /^\/[\w-]{4,32}\/?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Shipup's own hosts under `shipup.co`, which are no company's page. Unknown short links land on `404.shipup.co`. */
const NOT_COMPANIES = new Set(['api', 'app', 'links', 'www', 'cdn', 'assets', 'developers', 'help', 'status', '404']);
const KEY = /ShipupJS\.default\(\s*(["'])([\w-]{8,128})\1/;
/** The redirects from a notification or short link to the page: one, as Shipup answers them, and room for a second. */
const MOST_HOPS = 3;
/** A Shipup page is a few kilobytes, a shop's own page with the script a few hundred. */
const MOST_PAGE = 2 * 1024 * 1024;
/** An order's reply, its trackers' events included, is a few dozen kilobytes. */
const MOST_REPLY = 1024 * 1024;

const KEYS = new HostCache();

/**
 * Shipup's carrier codes whose carrier no other code shares. `gls` and `dpd_de`, Shipup's codes for GLS and DPD
 * abroad, `ctt` and the codes of carriers the catalog lacks are left to the number.
 */
const CARRIERS: Record<string, CarrierId> = {
  ups: 'ups', fedex: 'fedex', usps: 'usps', ontrac: 'ontrac', dhl: 'dhl-express', deutsche_post_dhl: 'dhl',
  deutsche_post: 'dhl', dhl_ecommerce: 'dhl-ecommerce', dhl_nl: 'dhl-ecommerce-nl', dhl_freight: 'dhl-freight',
  dpd: 'dpd-uk', dpd_fr: 'dpd-fr', dpd_at: 'dpd-at', dpd_poland: 'dpd-pl', dpd_pt: 'dpd-pt', gls_de: 'gls-de',
  gls_it: 'gls-it', gls_es: 'gls-es', gls_us: 'gls-us', colissimo: 'la-poste', colieco: 'la-poste',
  lettre_suivie: 'la-poste', chronopost: 'chronopost', colis_prive: 'colis-prive', mondial_relay: 'mondial-relay',
  relais_colis: 'relais-colis', hermes_uk: 'evri-uk', evri_international: 'evri', hermes_de: 'hermes-de',
  royal_mail: 'royal-mail', parcelforce: 'parcelforce', correos: 'correos-spain', correos_express: 'correos-express',
  seur: 'seur', mrw: 'mrw', tipsa: 'tipsa', envialia: 'envialia', bpost: 'bpost', bring: 'bring-posten',
  posten: 'bring-posten', postnord: 'postnord', post_nl: 'spring-gds', spring_gds: 'spring-gds',
  poste_italiane_ftp: 'poste-italiane', sda_ftp: 'poste-italiane', bartolini: 'brt', austrian_post: 'austrian-post',
  swiss_post: 'swiss-post', in_post: 'inpost', in_post_poland: 'inpost', in_post_spain: 'inpost', packeta: 'packeta',
  budbee: 'budbee', instabox: 'instabox', airmee: 'airmee', an_post: 'an-post', australia_post: 'australia-post',
  canada_post: 'canada-post', purolator: 'purolator', canpar: 'canpar', lso: 'lso', posti_finland: 'posti',
  matkahuolto: 'matkahuolto', helthjem: 'helthjem', amazon_shipping: 'amazon-shipping', tnt_express: 'tnt',
  tnt_it: 'tnt-it', yun_express: 'yunexpress', econt: 'econt', paack: 'paack', celeritas: 'celeritas',
  ciblex: 'ciblex', dachser: 'dachser', dsv: 'dsv', kuehne_nagel: 'kuehne-nagel', sending: 'sending',
  landmark: 'landmark-global', better_trucks: 'better-trucks',
};

const param = (url: URL, name: string) => url.searchParams.get(name)?.trim() || undefined;
const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** The company a `<company>.shipup.co` page is for. */
function company(url: URL): string | undefined {
  const host = url.hostname.toLowerCase();
  if (!host.endsWith('.shipup.co')) return undefined;
  const name = host.slice(0, -'.shipup.co'.length);
  return /^[a-z\d][a-z\d-]{0,62}$/.test(name) && !NOT_COMPANIES.has(name) ? name : undefined;
}

/** The query Shipup's script asks the API with for what a tracking page's query names, as the script builds it. */
export function shipupPageQuery(url: URL): URLSearchParams | undefined {
  const trackerUuid = param(url, 'trackerUuid');
  const trackingNumber = param(url, 'trackingNumber');
  if ((trackerUuid && UUID.test(trackerUuid)) || trackingNumber) {
    return new URLSearchParams({ ...(trackerUuid && UUID.test(trackerUuid) ? { tracker_uuid: trackerUuid } : {}), ...(trackingNumber ? { tracking_number: trackingNumber } : {}) });
  }
  const orderUuid = param(url, 'orderUuid');
  const orderNumber = param(url, 'orderNumber');
  const zip = param(url, 'zipCode');
  const email = param(url, 'customerEmail');
  if (!(orderUuid && UUID.test(orderUuid)) && !(orderNumber && (zip || email))) return undefined;
  return new URLSearchParams({
    ...(orderNumber ? { order_number: orderNumber } : {}), ...(zip ? { address_zip: zip } : {}), ...(email ? { email } : {}),
    ...(orderUuid && UUID.test(orderUuid) ? { order_uuid: orderUuid } : {}),
  });
}

/** Whether an address is one of Shipup's links that redirect to the tracking page: a notification's or a short link. */
function redirectsToPage(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (host === 'api.shipup.co' && NOTIFICATION_PATH.test(url.pathname) && UUID.test(param(url, 'notification_uuid') ?? ''))
    || (host === SHORT_HOST && SHORT_PATH.test(url.pathname));
}

/** A Shipup link, read without fetching it: a notification's link, a short link or a company's tracking page. */
export function shipupLink(url: URL): ShopTrackingLink | undefined {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  // Shipup's own hosts are asked over https, without the user name or port the link may carry.
  const address = `https://${url.hostname.toLowerCase()}${url.pathname}${url.search}`;
  if (redirectsToPage(url)) return { platform: 'shipup', url: address };
  const name = company(url);
  return name && shipupPageQuery(url) ? { platform: 'shipup', url: address, shop: name } : undefined;
}

interface Resource {
  id?: unknown;
  type?: unknown;
  attributes?: Record<string, unknown> | null;
  relationships?: Record<string, { data?: unknown } | undefined> | null;
}

type Unresolved = Extract<ShopLinkResolution, { status: 'unresolved' }>;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** A tracker's delivery status by the stage the page shows; a return's says none. */
const trackerStageOf = stageCodes({
  preparing: ['pending', 'info_received'],
  shipped: ['in_transit', 'transit', 'exception', 'failed_attempt', 'expired'],
  out_for_delivery: ['pickup'],
  delivered: ['delivered'],
});

/** A fulfillment's status by the stage of what it has not handed to a carrier; a shipped one stands where its trackers do. */
const fulfillmentStageOf = stageCodes({
  ordered: ['pending'],
  preparing: [
    'in_production', 'in_transit_to_stock', 'preparing_shipment', 'delayed', 'production_delay', 'transit_to_stock_delay', 'blocked',
    'partially_shipped',
  ],
  shipped: ['shipped'],
  cancelled: ['canceled', 'cancelled'],
});

/** A tracker's stage, a missing status being pending as Shipup's script reads it, and when a delivered one arrived. */
function trackerStage(attributes: Record<string, unknown>): Pick<ShopLinkParcel, 'stage' | 'stageAt'> {
  const stage = trackerStageOf(attributes.deliveryStatusCode ?? 'pending');
  const stageAt = stage === 'delivered' ? zonedInstant(attributes.deliveredAt) : undefined;
  return stage ? { stage, ...(stageAt ? { stageAt } : {}) } : {};
}

const fulfillmentId = (resource: Resource) => String((resource.relationships?.fulfillment?.data as { id?: unknown } | null | undefined)?.id);

/** The fulfillments and trackers of `tracking_page_order`'s reply, a return's left out. */
function outbound(included: Resource[]): { fulfillments: Resource[]; trackers: Resource[] } {
  const fulfillments = included.filter((resource) => resource?.type === 'fulfillments' && resource.attributes);
  const returns = new Set(fulfillments.filter((resource) => resource.attributes!.returnJourney === true).map((resource) => String(resource.id)));
  return {
    fulfillments: fulfillments.filter((resource) => !returns.has(String(resource.id))),
    trackers: included.filter((resource) => resource?.type === 'trackers' && resource.attributes && !returns.has(fulfillmentId(resource))),
  };
}

/**
 * The parcels of `tracking_page_order`'s reply, each with its tracker's stage, or why it names none. A page for one
 * tracker names that tracker's parcel when the reply holds it; the trackers of a return are left out.
 */
export function shipupReplyParcels(reply: unknown, wanted: { trackerUuid?: string; trackingNumber?: string } = {}): ShopLinkParcel[] | ShopLinkFailure {
  const answer = reply as { data?: unknown; included?: unknown } | null;
  if (!answer || !Array.isArray(answer.data)) return 'unavailable';
  if (!answer.data.length) return 'not_found';
  const { trackers } = outbound((Array.isArray(answer.included) ? answer.included : []) as Resource[]);
  const number = wanted.trackingNumber && normalizeTrackingNumber(wanted.trackingNumber);
  const named = trackers.filter(({ attributes }) => (wanted.trackerUuid && attributes!.uuid === wanted.trackerUuid)
    || (number && typeof attributes!.trackingNumber === 'string' && normalizeTrackingNumber(attributes!.trackingNumber) === number));
  const parcels = new Map<string, ShopLinkParcel>();
  for (const { attributes } of named.length ? named : trackers) {
    const trackingNumber = text(attributes!.trackingNumber);
    if (!trackingNumber) continue;
    const code = text(attributes!.carrierCode)?.toLowerCase();
    const shown = text(attributes!.displayCarrierCode)?.toLowerCase();
    const carrier = codedCarrier(CARRIERS, code) ?? codedCarrier(CARRIERS, shown)
      ?? carrierFromName(attributes!.displayCarrierName) ?? carrierFromName(attributes!.untrackedCarrierName);
    const parcel = courierParcel(trackingNumber, { url: attributes!.trackingLink, ...(carrier ? { carrier } : {}), ...(code ? { code } : {}) });
    const key = parcel && normalizeTrackingNumber(parcel.trackingNumber);
    if (parcel && key && !parcels.has(key)) parcels.set(key, { ...parcel, ...trackerStage(attributes!) });
  }
  // An order the shop has not handed to a carrier yet has no tracker.
  return parcels.size ? [...parcels.values()] : 'no_tracking_yet';
}

/**
 * The order of `tracking_page_order`'s reply: its number, when it was ordered, and its stage: cancelled, else that of
 * its least advanced part, each tracker's and each fulfillment's that has none yet or ships in part.
 */
export function shipupReplyOrder(reply: unknown): ShopOrder | undefined {
  const answer = reply as { data?: unknown; included?: unknown } | null;
  const order = (Array.isArray(answer?.data) ? answer.data as Resource[] : []).find((resource) => resource?.type === 'orders' && resource.attributes);
  if (!order) return undefined;
  const attributes = order.attributes!;
  const { fulfillments, trackers } = outbound((Array.isArray(answer!.included) ? answer!.included : []) as Resource[]);
  const tracked = new Set(trackers.map(fulfillmentId));
  const parts: { stage?: ShopOrderStage; stageAt?: string }[] = trackers.map((tracker) => trackerStage(tracker.attributes!));
  for (const fulfillment of fulfillments) {
    const stage = fulfillmentStageOf(fulfillment.attributes!.statusCode);
    if (stage && (stage !== 'shipped' || !tracked.has(String(fulfillment.id)))) parts.push({ stage });
  }
  const placedAt = zonedInstant(attributes.orderedAt) ? attributes.orderedAt : attributes.createdAt;
  const progress = attributes.canceled === true ? { stage: 'cancelled' as const } : parts.length ? orderStage(parts) : { stage: 'ordered' as const, stageAt: placedAt };
  return shopOrder({ number: attributes.orderNumber, placedAt, ...progress });
}

export async function resolveShipupLink(link: ShopTrackingLink, options: ShopLinkResolveOptions = {}): Promise<ShopLinkResolution> {
  const fetcher = options.fetcher ?? fetch;
  const signal = deadlineSignal(options);
  const unresolved = (reason: ShopLinkFailure, shop = link.shop): Unresolved => ({ platform: 'shipup', ...(shop ? { shop } : {}), status: 'unresolved', reason });
  try {
    let page = new URL(link.url);
    let redirected = false;
    for (let hops = 0; redirectsToPage(page); hops++) {
      if (hops >= MOST_HOPS) return unresolved('unsupported');
      const response = await fetcher(page.href, {
        headers: requestHeaders(options, 'text/html'), signal: signal(), redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        page = new URL(location, page);
        if (page.protocol !== 'https:') return unresolved('unsupported');
        redirected = true;
        continue;
      }
      // A browser's fetch hides where a redirect leads; a page in place of a redirect is not read.
      if (response.type === 'opaqueredirect' || response.ok) return unresolved('unsupported');
      return unresolved(statusFailure(response.status));
    }
    // An unknown or expired short link lands on Shipup's not-found page.
    if (under(page.hostname.toLowerCase(), '404.shipup.co')) return unresolved('not_found');
    const query = shipupPageQuery(page);
    if (!query) return unresolved('unsupported');
    const shop = link.shop ?? company(page) ?? page.hostname.toLowerCase().replace(/^www\./, '');
    const read = await readOrder(page, query, fetcher, signal, options);
    const resolution = typeof read === 'string' ? read : read.parcels;
    const order = typeof read !== 'string' && read.order ? { order: read.order } : {};
    if (Array.isArray(resolution)) return { platform: 'shipup', shop, status: 'resolved', parcels: resolution, ...order };
    // A page that names no parcel yet is asked again later in its link's place, when Shipup's own address can tell it again.
    const again = redirected && resolution !== 'unsupported' ? shipupLink(page) : undefined;
    return { ...unresolved(resolution, shop), ...order, ...(again ? { link: again } : {}) };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return unresolved('unavailable');
  }
}

/** The company's key, from the cache or the tracking page, which starts Shipup's script with it. */
async function companyKey(page: URL, fetcher: typeof fetch, signal: () => AbortSignal, options: ShopLinkResolveOptions): Promise<{ key: string; cached: boolean } | ShopLinkFailure> {
  const host = page.hostname.toLowerCase();
  const cached = KEYS.get(host);
  if (cached) return { key: cached, cached: true };
  // The page alone, without its query, which names the parcel.
  const response = await fetcher(`${page.origin}${page.pathname}`, {
    headers: requestHeaders(options, 'text/html'), signal: signal(), credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return statusFailure(response.status);
  }
  const key = (await textMatch(response, KEY, MOST_PAGE))?.[2];
  if (!key) return 'unsupported';
  KEYS.set(host, key);
  return { key, cached: false };
}

async function readOrder(
  page: URL, query: URLSearchParams, fetcher: typeof fetch, signal: () => AbortSignal, options: ShopLinkResolveOptions,
): Promise<{ parcels: ShopLinkParcel[] | ShopLinkFailure; order?: ShopOrder } | ShopLinkFailure> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const found = await companyKey(page, fetcher, signal, options);
    if (typeof found === 'string') return found;
    const response = await fetcher(`${API}/v1/orders/tracking_page_order?${query}`, {
      headers: { ...requestHeaders(options, 'application/json'), Authorization: `Bearer ${found.key}` },
      signal: signal(), redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    // A key the company has since replaced is read again from its page, once.
    if (response.status === 401 && found.cached) {
      await response.body?.cancel().catch(() => undefined);
      KEYS.delete(page.hostname.toLowerCase());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return statusFailure(response.status);
    }
    let reply: unknown;
    try {
      reply = JSON.parse(await boundedText(response, MOST_REPLY));
    } catch {
      return 'unavailable';
    }
    const trackerUuid = query.get('tracker_uuid') ?? undefined;
    const trackingNumber = query.get('tracking_number') ?? undefined;
    const parcels = shipupReplyParcels(reply, { ...(trackerUuid ? { trackerUuid } : {}), ...(trackingNumber ? { trackingNumber } : {}) });
    const order = shipupReplyOrder(reply);
    return { parcels, ...(order ? { order } : {}) };
  }
  return 'refused';
}
