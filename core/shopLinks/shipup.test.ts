import { describe, expect, it } from 'vitest';
import { resolveShopTrackingLink, shopTrackingLink, shopTrackingLinks } from './index.js';
import { shipupReplyOrder, shipupReplyParcels } from './shipup.js';

// Synthetic: uuids, keys and companies in the shapes Shipup's links, pages and API give them.
const NOTIFICATION_UUID = '00000000-0000-4000-8000-000000000001';
const TRACKER_UUID = '00000000-0000-4000-8000-000000000002';
const ORDER_UUID = '00000000-0000-4000-8000-000000000003';
const NOTIFICATION = `https://api.shipup.co/v1/notifications/tracking_link?notification_uuid=${NOTIFICATION_UUID}&communication_type=email`;
const KEY = 'SyntheticPublicKey0001';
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

const redirect = (to: string) => () => new Response(null, { status: 302, headers: { Location: to } });
const status = (code: number) => () => new Response(null, { status: code });
const json = (body: unknown, code = 200) => () => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } });
/** A company's tracking page, as Shipup serves it: the script, started with the company's key. */
const page = (key = KEY) => () => new Response(
  `<html><body><div id="shipup-container"></div><script src="https://cdn.shipup.co/latest_v2/shipup-js.js"></script>
  <script>window.ShipupLayer.push(function () { var shipup = new ShipupJS.default('${key}'); shipup.render(document.getElementById('shipup-container'), {}); });</script></body></html>`,
  { status: 200, headers: { 'Content-Type': 'text/html' } },
);

interface Tracker { id: string; number: string; code?: string; link?: string; uuid?: string; fulfillment?: string; name?: string }

/** `tracking_page_order`'s reply: one order, its fulfillments and its trackers, as JSON:API resources. */
function order(trackers: Tracker[], returns: string[] = []) {
  return {
    data: [{ id: '1', type: 'orders', attributes: { uuid: ORDER_UUID }, relationships: { trackers: { data: trackers.map(({ id }) => ({ id, type: 'trackers' })) } } }],
    included: [
      ...returns.map((id) => ({ id, type: 'fulfillments', attributes: { returnJourney: true } })),
      { id: '9', type: 'fulfillments', attributes: { returnJourney: false } },
      ...trackers.map((tracker) => ({
        id: tracker.id, type: 'trackers',
        attributes: {
          trackingNumber: tracker.number, carrierCode: tracker.code ?? null, displayCarrierCode: null, displayCarrierName: null,
          trackingLink: tracker.link ?? null, uuid: tracker.uuid ?? `00000000-0000-4000-8000-00000000010${tracker.id}`,
          untrackedCarrierName: tracker.name ?? null,
        },
        relationships: { fulfillment: { data: { id: tracker.fulfillment ?? '9', type: 'fulfillments' } } },
      })),
    ],
  };
}

