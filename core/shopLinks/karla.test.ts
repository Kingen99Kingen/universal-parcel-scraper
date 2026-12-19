import { describe, expect, it } from 'vitest';
import { resolveShopTrackingLink, shopTrackingLink } from './index.js';
import { karlaReplyOrder, karlaReplyParcels } from './karla.js';

// Synthetic: shops, slugs, order numbers and tokens in the shapes Karla's links, pages and API give them.
const SHOP = 'https://www.example-shop.com/pages/track';
const LINK = `${SHOP}?orderNumber=1001&token=synthetic-token&ref=karla&karla_source=email&karla_medium=shipping`;
const UPS = '1Z999AA10123456784';
const DHL = '00340000000000000001';

interface Request { url: string; method: string; headers: Record<string, string> }

function recording(answers: [prefix: string, answer: (request: Request) => Response][]) {
  const requests: Request[] = [];
  const fetcher = (async (input: string | URL, init: RequestInit = {}) => {
    const request = { url: String(input), method: init.method ?? 'GET', headers: init.headers as Record<string, string> };
    requests.push(request);
    const answer = answers.find(([prefix]) => request.url.startsWith(prefix));
    if (!answer) throw new Error(`unexpected request ${request.url}`);
    return answer[1](request);
  }) as typeof fetch;
  return { requests, fetcher };
}

const status = (code: number) => () => new Response(null, { status: code });
const json = (body: unknown, code = 200) => () => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } });
/** A shop's page that loads Karla's script with its slug, as Karla's Shopify snippet does, far down a large page. */
const page = (slug: string) => () => new Response(
  `<html><head>${'<meta name="filler" content="x">'.repeat(20_000)}</head><body><script>
  var script = document.createElement('script'); script.id = 'karla-bundle';
  script.src = 'https://browser.gokarla.io/latest/bundle.min.js'; script.dataset.shopSlug = "${slug}";
  document.body.appendChild(script);</script></body></html>`,
  { status: 200, headers: { 'Content-Type': 'text/html' } },
);
const tracking = (number: string, code: string, extra: Record<string, unknown> = {}) => ({
  direction: 'merchant_customer', is_return: false, carrier: { tracking_number: number, carrier_reference: code, tracking_url: null }, ...extra,
});

describe('Karla tracking pages', () => {
  it('knows Karla\'s own page and a shop\'s page with Karla\'s keys', () => {
    expect(shopTrackingLink(LINK)).toEqual({ platform: 'karla', shop: 'example-shop.com', url: LINK });
    const own = 'https://app.gokarla.io/track/example-shop?orderNumber=1001&zipCode=10115&token=synthetic-token';
    expect(shopTrackingLink(own)).toEqual({ platform: 'karla', shop: 'example-shop', url: own });
    for (const other of [
      `${SHOP}?orderNumber=1001&token=synthetic-token`, `${SHOP}?orderNumber=1001&ref=karla`,
      'https://app.gokarla.io/track/example-shop?orderNumber=1001', 'https://app.gokarla.io/example-shop?orderNumber=1001&token=t',
    ]) {
      expect(shopTrackingLink(other), other).toBeUndefined();
    }
  });

  it('reads the shop\'s slug from its page, once, and asks Karla\'s API for the order with the link\'s token', async () => {
    const { requests, fetcher } = recording([
      [SHOP, page('example-shop')],
      ['https://api.gokarla.io/v1/shops/example-shop/orders/track', json({
        order_number: '1001', shop_slug: 'example-shop',
        trackings: [tracking(DHL, 'dhl-germany'), tracking(UPS, 'ups', { direction: 'customer_merchant', is_return: true })],
      })],
    ]);
    await expect(resolveShopTrackingLink(LINK, { fetcher })).resolves.toEqual({
      platform: 'karla', shop: 'example-shop.com', status: 'resolved',
      parcels: [{ trackingNumber: DHL, carrier: 'dhl', confidence: 'high', courierCode: 'dhl-germany' }], order: { number: '1001' },
    });
    expect(requests.map((request) => request.url)).toEqual([
      SHOP, 'https://api.gokarla.io/v1/shops/example-shop/orders/track?token=synthetic-token&order_number=1001',
    ]);
    await resolveShopTrackingLink(LINK.replace('1001', '1002'), { fetcher });
    expect(requests.slice(2).map((request) => request.url)).toEqual([
      'https://api.gokarla.io/v1/shops/example-shop/orders/track?token=synthetic-token&order_number=1002',
    ]);
  });

  it('asks Karla\'s own page\'s order with the slug its path names', async () => {
    const { requests, fetcher } = recording([['https://api.gokarla.io/', json({ trackings: [] })]]);
    await expect(resolveShopTrackingLink('https://app.gokarla.io/track/other-shop?orderName=%231001&token=t', { fetcher })).resolves.toEqual({
      platform: 'karla', shop: 'other-shop', status: 'unresolved', reason: 'no_tracking_yet', order: { number: '#1001', stage: 'ordered' },
    });
    expect(requests[0]!.url).toBe('https://api.gokarla.io/v1/shops/other-shop/orders/track?token=t&order_name=%231001');
  });

  it('says why a link names no parcel, a page without Karla\'s script never as not found', async () => {
    const link = 'https://failing-shop.example/pages/track?orderNumber=1&token=t&ref=karla';
    const reason = async (answers: [string, (request: Request) => Response][], url = link) =>
      ((await resolveShopTrackingLink(url, { fetcher: recording(answers).fetcher })) as { reason?: string }).reason;
    expect(await reason([['https://failing-shop.example/', () => new Response('<html>Just a moment...</html>')]])).toBe('unsupported');
    expect(await reason([['https://failing-shop.example/', status(403)]])).toBe('refused');
    const own = 'https://app.gokarla.io/track/example-shop?orderNumber=1&token=t';
    expect(await reason([['https://api.gokarla.io/', status(403)]], own)).toBe('refused');
    expect(await reason([['https://api.gokarla.io/', status(404)]], own)).toBe('not_found');
    expect(await reason([['https://api.gokarla.io/', status(422)]], own)).toBe('unsupported');
    expect(await reason([['https://api.gokarla.io/', status(429)]], own)).toBe('rate_limited');
    expect(await reason([['https://api.gokarla.io/', () => new Response('<html>blocked</html>')]], own)).toBe('unavailable');
  });

  it('reads the reply\'s shipments: the carrier\'s link, then Karla\'s code, then the number', () => {
    expect(karlaReplyParcels({ trackings: [
      tracking(UPS, 'dhl', { carrier: { tracking_number: UPS, carrier_reference: 'dhl', tracking_url: `https://www.ups.com/track?tracknum=${UPS}` } }),
      tracking(DHL, 'dhl'),
    ] })).toEqual([
      { trackingNumber: UPS, carrier: 'ups', confidence: 'high', courierCode: 'dhl' },
      expect.objectContaining({ trackingNumber: DHL, courierCode: 'dhl' }),
    ]);
    // A code is read from Karla's own table only: "constructor" names no carrier, and the number decides.
    expect(karlaReplyParcels({ trackings: [tracking('SYNTH1234567', 'constructor')] }))
      .toEqual([{ trackingNumber: 'SYNTH1234567', carrier: 'unknown', confidence: 'none', courierCode: 'constructor' }]);
    expect(karlaReplyParcels({ trackings: [tracking(UPS, 'ups', { direction: 'customer_partner' })] })).toBe('no_tracking_yet');
    expect(karlaReplyParcels({ detail: 'Not found' })).toBe('unavailable');
  });
});

