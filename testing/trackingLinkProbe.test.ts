import { describe, expect, it } from 'vitest';
import { isAlibabaSliderCheck, isCloudflareChallenge, landedAddress, searchPageVerdict, trackingPageVerdict } from './trackingLinkProbe.js';

const route = /^https:\/\/carrier\.example\/tracking(?:\?|$)/;
const marker = /track your parcel/i;
const page = { status: 200, url: 'https://carrier.example/tracking?number=SYNTHETIC1',
  title: 'Parcel tracker', text: 'Track your parcel. Shipment not found.' };

describe('tracking link page validation', () => {
  it('accepts an actual tracker with an unknown/expired shipment', () => {
    expect(trackingPageVerdict(page, route, marker)).toBe('tracking-page');
  });
  it.each([404, 410, 500, 503])('rejects HTTP %s even with a tracking marker', (status) => {
    expect(trackingPageVerdict({ ...page, status }, route, marker)).toBe('broken');
  });
  it('accepts an observed shipment-absence status only with its specific message on the tracker route', () => {
    const absence = { status: 404 as const, marker: /Shipment not found/ };
    expect(trackingPageVerdict({ ...page, status: 404 }, route, marker, absence)).toBe('tracking-page');
    expect(trackingPageVerdict({ ...page, status: 404, text: 'Track your parcel' }, route, marker, absence)).toBe('broken');
    expect(trackingPageVerdict({ ...page, status: 404, url: 'https://carrier.example/' }, route, marker, absence)).toBe('broken');
    expect(trackingPageVerdict({ ...page, status: 410 }, route, marker, absence)).toBe('broken');
  });
  it('does not mistake an ordinary reCAPTCHA footer for a challenge', () => {
    expect(trackingPageVerdict({ ...page, text: page.text + ' Protected by reCAPTCHA.' }, route, marker))
      .toBe('tracking-page');
  });
  it('rejects a soft 404 returned with HTTP 200', () => {
    expect(trackingPageVerdict({ ...page, title: 'Page not found' }, route, marker)).toBe('broken');
  });
  it('rejects a homepage redirect even if navigation includes tracking words', () => {
    expect(trackingPageVerdict({ ...page, url: 'https://carrier.example/' }, route, marker)).toBe('broken');
  });
  it('does not count an empty SPA shell as verified', () => {
    expect(trackingPageVerdict({ ...page, text: '' }, route, marker)).toBe('unverified');
  });
  it.each([200, 403, 429])('reports a challenge (%s) as blocked, never healthy', (status) => {
    expect(trackingPageVerdict({ ...page, status, title: 'Just a moment...' }, route, marker)).toBe('blocked');
  });
  it('reports Amazon\'s bot check, served on the requested route, as blocked', () => {
    const signIn = /^https:\/\/www\.amazon\.com\/ap\/signin/;
    const check = { status: 200, url: 'https://www.amazon.com/ap/signin?openid.mode=checkid_setup', title: 'Amazon.com',
      text: 'Click the button below to continue shopping\nContinue shopping\nConditions of Use\nPrivacy Policy' };
    expect(trackingPageVerdict(check, signIn, /Sign in|Your Orders/i)).toBe('blocked');
  });
  it('knows a reply Alibaba\'s firewall refused for its slider check by its header alone', () => {
    expect(isAlibabaSliderCheck({ 'content-type': 'application/json;charset=UTF-8', bxpunish: '1', bxuuid: 'synthetic' })).toBe(true);
    expect(isAlibabaSliderCheck({ 'content-type': 'application/json;charset=UTF-8', server: 'Tengine/Aserver' })).toBe(false);
  });
  it('knows Cloudflare\'s challenge of the tracker\'s own script or lookup, not of another site\'s', () => {
    const tracker = 'https://myspeedy.speedy.bg/pub/tracking/69000000001';
    const challenge = { 'content-type': 'text/html; charset=UTF-8', 'cf-mitigated': 'challenge' };
    expect(isCloudflareChallenge(tracker, { url: 'https://myspeedy.speedy.bg/rest/public/ui-settings', status: 403, headers: challenge })).toBe(true);
    expect(isCloudflareChallenge('https://www.example.com/track?id=1', { url: 'https://api.example.com/track', status: 403, headers: challenge })).toBe(true);
    expect(isCloudflareChallenge(tracker, { url: 'https://widget.example.net/config', status: 403, headers: challenge })).toBe(false);
    expect(isCloudflareChallenge(tracker, { url: 'https://myspeedy.speedy.bg/rest/public/ui-settings', status: 403, headers: { server: 'cloudflare' } })).toBe(false);
    expect(isCloudflareChallenge(tracker, { url: 'https://myspeedy.speedy.bg/rest/public/ui-settings', status: 200, headers: { server: 'cloudflare' } })).toBe(false);
  });

  it('reports a page titled only "Verification", Europochta\'s bot check, as blocked', () => {
    const check = { status: 200, url: 'https://evropochta.by/', title: 'Verification', text: '' };
    expect(trackingPageVerdict(check, /^https:\/\/evropochta\.by\/\?number=BY080731593842$/, /Отслеживание/)).toBe('blocked');
    expect(searchPageVerdict(check, 0)).toBe('blocked');
    // A tracker whose title merely mentions verification is judged by its content.
    expect(trackingPageVerdict({ ...page, title: 'Parcel verification and tracking' }, route, marker)).toBe('tracking-page');
  });
  it('reports the Hualei picture check, served on the tracking page\'s address, as blocked', () => {
    const check = { status: 200, url: 'http://119.29.253.160:8082/trackIndex.htm', title: '请完成安全验证',
      text: '请完成安全验证\n为了确认不是程序自动查询，请先输入下图中的验证码。\n请输入验证码' };
    expect(trackingPageVerdict(check, /^http:\/\/119\.29\.253\.160:8082\/trackIndex\.htm/, /轨迹查询|跟踪号码/)).toBe('blocked');
  });
  it('reports LogoiX\'s bot check, served on the tracker\'s address, as blocked', () => {
    const check = { status: 200, url: 'https://www.logoix.com/cgi-bin/tnt.pl?q=LIX9000000003',
      title: 'LogoiX - deutsche Lieferadresse, Paketversand und Weiterleitung EU-weit, Lager und Versandservice',
      text: 'Track & Trace von LIX9000000003\nBitte bestätigen Sie, dass Sie kein Bot sind: :)' };
    expect(trackingPageVerdict(check, /^https:\/\/www\.logoix\.com\/cgi-bin\/tnt\.pl\?q=LIX9000000003$/,
      /Verlauf der Sendung LIX9000000003|unbekannte Sendungsnummer/)).toBe('blocked');
  });
  it('reports SiteGround\'s proof-of-work page, which leaves the tracker\'s route with HTTP 200, as blocked', () => {
    const check = { status: 200, url: 'https://suyoukd.com/.well-known/sgcaptcha/?r=%2Findex.php', title: 'Robot Challenge Screen', text: '' };
    expect(trackingPageVerdict(check, /^https:\/\/suyoukd\.com\/index\.php\?/, /走进速优/)).toBe('blocked');
    expect(searchPageVerdict(check, 0)).toBe('blocked');
  });
});

