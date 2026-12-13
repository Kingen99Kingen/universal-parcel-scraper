import { describe, expect, it, vi } from 'vitest';
import { resolveShopTrackingLink, shopTrackingLink, shopTrackingLinks } from './index.js';

// A public scan of an Amazon short link and the Share tracking link it redirects to:
// https://urlscan.io/result/01a21de5-a068-754c-8712-c3936b05b5a0/
const SHORT = 'https://a.co/d/04nldv8j';
const TOKEN = '30a7b873-0aee-428d-914a-17f5ee14b258';
const SHARED = `https://www.amazon.com/progress-tracker/package/share/?unauthenticated=1&vt=SHARED_PACKAGE_TRACKING&ref=ppx_pt2_mob_ap_st_rcpt&shareToken=${TOKEN}`;
const redirect = (location: string, status = 301) => new Response('{}', { status, headers: { Location: location } });

describe("Amazon's short links", () => {
  it('takes the short links of every region, without words, and nothing else on their hosts', () => {
    for (const link of [SHORT, 'https://amzn.eu/d/3xGkP2a', 'https://amzn.asia/d/9QwErTy', 'https://amzn.in/d/aBcDeF1', 'http://a.co/d/04nldv8j/']) {
      expect(shopTrackingLink(link), link).toEqual({ platform: 'amazon', url: link.replace('http:', 'https:') });
    }
    for (const written of [`${SHORT}?ref=share`, 'https://user@a.co/d/04nldv8j', 'https://www.a.co:8443/d/04nldv8j#top']) {
      expect(shopTrackingLink(written), written).toEqual({ platform: 'amazon', url: SHORT });
    }
    expect(shopTrackingLinks(`Track my package: ${SHORT}`)).toEqual([{ platform: 'amazon', url: SHORT }]);
    for (const other of ['https://a.co/04nldv8j', 'https://a.co/d/', 'https://a.co/d/04nl', 'https://amzn.to/3xGkP2a', 'https://a.co.example/d/04nldv8j',
      'https://amzn.eu/d/04nldv8j/extra', 'https://a.co@example.test/d/04nldv8j']) {
      expect(shopTrackingLink(other), other).toBeUndefined();
    }
  });

  it('reads the Share tracking link one redirect leads to, without loading it, and keeps it with the parcel', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => redirect(SHARED));
    await expect(resolveShopTrackingLink(SHORT, { fetcher })).resolves.toEqual({
      platform: 'amazon', status: 'resolved',
      parcels: [{ trackingNumber: TOKEN, carrier: 'amazon-order', confidence: 'high', trackingUrl: SHARED }],
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toBe(SHORT);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it("names no parcel for a product's or a list's short link, an unknown one, or Amazon's robot check", async () => {
    const answer = async (response: Response) => resolveShopTrackingLink(SHORT, { fetcher: vi.fn<typeof fetch>(async () => response) });
    await expect(answer(redirect('https://www.amazon.com/dp/B0EXAMPLE1?ref=cm_sw_r'))).resolves.toEqual({ platform: 'amazon', status: 'unresolved', reason: 'unsupported' });
    await expect(answer(redirect('https://www.amazon.com/hz/wishlist/ls/EXAMPLE'))).resolves.toMatchObject({ reason: 'unsupported' });
    await expect(answer(redirect(SHARED.replace('https:', 'http:')))).resolves.toMatchObject({ reason: 'unsupported' });
    await expect(answer(new Response('Not found', { status: 404 }))).resolves.toMatchObject({ reason: 'not_found' });
    await expect(answer(new Response('<form action="/errors/validateCaptcha"></form>', { status: 503 }))).resolves.toMatchObject({ reason: 'refused' });
    await expect(answer(new Response('<html></html>'))).resolves.toMatchObject({ reason: 'unsupported' });
    await expect(resolveShopTrackingLink(SHORT, { fetcher: vi.fn<typeof fetch>(async () => { throw new TypeError('network'); }) }))
      .resolves.toEqual({ platform: 'amazon', status: 'unresolved', reason: 'unavailable' });
  });

  it("reads a mailing tool's redirect to a short link as the short link", async () => {
    const click = 'https://links.example-shop.com/ls/click?upn=abc';
    const fetcher = vi.fn<typeof fetch>(async (url) => redirect(String(url) === click ? SHORT : SHARED));
    await expect(resolveShopTrackingLink(shopTrackingLink(click, 'Track your package')!, { fetcher })).resolves.toMatchObject({
      status: 'resolved', parcels: [{ trackingNumber: TOKEN, carrier: 'amazon-order', trackingUrl: SHARED }],
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