describe('Karla orders', () => {
  const event = (event_name: string, phase: string, time: string) => ({ event_name, phase, time, timezone: 'Europe/Berlin' });

  it('reads each shipment\'s stage from its latest event, and the order\'s from its least advanced one', () => {
    const reply = {
      order_number: '1001', order_name: '#1001', order_placed_at: '2030-01-02T09:30:00Z',
      trackings: [
        tracking(DHL, 'dhl-germany', { events: [event('ORDER_CREATED', 'order_created', '2030-01-02T09:30:00Z'), event('PARCEL_DELIVERED', 'delivered', '2030-01-05T12:00:00Z'), event('PARCEL_IN_TRANSIT', 'in_transit', '2030-01-04T08:00:00Z')] }),
        tracking(UPS, 'ups', { events: [event('PARCEL_DROPPED_OFF_AT_PARCEL_SHOP', 'order_processed', '2030-01-03T10:00:00Z')] }),
        // A draft the shop has not handed over yet, and a return.
        { direction: 'merchant_customer', is_return: false, carrier: null, events: [event('ORDER_PROCESSED', 'order_processed', '2030-01-03T09:00:00Z')] },
        tracking('1Z999AA10123456785', 'ups', { is_return: true, events: [event('ORDER_CREATED', 'order_created', '2030-01-01T00:00:00Z')] }),
      ],
    };
    expect(karlaReplyParcels(reply)).toMatchObject([
      { trackingNumber: DHL, stage: 'delivered', stageAt: '2030-01-05T12:00:00.000Z' },
      { trackingNumber: UPS, stage: 'shipped', stageAt: '2030-01-03T10:00:00.000Z' },
    ]);
    expect(karlaReplyOrder(reply)).toEqual({ number: '#1001', placedAt: '2030-01-02T09:30:00.000Z', stage: 'preparing', stageAt: '2030-01-03T09:00:00.000Z' });
    const handed = { ...reply, trackings: reply.trackings.slice(0, 2) };
    expect(karlaReplyOrder(handed)).toMatchObject({ stage: 'shipped' });
    const neighbour = tracking(DHL, 'dhl-germany', { events: [event('SUCCESSFULLY_DELIVERED_TO_NEIGHBOR', 'collect', '2030-01-05T12:00:00Z')] });
    expect(karlaReplyParcels({ trackings: [neighbour] })).toMatchObject([{ stage: 'delivered' }]);
    const cancelled = { direction: 'merchant_customer', carrier: null, events: [event('ORDER_CANCELLED', 'order_cancelled', '2030-01-03T09:00:00Z')] };
    expect(karlaReplyOrder({ order_number: '1001', trackings: [cancelled] })).toMatchObject({ stage: 'cancelled' });
    expect(karlaReplyOrder({ order_number: '1001', order_placed_at: '2030-01-02T09:30:00Z', trackings: [] })).toEqual({
      number: '1001', placedAt: '2030-01-02T09:30:00.000Z', stage: 'ordered', stageAt: '2030-01-02T09:30:00.000Z',
    });
  });
});
