/**
 * Amazon's short links, as the Amazon app's Share tracking button hands them out: `a.co/d/<code>` for amazon.com, and
 * `amzn.eu`, `amzn.asia` and `amzn.in` for the other regions' stores. One redirects to the parcel's Share tracking link
 * (`amazon.<store>/progress-tracker/package/share/?…&shareToken=…`), the amazon-order carrier's, which its tracking
 * keeps. The same short links open products and lists, so a link is asked once, with no cookie and its body unread, and
 * only its redirect is read: a carrier's link names its parcel, and any other address, never loaded, names none.
 */
import { carrierLinkParcel } from './parcel.js';
import type { ShopLinkResolution, ShopLinkResolveOptions, ShopTrackingLink } from './types.js';

const SHORT_HOSTS = new Set(['a.co', 'amzn.eu', 'amzn.asia', 'amzn.in']);
const SHORT_PATH = /^\/d\/[A-Za-z0-9]{5,16}\/?$/;

/**
 * An Amazon short link, which may open a parcel's Share tracking page. It is asked over https at Amazon's host, without
 * the user name or port the link may carry, as a shop's link is on the other platforms.
 */
export function amazonShortLink(url: URL): ShopTrackingLink | undefined {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!SHORT_HOSTS.has(host) || !SHORT_PATH.test(url.pathname)) return undefined;
  return { platform: 'amazon', url: `https://${host}${url.pathname}` };
}

/** The parcel an Amazon short link's redirect names, or why it named none. */
export async function resolveAmazonShortLink(link: ShopTrackingLink, options: ShopLinkResolveOptions = {}): Promise<ShopLinkResolution> {
  const fetcher = options.fetcher ?? fetch;
  const signal = AbortSignal.any([AbortSignal.timeout(options.timeoutMs ?? 10_000), ...(options.signal ? [options.signal] : [])]);
  let response: Response;
  try {
    response = await fetcher(link.url, {
      headers: { Accept: 'text/html', ...(options.userAgent ? { 'User-Agent': options.userAgent } : {}) },
      signal, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return { platform: 'amazon', status: 'unresolved', reason: 'unavailable' };
  }
  await response.body?.cancel().catch(() => undefined);
  const location = response.headers.get('location');
  if (response.status >= 300 && response.status < 400 && location) {
    let destination: URL;
    try { destination = new URL(location, link.url); } catch { return { platform: 'amazon', status: 'unresolved', reason: 'unsupported' }; }
    const parcel = destination.protocol === 'https:' ? carrierLinkParcel(destination) : undefined;
    return parcel ? { platform: 'amazon', status: 'resolved', parcels: [parcel] } : { platform: 'amazon', status: 'unresolved', reason: 'unsupported' };
  }
  // A browser's fetch hides where a redirect leads.
  if (response.type === 'opaqueredirect') return { platform: 'amazon', status: 'unresolved', reason: 'unsupported' };
  if (response.status === 404 || response.status === 410) return { platform: 'amazon', status: 'unresolved', reason: 'not_found' };
  if (response.status === 429) return { platform: 'amazon', status: 'unresolved', reason: 'rate_limited' };
  // Amazon's robot check answers 503.
  if (response.status === 401 || response.status === 403 || response.status === 503) return { platform: 'amazon', status: 'unresolved', reason: 'refused' };
  return { platform: 'amazon', status: 'unresolved', reason: response.ok ? 'unsupported' : 'unavailable' };
}
