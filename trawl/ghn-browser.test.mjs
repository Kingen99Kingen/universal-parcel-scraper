import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GHN_VERIFY, ghnBrowserNumber, ghnPageUrl, isGhnVerify, projectGhnVerify, runGhnBrowser } from './ghn-browser.mjs';

const code = 'GZZZ0042';
const url = ghnPageUrl(code);
const capture = { captureResponses: [GHN_VERIFY] };
const GATEWAY = 'https://fe-online-gateway.ghn.vn/order-tracking/public-api';
const LOOKUPS = [`${GATEWAY}/client/tracking-logs`, `${GATEWAY}/client/call-logs?order_code=${code}`,
  `${GATEWAY}/client/sms-logs?order_code=${code}`, `${GATEWAY}/tools/repush-orders`];
const body = (orderCode = code) => JSON.stringify({ order_code: orderCode });
const PASS = JSON.stringify({ code: 200, message: 'Success', code_message: '', data: { captcha_pass: 'v1.synthetic-pass', expires_in: 600, private: 'PRIVATE' } });
const REFUSED = JSON.stringify({ code: 400, message: 'PRIVATE', code_message: 'CAPTCHA_VERIFY_FAIL', data: null });

function fixture({ replies = [[200, PASS]], verifyCode = code, enabled = true, widget = true, pageStatus = 200, wait = 'ok', formCode = code } = {}) {
  const handlers = {}, state = { closed: 0, clicks: 0, submits: 0, policy: 0, aborted: 0, routed: 0, typed: [], waits: 0, sent: [] };
  const mainFrame = {};
  let route, open = enabled, phone = '';
  const request = (address, post, headers = {}) => ({ url: () => address, method: () => 'POST', frame: () => mainFrame,
    headers: () => headers, postData: () => post });
  // The page's requests pass its route first, as the browser would send them.
  const send = async (address, post, headers, reply) => {
    let allowed = true;
    state.sent.push(address);
    await route({ request: () => request(address, post, headers), abort: async () => { allowed = false; state.aborted++; },
      fallback: async () => { state.routed++; } });
    if (allowed && reply) handlers.response({ url: () => address, status: () => reply[0], request: () => request(address, post, headers),
      headers: () => ({ 'content-type': 'application/json', 'set-cookie': 'PRIVATE', 'x-ratelimit-remaining': '9' }), body: async () => Buffer.from(reply[1]) });
  };
  // Submitting verifies the token, then looks the parcel up with the pass, as the page does.
  const submit = async () => {
    state.submits++;
    const reply = replies.shift();
    await send(GHN_VERIFY, body(verifyCode), { 'cloudflare-captcha-token': 'TOKEN', token: '' }, reply);
    if (reply?.[0] === 200 && JSON.parse(reply[1]).data?.captcha_pass) {
      for (const address of LOOKUPS) await send(address, JSON.stringify({ order_code: code, phone_verify: 'HASH' }), {}, [200, '{}']);
    }
  };
  const locators = {
    '#tpOrderCode': { waitFor: async () => {}, inputValue: async () => formCode, count: async () => 1 },
    '#tpPhone': { inputValue: async () => phone, fill: async (value) => { phone = value; state.typed.push(value); }, count: async () => 1 },
    'form.tp-search-form button.tp-primary-button[type="submit"]': { count: async () => 1, isEnabled: async () => open,
      click: async () => { await submit(); } },
    '.captcha-widget-error button.captcha-widget-retry': { isVisible: async () => false, click: async () => {} },
  };
  const frame = { url: () => 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', parentFrame: () => mainFrame,
    frameElement: async () => ({ boundingBox: async () => ({ x: 500, y: 330, width: 300, height: 65 }) }) };
  const page = { on: (name, fn) => { handlers[name] = fn; }, off: (name) => { delete handlers[name]; },
    route: async (_pattern, fn) => { route = fn; },
    goto: async () => { await send('https://online-gateway.ghn.vn/internal/public-api/config/notify', '{}', {}, [200, '{}']); return { status: () => pageStatus }; },
    url: () => url, bringToFront: async () => {}, mainFrame: () => mainFrame, frames: () => (widget ? [frame] : []),
    locator: (selector) => locators[selector],
    evaluate: async () => 'Mozilla/5.0 Camoufox',
    mouse: { click: async () => { state.clicks++; open = true; } },
    waitForTimeout: async (ms) => { await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 10))); },
  };
  const options = { url, capture, tier: 3, maxTimeout: 3000, nudgeAfterMs: 0,
    waitCloudflare: async () => { state.waits++; return wait; },
    handle: { browser: { newContext: async () => ({ newPage: async () => page, close: async () => { state.closed++; } }) } },
    installPolicy: async () => { state.policy++; } };
  return { options, handlers, state };
}

test('accepts only the whole order code on the official page and the exact verification', () => {
  assert.equal(ghnBrowserNumber(url, capture), code);
  for (const candidate of [`${url}&extra=1`, `${url}#x`, url.replace(code, `${code}x`), url.replace('donhang.ghn.vn', 'example.test'),
    url.replace('https:', 'http:'), url.replace(code, 'gzzz0042'), url.replace('order_code=', 'code='), url.replace(code, 'GZ-0042'), 'not a url']) {
    assert.equal(ghnBrowserNumber(candidate, capture), null);
  }
  assert.equal(ghnBrowserNumber(url, { captureResponses: [`${GHN_VERIFY}?x=1`] }), null);
  assert.equal(ghnBrowserNumber(url, { captureResponses: [GHN_VERIFY, GHN_VERIFY] }), null);
  assert.equal(ghnBrowserNumber(url, { captureResponses: [LOOKUPS[0]] }), null);
});