describe('search page validation', () => {
  const search = { status: 200, url: 'https://carrier.example/track', title: 'Track a parcel', text: 'Enter your tracking number' };
  it('accepts a page that shows a field to type a number in', () => {
    expect(searchPageVerdict(search, 1)).toBe('search-page');
  });
  it('rejects a page with no field, such as a desktop-only form or an empty result', () => {
    expect(searchPageVerdict(search, 0)).toBe('broken');
  });
  it('leaves an empty, untitled document unverified', () => {
    expect(searchPageVerdict({ ...search, title: '', text: '' }, 0)).toBe('unverified');
    expect(searchPageVerdict({ ...search, text: '' }, 0)).toBe('broken');
  });
  it.each([404, 410, 500])('rejects HTTP %s even with a field', (status) => {
    expect(searchPageVerdict({ ...search, status }, 1)).toBe('broken');
  });
  it('rejects a soft 404 that keeps the site search', () => {
    expect(searchPageVerdict({ ...search, title: 'Page not found' }, 1)).toBe('broken');
  });
  it.each([403, 412, 429])('reports a challenge (%s) as blocked, never healthy', (status) => {
    expect(searchPageVerdict({ ...search, status, title: 'Access Denied' }, 0)).toBe('blocked');
  });
  it("reports SafeLine's browser check (HTTP 468) as blocked", () => {
    expect(searchPageVerdict({ ...search, status: 468, title: '', text: 'Checking the browser' }, 0)).toBe('blocked');
  });
  it("reports Royale International's CAPTCHA (HTTP 405) as blocked", () => {
    expect(searchPageVerdict({ ...search, status: 405, title: "Let's confirm you are human", text: '' }, 0)).toBe('blocked');
  });
  it('keeps a field shown above a human check', () => {
    expect(searchPageVerdict({ ...search, text: 'Enter your tracking number. Verify you are human.' }, 1)).toBe('search-page');
  });
});

describe('landing address in a failure message', () => {
  it('keeps the origin and path of a redirect, never its query, fragment or credentials', () => {
    expect(landedAddress('https://user:pass@carrier.example:8443/track/done?session=SECRET&challenge=SECRET#SECRET'))
      .toBe('https://carrier.example:8443/track/done');
    expect(landedAddress('chrome-error://chromewebdata/')).toBe('chrome-error://chromewebdata/');
    expect(landedAddress('not an address')).toBe('an unreadable address');
  });
});
