import { describe, expect, it } from 'vitest';
import { resolveShopTrackingLink, shopTrackingLink, shopTrackingLinks } from './index.js';
import { shopifyReplyParcels } from './shopify.js';

// Synthetic: a shop's domain, Shopify shop id and order token, in the shapes Shopify's order emails link.
const SHOP = 'https://www.example-shop.it';
const ID = '12345678901';
const TOKEN = '0123456789abcdef0123456789abcdef';
const LINK = `${SHOP}/${ID}/orders/${TOKEN}/authenticate?key=shcct_synthetic`;
const ACCOUNT = `https://shopify.com/${ID}/account`;
const UPS = '1Z999AA10123456784';
const DHL = '00340000000000000001';

interface Request { url: string; method: string; headers: Record<string, string>; body?: string }

function recording(answers: [prefix: string, answer: (request: Request) => Response][]) {
  const requests: Request[] = [];
  const fetcher = (async (input: string | URL, init: RequestInit = {}) => {
    const request = { url: String(input), method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body as string | undefined };
    requests.push(request);
    const answer = answers.find(([prefix]) => request.url.startsWith(prefix));
    if (!answer) throw new Error(`unexpected request ${request.url}`);
    return answer[1](request);
  }) as typeof fetch;
  return { requests, fetcher };
}

function redirect(to: string, cookies: string[] = []) {
  return () => {
    const headers = new Headers({ Location: to });
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
    return new Response(null, { status: 302, headers });
  };
}
const page = () => new Response('<html><div id="app"></div></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const shipped = (...trackings: unknown[]) => ({
  data: { order: { fulfillments: { edges: trackings.map((tracking) => ({ node: { status: 'SUCCESS', trackingInformation: [tracking] } })) } } },
});

/** The redirects a first visit takes, as Shopify answers them: the shop's domain, the account, the sign-in check and back. */
const VISIT: [string, (request: Request) => Response][] = [
  [`${SHOP}/${ID}/orders/`, redirect(`${ACCOUNT}/orders/${TOKEN}/authenticate?key=shcct_synthetic&locale=en-CH`, ['_shopify_essential=shop; Max-Age=31536000; Path=/; HttpOnly; Secure'])],
  [`${ACCOUNT}/orders/${TOKEN}/authenticate`, redirect(`${ACCOUNT}/orders/${TOKEN}?buyer_token_attempted=1`, [`_shopify_essential=account; Path=/${ID}; HttpOnly; Secure`])],
  [`${ACCOUNT}/orders/${TOKEN}?buyer_token_attempted=1`, redirect(`https://shopify.com/authentication/${ID}/oauth/authorize?prompt=none&state=s`)],
  [`https://shopify.com/authentication/${ID}/oauth/authorize`, redirect(`${ACCOUNT}/callback?error=login_required&state=s`, [`_shopify_essential=auth; Path=/authentication/${ID}; HttpOnly; Secure`])],
  [`${ACCOUNT}/callback`, redirect(`${ACCOUNT}/orders/${TOKEN}`)],
  [`${ACCOUNT}/orders/${TOKEN}`, page],
];

