/**
 * Karla's tracking pages. A shop's Karla emails link the shop's own tracking page with the order in the link's query,
 * `orderNumber` (or `orderName`, `externalId`, `orderId`) and Karla's trackpage `token`, marked `ref=karla` or with
 * Karla's `karla_source` and `karla_medium`; the page loads Karla's script with the shop's Karla slug
 * (`data-shop-slug`, or `script.dataset.shopSlug = "<slug>"`). Karla's own page is
 * `app.gokarla.io/track/<slug>?orderNumber=…&token=…`. Karla's API answers
 * `api.gokarla.io/v1/shops/<slug>/orders/track?token=…&order_number=…` with no key: the token is the
 * authentication (https://gokarla.io/docs/api-reference). Its trackings name each shipment's number, Karla's carrier
 * code (`CarrierEnum`, https://gokarla.io/openapi.json), the carrier's link and the shipment's events, each in a
 * phase (`PhaseEnum`); the order gives its number and when it was placed. A shop's slug is kept by its page's host.
 */
import type { CarrierId } from '#catalog';
import { normalizeTrackingNumber } from '../detection/normalize.js';
import { orderStage, shopOrder, stageCodes, statusKey, zonedInstant } from './order.js';
import { codedCarrier, courierParcel } from './parcel.js';
import { HostCache, boundedText, deadlineSignal, requestHeaders, statusFailure, textMatch } from './request.js';
import type {
  ShopLinkFailure, ShopLinkParcel, ShopLinkResolution, ShopLinkResolveOptions, ShopOrder, ShopOrderStage, ShopTrackingLink,
} from './types.js';