test('binds only the page\'s verification of the whole order code with its token', () => {
  const mainFrame = {}, page = { mainFrame: () => mainFrame };
  const request = (address, post, { method = 'POST', frame = mainFrame, headers = { 'cloudflare-captcha-token': 'TOKEN' } } = {}) => ({
    url: () => address, method: () => method, frame: () => frame, headers: () => headers, postData: () => post });
  assert.equal(isGhnVerify(request(GHN_VERIFY, body()), code, page), true);
  for (const candidate of [request(GHN_VERIFY, body('GZZZ0043')), request(GHN_VERIFY, JSON.stringify({ order_code: code, phone: '0042' })),
    request(GHN_VERIFY, JSON.stringify([code])), request(GHN_VERIFY, 'x'), request(GHN_VERIFY, body(), { method: 'GET' }),
    request(GHN_VERIFY, body(), { frame: {} }), request(GHN_VERIFY, body(), { headers: {} }), request(`${GHN_VERIFY}?x=1`, body()),
    request(LOOKUPS[0], body())]) {
    assert.equal(isGhnVerify(candidate, code, page), false);
  }
});

test('keeps the pass, its lifetime and a refusal\'s code and nothing else', () => {
  assert.deepEqual(JSON.parse(projectGhnVerify(JSON.parse(PASS))),
    { code: 200, code_message: '', data: { captcha_pass: 'v1.synthetic-pass', expires_in: 600 } });
  assert.deepEqual(JSON.parse(projectGhnVerify(JSON.parse(REFUSED))), { code: 400, code_message: 'CAPTCHA_VERIFY_FAIL' });
  assert.equal(projectGhnVerify([]), 'null');
});

test('submits a placeholder, captures the pass and lets none of the page\'s lookups out', async () => {
  const active = fixture();
  const result = await runGhnBrowser(active.options);
  assert.equal(result.reason, 'ghn-pass');
  assert.equal(result.userAgent, 'Mozilla/5.0 Camoufox');
  assert.deepEqual(active.state.typed, ['0000']);
  assert.equal(active.state.submits, 1);
  assert.equal(result.capturedResponses.length, 1);
  const row = result.capturedResponses[0];
  assert.equal(row.trackingNumberSubmitted, code);
  assert.equal(JSON.parse(row.body).data.captcha_pass, 'v1.synthetic-pass');
  assert.equal(row.headers['x-ratelimit-remaining'], '9');
  assert.equal('pass' in row, false);
  // The notification on load and every lookup after the pass are aborted; only the verification goes out.
  assert.equal(active.state.routed, 1);
  assert.equal(active.state.aborted, 1 + LOOKUPS.length);
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  assert.equal(active.state.closed, 1); assert.equal(active.state.policy, 1);
  assert.deepEqual(Object.keys(active.handlers), []);
});

test('clicks the widget when the form waits for its token', async () => {
  const active = fixture({ enabled: false });
  const result = await runGhnBrowser(active.options);
  assert.equal(active.state.clicks, 1);
  assert.equal(result.reason, 'ghn-pass');
});

test('tries a refused token once more, then stops', async () => {
  const again = await runGhnBrowser(fixture({ replies: [[400, REFUSED], [200, PASS]] }).options);
  assert.equal(again.reason, 'ghn-pass');
  assert.equal(again.capturedResponses.length, 2);
  const active = fixture({ replies: [[400, REFUSED], [400, REFUSED], [200, PASS]] });
  const refused = await runGhnBrowser(active.options);
  assert.equal(refused.reason, 'ghn-refused');
  assert.equal(active.state.submits, 2);
  assert.equal(JSON.parse(refused.capturedResponses.at(-1).body).code_message, 'CAPTCHA_VERIFY_FAIL');
});

test('lets no verification of another order code through', async () => {
  const active = fixture({ verifyCode: 'GZZZ0043' });
  const result = await runGhnBrowser(active.options);
  assert.equal(active.state.routed, 0);
  assert.equal(result.capturedResponses.length, 0);
  assert.equal(result.reason, 'ghn-verification_unfinished');
});

test('keeps a refusal\'s status without its page', async () => {
  const result = await runGhnBrowser(fixture({ replies: [[403, '<title>Attention Required! PRIVATE']] }).options);
  assert.equal(result.capturedResponses.at(-1).status, 403);
  assert.equal(result.capturedResponses.at(-1).body, null);
  assert.equal(result.reason, 'ghn-refused');
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
});

test('waits out the page\'s Cloudflare check, and reports it when it stays', async () => {
  const passed = fixture({ pageStatus: 403 });
  assert.equal((await runGhnBrowser(passed.options)).reason, 'ghn-pass');
  assert.equal(passed.state.waits, 1);
  const blocked = fixture({ pageStatus: 403, wait: 'timeout' });
  const result = await runGhnBrowser(blocked.options);
  assert.equal(result.reason, 'ghn-page_unverified');
  assert.equal(result.statusCode, 403);
  assert.equal(blocked.state.submits, 0);
});

test('submits nothing when the form holds another code', async () => {
  const active = fixture({ formCode: 'GZZZ0043' });
  const result = await runGhnBrowser(active.options);
  assert.equal(result.reason, 'ghn-runtime');
  assert.equal(active.state.submits, 0);
});

test('ends unfinished when the token never comes and no widget can be clicked', async () => {
  const active = fixture({ enabled: false, widget: false });
  const result = await runGhnBrowser(active.options);
  assert.equal(active.state.clicks, 0);
  assert.equal(active.state.submits, 0);
  assert.equal(result.reason, 'ghn-verification_unfinished');
  assert.equal(result.capturedResponses.length, 0);
});