describe('Shopify order pages', () => {
  it('knows the order page an order email links, on the shop\'s domain or the customer account', () => {
    expect(shopTrackingLink(LINK)).toEqual({ platform: 'shopify', shop: 'example-shop', url: LINK });
    expect(shopTrackingLink(`https://shop.example.co.uk/${ID}/orders/${TOKEN}`)).toEqual({ platform: 'shopify', shop: 'example', url: `https://shop.example.co.uk/${ID}/orders/${TOKEN}` });
    expect(shopTrackingLink(`${ACCOUNT}/orders/${TOKEN}`)).toEqual({ platform: 'shopify', url: `${ACCOUNT}/orders/${TOKEN}` });
    expect(shopTrackingLinks(`<a href="${LINK.replace('?', '?utm=1&amp;')}">View your order</a>`)).toMatchObject([{ platform: 'shopify' }]);
    for (const other of [`http://www.example-shop.it/${ID}/orders/${TOKEN}`, `${SHOP}/${ID}/orders/1234`, `${SHOP}/account/orders/${TOKEN}`, `https://example.com/${ID}/account/orders/${TOKEN}`]) {
      expect(shopTrackingLink(other), other).toBeUndefined();
    }
  });

  it('opens the order as one browser, then reads its tracking from the customer account API', async () => {
    const { requests, fetcher } = recording([
      [`${ACCOUNT}/oauth/token`, json({ access_token: 'shceat_synthetic', expires_in: 3600 })],
      [`${ACCOUNT}/customer/api/unstable/graphql`, json(shipped(
        { number: UPS, company: 'UPS', url: `https://www.ups.com/track?tracknum=${UPS}` },
        { number: DHL, company: 'DHL Paket', url: 'https://www.example.com/track' },
        { number: UPS, company: 'UPS', url: null },
      ))],
      ...VISIT,
    ]);
    const resolution = await resolveShopTrackingLink(LINK, { fetcher });
    expect(resolution).toMatchObject({
      platform: 'shopify', shop: 'example-shop', status: 'resolved',
      parcels: [{ trackingNumber: UPS, carrier: 'ups', confidence: 'high' }, { trackingNumber: DHL, carrier: 'dhl', confidence: 'high' }],
    });
    expect(requests.map((request) => `${request.method} ${new URL(request.url).host}${new URL(request.url).pathname}`)).toEqual([
      `GET www.example-shop.it/${ID}/orders/${TOKEN}/authenticate`,
      `GET shopify.com/${ID}/account/orders/${TOKEN}/authenticate`,
      `GET shopify.com/${ID}/account/orders/${TOKEN}`,
      `GET shopify.com/authentication/${ID}/oauth/authorize`,
      `GET shopify.com/${ID}/account/callback`,
      `GET shopify.com/${ID}/account/orders/${TOKEN}`,
      `GET shopify.com/${ID}/account/oauth/token`,
      `POST shopify.com/${ID}/account/customer/api/unstable/graphql`,
    ]);
    // Each host gets its own cookies, on their paths, as a browser sends them.
    expect(requests[1]!.headers.Cookie).toBeUndefined();
    expect(requests[2]!.headers.Cookie).toBe('_shopify_essential=account');
    expect(requests[3]!.headers.Cookie).toBeUndefined();
    expect(requests[4]!.headers.Cookie).toBe('_shopify_essential=account');
    expect(requests[6]!.headers.Cookie).toBe('_shopify_essential=account');
    expect(requests[7]!.headers).toMatchObject({ Authorization: 'shceat_synthetic', 'X-Shopify-Resource-Context': TOKEN });
    expect(JSON.parse(requests[7]!.body!).variables).toEqual({ orderId: `gid://shopify/Order/${TOKEN}` });
    // The session is what a browser keeps, and the account's address.
    expect(JSON.parse(resolution.session!)).toEqual({
      account: ACCOUNT,
      cookies: [
        ['www.example-shop.it', '/', '_shopify_essential', 'shop'],
        ['shopify.com', `/${ID}`, '_shopify_essential', 'account'],
        ['shopify.com', `/authentication/${ID}`, '_shopify_essential', 'auth'],
      ],
    });
  });

  it('asks again as the same browser, and visits the link again only when its token is refused', async () => {
    const session = JSON.stringify({ account: ACCOUNT, cookies: [['shopify.com', `/${ID}`, '_shopify_essential', 'account']] });
    const again = recording([
      [`${ACCOUNT}/oauth/token`, json({ access_token: 'shceat_synthetic' })],
      [`${ACCOUNT}/customer/api/unstable/graphql`, json({ data: { order: { fulfillments: { edges: [] } } } })],
    ]);
    await expect(resolveShopTrackingLink(LINK, { fetcher: again.fetcher, session })).resolves.toEqual({
      platform: 'shopify', shop: 'example-shop', status: 'unresolved', reason: 'no_tracking_yet', session,
    });
    expect(again.requests).toHaveLength(2);
    expect(again.requests[0]!.headers.Cookie).toBe('_shopify_essential=account');

    let tokens = 0;
    const expired = recording([
      [`${ACCOUNT}/oauth/token`, () => (tokens++ ? json({ access_token: 'shceat_synthetic' })() : new Response(null, { status: 401 }))],
      [`${ACCOUNT}/customer/api/unstable/graphql`, json(shipped({ number: UPS, company: 'UPS' }))],
      ...VISIT,
    ]);
    await expect(resolveShopTrackingLink(LINK, { fetcher: expired.fetcher, session })).resolves.toMatchObject({ status: 'resolved' });
    expect(expired.requests).toHaveLength(9);
  });

  it('says why an order names no parcel', async () => {
    const reason = async (answers: [string, (request: Request) => Response][]) =>
      ((await resolveShopTrackingLink(LINK, { fetcher: recording(answers).fetcher })) as { reason?: string }).reason;
    // A sign-in page in the order's place: the link no longer opens the order.
    expect(await reason([[`${SHOP}/`, redirect(`${ACCOUNT}/login?return_to=x`)], [`${ACCOUNT}/login`, page]])).toBe('not_found');
    // A redirect off the shop's and Shopify's hosts.
    expect(await reason([[`${SHOP}/`, redirect('https://elsewhere.example/orders')]])).toBe('unsupported');
    expect(await reason([[`${SHOP}/`, () => new Response(null, { status: 429 })]])).toBe('rate_limited');
    expect(await reason([[`${SHOP}/`, () => new Response(null, { status: 404 })]])).toBe('not_found');
    expect(await reason([...VISIT, [`${ACCOUNT}/oauth/token`, () => new Response(null, { status: 503 })]])).toBe('unavailable');
  });

  it('reads the API\'s answer: shipments, refusals and orders not shipped yet', () => {
    expect(shopifyReplyParcels(shipped({ number: UPS, company: 'Other' }))).toEqual([{ trackingNumber: UPS, carrier: 'ups', confidence: 'high' }]);
    expect(shopifyReplyParcels({ data: { order: { fulfillments: { edges: [{ node: { status: 'OPEN', trackingInformation: [] } }] } } } })).toBe('no_tracking_yet');
    // Three weeks on, the API keeps the tracking from an unsigned visitor.
    expect(shopifyReplyParcels({ errors: [{ message: 'Not available in this authentication state', extensions: { code: 'ACCESS_DENIED' } }] })).toBe('not_found');
    expect(shopifyReplyParcels({ errors: [{ extensions: { code: 'THROTTLED' } }] })).toBe('rate_limited');
    expect(shopifyReplyParcels({ data: { order: null } })).toBe('not_found');
    expect(shopifyReplyParcels({ data: {} })).toBe('unavailable');
  });

  it('follows a shop\'s "View your order" click to the order page, and gives that page back to wait on', async () => {
    const click = `${SHOP}/_t/c/v3/AAAsynthetic`;
    expect(shopTrackingLink(click)).toBeUndefined();
    expect(shopTrackingLink(click, 'Footer')).toBeUndefined();
    for (const words of ['View your order', 'Visualizza il tuo ordine', 'Bestellung ansehen', 'Bestelling bekijken', 'Voir votre commande', 'Ver tu pedido', '查看订单']) {
      expect(shopTrackingLink(click, words), words).toEqual({ platform: 'redirect', url: click });
    }
    const { requests, fetcher } = recording([
      [click, redirect(LINK)],
      [`${ACCOUNT}/oauth/token`, json({ access_token: 'shceat_synthetic' })],
      [`${ACCOUNT}/customer/api/unstable/graphql`, json({ data: { order: { fulfillments: { edges: [] } } } })],
      ...VISIT,
    ]);
    const resolution = await resolveShopTrackingLink(shopTrackingLink(click, 'View your order')!, { fetcher });
    expect(resolution).toMatchObject({
      platform: 'shopify', shop: 'example-shop', status: 'unresolved', reason: 'no_tracking_yet',
      link: { platform: 'shopify', shop: 'example-shop', url: LINK },
    });
    expect(resolution.session).toBeDefined();
    expect(requests[0]!.url).toBe(click);
  });
});