const API = 'https://api.gokarla.io/v1/shops';
const APP_HOST = 'app.gokarla.io';
const APP_PATH = /^\/track\/([a-z\d][\w-]{0,62})\/?$/i;
const SLUG = /(?:data-shop-slug\s*=\s*|dataset\.shopSlug\s*=\s*)(["'])([a-z\d][\w-]{0,62})\1/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A shop's page is a few hundred kilobytes, and names the slug near its end. */
const MOST_PAGE = 3 * 1024 * 1024;
/** An order's reply, its shipments' events included, is a few dozen kilobytes. */
const MOST_REPLY = 1024 * 1024;

const SLUGS = new HostCache();

/**
 * Karla's carrier codes whose carrier no other code shares. Plain `dhl`, `dpd` and `gls`, which Karla gives for
 * several networks, and the codes of carriers the catalog lacks are left to the number.
 */
const CARRIERS: Record<string, CarrierId> = {
  'dhl-germany': 'dhl', 'deutsche_post_mail': 'dhl', 'dhlexp': 'dhl-express', 'dhl_ecommerce_nl': 'dhl-ecommerce-nl',
  'dhl_freight': 'dhl-freight', 'dpd-at': 'dpd-at', 'dpduk': 'dpd-uk', 'dpd-de': 'dpd-de', 'gls_es': 'gls-es',
  'gls_it': 'gls-it', 'postat': 'austrian-post', 'royalmail': 'royal-mail', 'swisspost': 'swiss-post', 'bpost': 'bpost',
  'anpost': 'an-post', 'bring': 'bring-posten', 'helthjem': 'helthjem', 'posti': 'posti', 'postnl': 'spring-gds',
  'postnl_inter': 'spring-gds', 'postnord': 'postnord', 'colissimo': 'la-poste', 'la_poste': 'la-poste',
  'poste_italiane': 'poste-italiane', 'correos_es': 'correos-spain', 'auspost': 'australia-post', 'ups': 'ups',
  'usps': 'usps', 'fedex': 'fedex', 'dachser': 'dachser', 'inpost_uk': 'inpost', 'inpost_pl': 'inpost',
  'inpost_it': 'inpost', 'mondial_relay': 'mondial-relay', 'evri': 'evri-uk', 'kuehne-nagel': 'kuehne-nagel',
  'dsv': 'dsv', 'colis_prive': 'colis-prive', 'chronopost': 'chronopost', 'ctt_express_es': 'ctt-express',
  'landmark_global': 'landmark-global', 'ppl_cz': 'ppl', 'cargoboard': 'cargoboard', 'aramex': 'aramex',
  'aramex_australia': 'aramex-au', 'paack': 'paack', 'delhivery': 'delhivery', 'tnt': 'tnt', 'yunexpress': 'yunexpress',
  'uniuni': 'uniuni', 'skynetworldwide': 'skynet-worldwide', 'starken': 'starken', 'allied_express': 'allied-express',
  'brt': 'brt',
};

const param = (url: URL, name: string) => url.searchParams.get(name)?.trim() || undefined;

/** The order a link's query names, as Karla's API takes it: one identifier, with the token. */
export function karlaOrderQuery(url: URL): URLSearchParams | undefined {
  const token = param(url, 'token');
  if (!token) return undefined;
  const orderId = param(url, 'orderId');
  const order: [string, string | undefined][] = [
    ['order_number', param(url, 'orderNumber')], ['order_name', param(url, 'orderName')],
    ['external_id', param(url, 'externalId')], ['uuid', orderId && UUID.test(orderId) ? orderId : undefined],
  ];
  const [name, value] = order.find(([, given]) => given) ?? [];
  return name && value ? new URLSearchParams({ token, [name]: value }) : undefined;
}

/** Whether a shop's link says it is Karla's: `ref=karla`, or Karla's own `karla_…` keys. */
function karlaMarked(url: URL): boolean {
  return param(url, 'ref')?.toLowerCase() === 'karla' || [...url.searchParams.keys()].some((key) => key.toLowerCase().startsWith('karla_'));
}

/** A Karla tracking page's link, read without fetching it: Karla's own page or a shop's page with Karla's keys. */
export function karlaLink(url: URL): ShopTrackingLink | undefined {
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !karlaOrderQuery(url)) return undefined;
  const host = url.hostname.toLowerCase();
  if (host === APP_HOST) {
    const slug = APP_PATH.exec(url.pathname)?.[1]?.toLowerCase();
    return slug ? { platform: 'karla', url: `https://${APP_HOST}${url.pathname}${url.search}`, shop: slug } : undefined;
  }
  return karlaMarked(url) ? { platform: 'karla', url: url.href, shop: host.replace(/^www\./, '').replace(/\.myshopify\.com$/, '') } : undefined;
}

interface Tracking {
  direction?: unknown;
  is_return?: unknown;
  carrier?: { tracking_number?: unknown; carrier_reference?: unknown; tracking_url?: unknown } | null;
  events?: unknown;
}

interface TrackingEvent {
  event_name?: unknown;
  phase?: unknown;
  time?: unknown;
}

/**
 * Karla's phases by the stage the shop's page shows. A return's phases say none of them. Some events sit in a phase
 * that is not theirs (the shipments events' docs, https://gokarla.io/docs/platform/events/shipments): see `eventStage`.
 */
const phaseStageOf = stageCodes({
  ordered: ['order_created'],
  preparing: ['order_processed'],
  shipped: ['in_transit', 'delivery_failed'],
  out_for_delivery: ['in_delivery', 'collect'],
  delivered: ['delivered'],
  cancelled: ['order_cancelled'],
});

/** An event's stage: a parcel handed to the carrier is shipped, one left with a neighbour delivered, whatever its phase. */
function eventStage(event: TrackingEvent): ShopOrderStage | undefined {
  const name = statusKey(event.event_name) ?? '';
  if (name.startsWith('successfullydelivered')) return 'delivered';
  if (name.startsWith('parceldroppedoff') || name === 'pickupsuccessful' || name === 'parcelcollectedfromdropofflocation') return 'shipped';
  if (name === 'shipmentcancelled') return 'cancelled';
  return phaseStageOf(event.phase);
}

/** A shipment's stage, by its latest event, and when it reached it. */
function trackingStage(tracking: Tracking): Pick<ShopLinkParcel, 'stage' | 'stageAt'> {
  const events = (Array.isArray(tracking.events) ? tracking.events as (TrackingEvent | null)[] : [])
    .filter((event): event is TrackingEvent => !!event && typeof event === 'object');
  // The latest by its time; in the reply's order where times are missing.
  const latest = events.map((event, index) => ({ event, index, at: zonedInstant(event.time) }))
    .sort((a, b) => (a.at && b.at && a.at !== b.at ? (a.at < b.at ? -1 : 1) : a.index - b.index)).at(-1);
  const stage = latest && eventStage(latest.event);
  return stage ? { stage, ...(latest.at ? { stageAt: latest.at } : {}) } : {};
}

/** The buyer's shipments of Karla's order reply: a shipment back to the shop, or to its partner, is a return. */
function outbound(reply: unknown): Tracking[] | undefined {
  const trackings = (reply as { trackings?: unknown } | null)?.trackings;
  if (!Array.isArray(trackings)) return undefined;
  return (trackings as (Tracking | null)[]).filter((tracking): tracking is Tracking => !!tracking && typeof tracking === 'object'
    && tracking.is_return !== true && !(typeof tracking.direction === 'string' && tracking.direction.startsWith('customer_')));
}

/** The parcels of Karla's order reply, returns left out, each with the stage its events give, or why it names none. */
export function karlaReplyParcels(reply: unknown): ShopLinkParcel[] | ShopLinkFailure {
  const trackings = outbound(reply);
  if (!trackings) return 'unavailable';
  const parcels = new Map<string, ShopLinkParcel>();
  for (const tracking of trackings) {
    const number = typeof tracking.carrier?.tracking_number === 'string' ? tracking.carrier.tracking_number.trim() : '';
    if (!number) continue;
    const code = typeof tracking.carrier!.carrier_reference === 'string' ? tracking.carrier!.carrier_reference.trim().toLowerCase() : undefined;
    const carrier = codedCarrier(CARRIERS, code);
    const parcel = courierParcel(number, { url: tracking.carrier!.tracking_url, ...(carrier ? { carrier } : {}), ...(code ? { code } : {}) });
    const key = parcel && normalizeTrackingNumber(parcel.trackingNumber);
    if (parcel && key && !parcels.has(key)) parcels.set(key, { ...parcel, ...trackingStage(tracking) });
  }
  // An order the shop has not handed to a carrier yet lists no shipment.
  return parcels.size ? [...parcels.values()] : 'no_tracking_yet';
}

/**
 * The order of Karla's reply: its name as the shop shows it (`#1001`), else its number, else the one the link asked
 * for, when it was placed, and the stage of its least advanced shipment, a draft's without a number included. An order
 * with no shipment is `ordered`.
 */
export function karlaReplyOrder(reply: unknown, asked?: string): ShopOrder | undefined {
  const trackings = outbound(reply);
  if (!trackings) return undefined;
  const answer = reply as { order_name?: unknown; order_number?: unknown; order_placed_at?: unknown; trackings: unknown[] };
  const name = [answer.order_name, answer.order_number].find((given) => typeof given === 'string' && given.trim()) ?? asked;
  return shopOrder({
    number: name, placedAt: answer.order_placed_at,
    ...(answer.trackings.length ? orderStage(trackings.map(trackingStage)) : { stage: 'ordered', stageAt: answer.order_placed_at }),
  });
}

/** The shop's Karla slug: from Karla's own page's path, the cache, or the shop's page, which loads Karla's script with it. */
async function shopSlug(url: URL, fetcher: typeof fetch, signal: () => AbortSignal, options: ShopLinkResolveOptions): Promise<{ slug: string } | { reason: ShopLinkFailure }> {
  const host = url.hostname.toLowerCase();
  if (host === APP_HOST) {
    const own = APP_PATH.exec(url.pathname)?.[1]?.toLowerCase();
    return own ? { slug: own } : { reason: 'unsupported' };
  }
  const cached = SLUGS.get(host);
  if (cached) return { slug: cached };
  // The page alone, without its query, which names the order.
  const response = await fetcher(`${url.origin}${url.pathname}`, {
    headers: requestHeaders(options, 'text/html'), signal: signal(), credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return { reason: statusFailure(response.status) };
  }
  const slug = (await textMatch(response, SLUG, MOST_PAGE))?.[2]?.toLowerCase();
  if (!slug) return { reason: 'unsupported' };
  SLUGS.set(host, slug);
  return { slug };
}

export async function resolveKarlaLink(link: ShopTrackingLink, options: ShopLinkResolveOptions = {}): Promise<ShopLinkResolution> {
  const base = { platform: 'karla', ...(link.shop ? { shop: link.shop } : {}) } as const;
  const url = new URL(link.url);
  const query = karlaOrderQuery(url);
  if (!query) return { ...base, status: 'unresolved', reason: 'unsupported' };
  const fetcher = options.fetcher ?? fetch;
  const signal = deadlineSignal(options);
  try {
    const found = await shopSlug(url, fetcher, signal, options);
    if ('reason' in found) return { ...base, status: 'unresolved', reason: found.reason };
    const response = await fetcher(`${API}/${encodeURIComponent(found.slug)}/orders/track?${query}`, {
      headers: { ...requestHeaders(options, 'application/json'), 'Accept-Language': 'en' },
      signal: signal(), redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      // Karla refuses a token that is not the order's with 403, and a query it cannot read with 422.
      return { ...base, status: 'unresolved', reason: response.status === 422 ? 'unsupported' : statusFailure(response.status) };
    }
    let reply: unknown;
    try {
      reply = JSON.parse(await boundedText(response, MOST_REPLY));
    } catch {
      return { ...base, status: 'unresolved', reason: 'unavailable' };
    }
    const parcels = karlaReplyParcels(reply);
    const order = karlaReplyOrder(reply, query.get('order_number') ?? query.get('order_name') ?? undefined);
    const known = order ? { order } : {};
    return Array.isArray(parcels) ? { ...base, status: 'resolved', parcels, ...known } : { ...base, status: 'unresolved', reason: parcels, ...known };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return { ...base, status: 'unresolved', reason: 'unavailable' };
  }
}