describe('Shipup tracking pages', () => {
  it('knows Shipup\'s notification links, short links and companies\' tracking pages', () => {
    expect(shopTrackingLink(NOTIFICATION)).toEqual({ platform: 'shipup', url: NOTIFICATION });
    expect(shopTrackingLink('http://shp.ai/AbC123x')).toEqual({ platform: 'shipup', url: 'https://shp.ai/AbC123x' });
    const landing = `https://example-shop.shipup.co/?trackerUuid=${TRACKER_UUID}&token=synthetic`;
    expect(shopTrackingLink(landing)).toEqual({ platform: 'shipup', shop: 'example-shop', url: landing });
    expect(shopTrackingLink('https://example-shop.shipup.co/?orderNumber=1001&zipCode=75001')).toMatchObject({ platform: 'shipup', shop: 'example-shop' });
    expect(shopTrackingLinks(`<a href="${NOTIFICATION.replace('&', '&amp;')}">Suivre mon colis</a>`)).toEqual([{ platform: 'shipup', url: NOTIFICATION }]);
    for (const other of [
      'https://api.shipup.co/v1/orders/tracking_page_order?tracker_uuid=x',
      'https://api.shipup.co/v1/notifications/tracking_link?notification_uuid=1234',
      'https://example-shop.shipup.co/', 'https://example-shop.shipup.co/?orderNumber=1001',
      `https://www.shipup.co/?trackerUuid=${TRACKER_UUID}`, `https://404.shipup.co/?trackerUuid=${TRACKER_UUID}`,
      'https://shp.ai/', 'https://links.shipup.co/ls/click?upn=synthetic',
    ]) {
      expect(shopTrackingLink(other), other).toBeUndefined();
    }
  });

  it('follows a notification link to the company\'s page, reads its key, and asks the API for the tracker', async () => {
    const landing = `https://example-shop.shipup.co/?trackerUuid=${TRACKER_UUID}&token=synthetic`;
    const { requests, fetcher } = recording([
      [NOTIFICATION, redirect(landing)],
      ['https://api.shipup.co/v1/orders/tracking_page_order', json(order([
        { id: '1', number: DHL, code: 'deutsche_post_dhl', uuid: TRACKER_UUID },
        { id: '2', number: UPS, code: 'ups' },
      ]))],
      ['https://example-shop.shipup.co/', page()],
    ]);
    await expect(resolveShopTrackingLink(NOTIFICATION, { fetcher })).resolves.toEqual({
      platform: 'shipup', shop: 'example-shop', status: 'resolved',
      parcels: [{ trackingNumber: DHL, carrier: 'dhl', confidence: 'high', courierCode: 'deutsche_post_dhl', stage: 'preparing' }],
      order: { stage: 'preparing' },
    });
    expect(requests.map((request) => request.url)).toEqual([
      NOTIFICATION, 'https://example-shop.shipup.co/', `https://api.shipup.co/v1/orders/tracking_page_order?tracker_uuid=${TRACKER_UUID}`,
    ]);
    expect(requests[2]!.headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it('keeps a company\'s key, and reads it again when the API refuses it', async () => {
    const landing = `https://kept-shop.shipup.co/?orderUuid=${ORDER_UUID}`;
    const first = recording([
      ['https://kept-shop.shipup.co/', page()],
      ['https://api.shipup.co/', json(order([{ id: '1', number: UPS, code: 'ups' }]))],
    ]);
    await expect(resolveShopTrackingLink(landing, { fetcher: first.fetcher })).resolves.toMatchObject({ status: 'resolved', shop: 'kept-shop' });
    expect(first.requests[1]!.url).toBe(`https://api.shipup.co/v1/orders/tracking_page_order?order_uuid=${ORDER_UUID}`);
    await expect(resolveShopTrackingLink(landing, { fetcher: first.fetcher })).resolves.toMatchObject({ status: 'resolved' });
    // The second asked the API with the key kept, without the page.
    expect(first.requests.map((request) => new URL(request.url).host)).toEqual(['kept-shop.shipup.co', 'api.shipup.co', 'api.shipup.co']);

    const replaced = recording([
      ['https://kept-shop.shipup.co/', page('SyntheticPublicKey0002')],
      ['https://api.shipup.co/', (request) => (request.headers.Authorization === 'Bearer SyntheticPublicKey0002'
        ? json(order([{ id: '1', number: UPS, code: 'ups' }]))()
        : status(401)())],
    ]);
    await expect(resolveShopTrackingLink(landing, { fetcher: replaced.fetcher })).resolves.toMatchObject({ status: 'resolved' });
    expect(replaced.requests.map((request) => new URL(request.url).host)).toEqual(['api.shipup.co', 'kept-shop.shipup.co', 'api.shipup.co']);
  });

  it('gives the company\'s page back to wait on for an order with no tracker yet', async () => {
    const landing = `https://waiting-shop.shipup.co/?orderUuid=${ORDER_UUID}`;
    const { fetcher } = recording([
      ['https://shp.ai/AbC123x', redirect(landing)],
      ['https://waiting-shop.shipup.co/', page()],
      ['https://api.shipup.co/', json(order([]))],
    ]);
    await expect(resolveShopTrackingLink('https://shp.ai/AbC123x', { fetcher })).resolves.toEqual({
      platform: 'shipup', shop: 'waiting-shop', status: 'unresolved', reason: 'no_tracking_yet', order: { stage: 'ordered' },
      link: { platform: 'shipup', shop: 'waiting-shop', url: landing },
    });
  });

  it('follows SendGrid\'s click redirect on links.shipup.co, worded like tracking, to the notification link', async () => {
    const click = 'https://links.shipup.co/ls/click?upn=synthetic-token';
    expect(shopTrackingLink(click, 'Suivre mon colis')).toEqual({ platform: 'redirect', url: click });
    const landing = `https://clicked-shop.shipup.co/?trackerUuid=${TRACKER_UUID}`;
    const { requests, fetcher } = recording([
      [click, redirect(NOTIFICATION)],
      [NOTIFICATION, redirect(landing)],
      ['https://clicked-shop.shipup.co/', page()],
      ['https://api.shipup.co/v1/orders', json(order([{ id: '1', number: UPS, code: 'ups', uuid: TRACKER_UUID }]))],
    ]);
    await expect(resolveShopTrackingLink(shopTrackingLink(click, 'Suivre mon colis')!, { fetcher })).resolves.toMatchObject({
      platform: 'shipup', shop: 'clicked-shop', status: 'resolved', parcels: [{ trackingNumber: UPS, carrier: 'ups' }],
    });
    expect(requests).toHaveLength(4);

    // An order not shipped yet waits on the company's page, not on the click or the notification.
    const waiting = recording([
      [click, redirect(NOTIFICATION)],
      [NOTIFICATION, redirect(landing)],
      ['https://api.shipup.co/v1/orders', json(order([]))],
    ]);
    await expect(resolveShopTrackingLink(shopTrackingLink(click, 'Suivre mon colis')!, { fetcher: waiting.fetcher })).resolves.toMatchObject({
      platform: 'shipup', status: 'unresolved', reason: 'no_tracking_yet', link: { platform: 'shipup', url: landing },
    });
  });

  it('says why a link names no parcel, a blocked page never as not found', async () => {
    const landing = `https://failing-shop.shipup.co/?trackerUuid=${TRACKER_UUID}`;
    const reason = async (link: string, answers: [string, (request: Request) => Response][]) =>
      ((await resolveShopTrackingLink(link, { fetcher: recording(answers).fetcher })) as { reason?: string }).reason;
    expect(await reason('https://shp.ai/Unknown1', [['https://shp.ai/', redirect('https://404.shipup.co/')]])).toBe('not_found');
    expect(await reason(NOTIFICATION, [[NOTIFICATION, status(404)]])).toBe('not_found');
    expect(await reason(NOTIFICATION, [[NOTIFICATION, redirect('https://elsewhere.example/track')]])).toBe('unsupported');
    expect(await reason(landing, [['https://failing-shop.shipup.co/', status(403)]])).toBe('refused');
    // A challenge page in the tracking page's place names no key.
    expect(await reason(landing, [['https://failing-shop.shipup.co/', () => new Response('<html>Just a moment...</html>', { status: 200 })]])).toBe('unsupported');
    const keyed: [string, (request: Request) => Response][] = [['https://failing-shop.shipup.co/', page()]];
    expect(await reason(landing, [...keyed, ['https://api.shipup.co/', status(429)]])).toBe('rate_limited');
    expect(await reason(landing, [...keyed, ['https://api.shipup.co/', status(404)]])).toBe('not_found');
    expect(await reason(landing, [...keyed, ['https://api.shipup.co/', status(503)]])).toBe('unavailable');
    expect(await reason(landing, [...keyed, ['https://api.shipup.co/', () => new Response('<html>blocked</html>', { status: 200 })]])).toBe('unavailable');
    const aborted = new AbortController();
    aborted.abort();
    await expect(resolveShopTrackingLink(landing, {
      signal: aborted.signal, fetcher: async () => { throw new DOMException('aborted', 'AbortError'); },
    })).rejects.toThrow();
  });

  it('reads the reply\'s trackers: the carrier\'s link, then Shipup\'s code, then the number', () => {
    const parcels = shipupReplyParcels(order([
      { id: '1', number: UPS, code: 'gls', link: `https://www.ups.com/track?tracknum=${UPS}` },
      { id: '2', number: DHL, code: 'deutsche_post_dhl' },
      { id: '3', number: '1Z999AA10123456785', code: 'colissimo', fulfillment: '7' },
    ], ['7']));
    expect(parcels).toEqual([
      { trackingNumber: UPS, carrier: 'ups', confidence: 'high', courierCode: 'gls', stage: 'preparing' },
      { trackingNumber: DHL, carrier: 'dhl', confidence: 'high', courierCode: 'deutsche_post_dhl', stage: 'preparing' },
    ]);
    // Plain "gls" names no one network: the number decides.
    expect(shipupReplyParcels(order([{ id: '1', number: UPS, code: 'gls' }]))).toEqual([{ trackingNumber: UPS, carrier: 'ups', confidence: 'high', courierCode: 'gls', stage: 'preparing' }]);
    // A code is read from Shipup's own table only: "constructor" names no carrier, and the number decides.
    expect(shipupReplyParcels(order([{ id: '1', number: 'SYNTH1234567', code: 'constructor' }])))
      .toEqual([{ trackingNumber: 'SYNTH1234567', carrier: 'unknown', confidence: 'none', courierCode: 'constructor', stage: 'preparing' }]);
    expect(shipupReplyParcels({ data: [] })).toBe('not_found');
    expect(shipupReplyParcels({ errors: [] })).toBe('unavailable');
    expect(shipupReplyParcels(order([{ id: '1', number: '', code: 'ups' }]))).toBe('no_tracking_yet');
  });
});

describe('Shipup orders', () => {
  /** A reply with the order's attributes, its fulfillments' statuses and its trackers' delivery statuses. */
  const reply = (attributes: Record<string, unknown>, fulfillments: [id: string, status: string, returned?: boolean][], trackers: [number: string, fulfillment: string, status?: string, deliveredAt?: string][]) => ({
    data: [{ id: '1', type: 'orders', attributes: { uuid: ORDER_UUID, orderNumber: 'EX-1001', orderedAt: '2030-01-02T09:30:00.000+01:00', ...attributes } }],
    included: [
      ...fulfillments.map(([id, statusCode, returned]) => ({ id, type: 'fulfillments', attributes: { statusCode, returnJourney: returned === true } })),
      ...trackers.map(([number, fulfillment, status, deliveredAt], index) => ({
        id: `t${index}`, type: 'trackers',
        attributes: { trackingNumber: number, carrierCode: 'ups', ...(status ? { deliveryStatusCode: status } : {}), ...(deliveredAt ? { deliveredAt } : {}) },
        relationships: { fulfillment: { data: { id: fulfillment, type: 'fulfillments' } } },
      })),
    ],
  });

  it('reads the order\'s number, date and stage: its least advanced part, a return\'s left out', () => {
    const delivered = reply({}, [['f1', 'shipped'], ['f2', 'shipped']], [[UPS, 'f1', 'delivered', '2030-01-05T12:00:00Z'], [DHL, 'f2', 'in_transit']]);
    expect(shipupReplyParcels(delivered)).toMatchObject([
      { trackingNumber: UPS, stage: 'delivered', stageAt: '2030-01-05T12:00:00.000Z' }, { trackingNumber: DHL, stage: 'shipped' },
    ]);
    expect(shipupReplyOrder(delivered)).toEqual({ number: 'EX-1001', placedAt: '2030-01-02T08:30:00.000Z', stage: 'shipped' });
    // A fulfillment still being prepared holds the order back; a shipped one stands where its trackers do.
    expect(shipupReplyOrder(reply({}, [['f1', 'shipped'], ['f2', 'preparing_shipment']], [[UPS, 'f1', 'delivered']]))).toMatchObject({ stage: 'preparing' });
    expect(shipupReplyOrder(reply({}, [['f1', 'shipped'], ['f2', 'shipped', true]], [[UPS, 'f1', 'pickup'], [DHL, 'f2', 'in_transit']]))).toMatchObject({ stage: 'out_for_delivery' });
    expect(shipupReplyOrder(reply({}, [['f1', 'pending']], []))).toMatchObject({ stage: 'ordered' });
    expect(shipupReplyOrder(reply({}, [], []))).toEqual({ number: 'EX-1001', placedAt: '2030-01-02T08:30:00.000Z', stage: 'ordered', stageAt: '2030-01-02T08:30:00.000Z' });
    expect(shipupReplyOrder(reply({ canceled: true }, [['f1', 'pending']], []))).toMatchObject({ stage: 'cancelled' });
    expect(shipupReplyOrder(reply({}, [['f1', 'canceled']], []))).toMatchObject({ stage: 'cancelled' });
    // A return's tracker says no stage.
    expect(shipupReplyParcels(reply({}, [['f1', 'shipped']], [[UPS, 'f1', 'return']]))).toEqual([{ trackingNumber: UPS, carrier: 'ups', confidence: 'high', courierCode: 'ups' }]);
    expect(shipupReplyOrder({ data: [] })).toBeUndefined();
  });
});
