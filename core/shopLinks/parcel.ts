import { CARRIER_CATALOG, type CarrierId } from '#catalog';
import { carrierIdFromName } from '../catalog/hints.js';
import { detectCarrierMatch } from '../detection/detect.js';
import { normalizeTrackingNumber } from '../detection/normalize.js';
import { linkRulesForHost, numberFromRule, parseTrackingInput } from '../detection/parse.js';
import { validTrackingNumber } from '../detection/valid.js';
import type { ShopLinkParcel } from './types.js';

/**
 * The parcel a number and the courier a shop's page names make. The named courier stands unless the number's own
 * shape is surely another carrier's, as a retailer may file a USPS-delivered number under the carrier it booked.
 * Without one, the number's shape names the carrier.
 */
export function linkParcel(number: string, named?: CarrierId, courierCode?: string): ShopLinkParcel | undefined {
  const trackingNumber = number.trim();
  if (!validTrackingNumber(trackingNumber) || !/\d/.test(trackingNumber)) return undefined;
  const code = courierCode ? { courierCode } : {};
  const detected = detectCarrierMatch(trackingNumber);
  if (named && (detected.confidence !== 'high' || detected.candidates.includes(named))) {
    return { trackingNumber, carrier: named, confidence: 'high', ...code };
  }
  return { trackingNumber, carrier: detected.carrier, confidence: detected.confidence, ...code };
}

/**
 * The parcel a carrier's tracking link names by the catalog's link rules, as the paste parser reads it, with the link
 * itself where the carrier tracks by it (an Amazon Share tracking link). A page on a
 * carrier's own host whose rules give no number, as another of its tracking pages, names the number it holds when
 * that number's shape is surely that carrier's. Any other address names none, even one holding a number.
 */
export function carrierLinkParcel(url: URL): ShopLinkParcel | undefined {
  const hostRules = linkRulesForHost(url.hostname.toLowerCase());
  if (!hostRules.length) return undefined;
  const ruled = hostRules.some((rule) => (!rule.pathPattern || rule.pathPattern.test(url.pathname)) && numberFromRule(url, rule));
  const match = parseTrackingInput(url.href);
  if (match.source !== 'link' || !match.trackingNumber) return undefined;
  if (!ruled && (match.confidence !== 'high' || !hostRules.some((rule) => rule.carrier === match.carrier))) return undefined;
  return { trackingNumber: match.trackingNumber, carrier: match.carrier, confidence: match.confidence, ...match.trackingUrl ? { trackingUrl: match.trackingUrl } : {} };
}

/** The carrier a shop's courier code names in `codes`, by the table's own keys: a code such as "constructor" names none. */
export function codedCarrier(codes: Readonly<Record<string, CarrierId>>, code: string | undefined): CarrierId | undefined {
  return code && Object.hasOwn(codes, code) ? codes[code] : undefined;
}

/** The catalog carrier a courier's name names, if one only: "GLS" or "DPD" alone names none. */
export function carrierFromName(name: unknown): CarrierId | undefined {
  const id = typeof name === 'string' && name.trim() ? carrierIdFromName(name.trim()) : undefined;
  return id && id in CARRIER_CATALOG && id !== 'unknown' ? id as CarrierId : undefined;
}

/**
 * The parcel a number and a platform's account of its courier make. The courier's own tracking link, when the catalog
 * reads the same number from it, names the carrier; then the carrier the platform's code or courier name stands for,
 * unless the number's shape is surely another's; else the number's shape.
 */
export function courierParcel(number: string, courier: { url?: unknown; carrier?: CarrierId; code?: string } = {}): ShopLinkParcel | undefined {
  const trackingNumber = number.trim();
  const code = courier.code ? { courierCode: courier.code } : {};
  if (typeof courier.url === 'string' && courier.url.trim()) {
    try {
      const fromLink = carrierLinkParcel(new URL(courier.url.trim()));
      if (fromLink && fromLink.carrier !== 'unknown' && normalizeTrackingNumber(fromLink.trackingNumber) === normalizeTrackingNumber(trackingNumber)) {
        return { ...fromLink, trackingNumber, confidence: 'high', ...code };
      }
    } catch {
      // Not an address: the code and the number decide.
    }
  }
  return linkParcel(trackingNumber, courier.carrier, courier.code);
}
