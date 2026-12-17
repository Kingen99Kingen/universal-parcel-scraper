import test from 'node:test';
import assert from 'node:assert/strict';
import { ghanaPostBrowserNumber, ghanaPostHistory, ghanaPostMatches, runGhanaPostBrowser, GHANA_POST_PAGE as PAGE } from './ghana-post-browser.mjs';
const number = 'EE123456785GH', url = PAGE + '?hawb=' + number, capture = { captureResponses: [PAGE] };
const table = (title, rows) => `<table class="grid"><thead><tr><td colspan="4"><span>${title}</span></td></tr><tr><td class="count">&nbsp;</td><td>Date</td><td>Location</td><td>Statment</td></tr></thead><tbody>${
  rows.map(([clock, place, text], i) => `<tr class="odd"><td class="count">${i + 1}.</td><td><span>${clock}</span></td><td><span>${place}</span></td><td><span>${text}</span></td></tr>`).join('')}</tbody></table>`;
// The page closes its form before the divs it opened inside it.
const html = `<html><body><form id="form"><div class="g-recaptcha"><textarea name="g-recaptcha-response">PRIVATE</textarea></div><div><div><input id="hawb" value="PRIVATE"></form></div></div><div>${
  table(`Local Tracking Information for ${number}`, [['Thu, 5 Jan 2023: 02:20:00 PM', 'GENERAL POST OFFICE', 'ITEM RECIEVED AT ORIGIN FACILTY']])}${
  table('Foreign Tracking Information', [['Mon, 9 Jan 2023 13:32:00', '', 'OK: DELIVERY.  Collectd By: ALEX G'], ['Sun, 8 Jan 2023 23:43:00', 'CINCINNATI', 'CR: CLEARANCE RELEASE.']])}</div><script>PRIVATE</script></body></html>`;
const missing = '<html><body><div class="col-md-12"> No tracking information record on parcel. </div></body></html>';
const form = (value = number, extra = '') => new URLSearchParams({ 'g-recaptcha-response': 'PRIVATE', hawb: value, hawbsub: 'Search' }).toString() + extra;
const request = (page, value = number, extra = {}) => ({ url: () => PAGE, method: () => 'POST', frame: () => page.mainFrame(), postData: () => form(value), ...extra });
function fixture({ status = 200, data = html, token = true, delay = 0, cooldown = 0, abort = null, address = PAGE } = {}) {
  const state = { closed: 0, native: 0, checkbox: 0, filled: null, posts: 0, aborted: 0, observerBeforeNavigation: false }; const frame = {};
  let responseHandler, routeHandler;
  const page = { route: async (_, fn) => { routeHandler = fn; }, mainFrame: () => frame, on: (event, fn) => { if (event === 'response') responseHandler = fn; }, off: () => {},
    goto: async () => { state.observerBeforeNavigation = !!responseHandler; return { status: () => 200 }; },
    waitForFunction: async () => {}, frameLocator: () => ({ first: () => ({ locator: () => ({ click: async () => { state.checkbox++; } }) }) }),
    locator: () => ({ fill: async value => { state.filled = value; }, first: () => ({ inputValue: async () => token ? 'PRIVATE' : '' }) }),
    evaluate: async () => {
      const post = request(page, state.filled);
      await routeHandler({ request: () => post, abort: async () => { state.aborted++; }, fallback: async () => { state.posts++; } });
      if (state.aborted) return;
      responseHandler({ request: () => post, url: () => address, status: () => status, headers: () => ({ 'content-type': 'text/html' }),
        body: async () => { if (delay) await new Promise(r => setTimeout(r, delay)); return Buffer.from(data); } });
    } };
  const context = { newPage: async () => page, close: async () => { state.closed++; } };
  return { state, page, options: { url, capture, handle: { browser: { newContext: async () => context } }, tier: 3, maxTimeout: 1000,
    signal: abort, audioBackoff: { remainingMs: async () => cooldown, block: () => {} }, solveNativeCaptcha: async () => { state.native++; } } };
}
test('requires the exact guest marker, whole input and capture endpoint', () => {
  assert.equal(ghanaPostBrowserNumber(url, capture), number);
  for (const u of [url + '&x=1', url + '&hawb=' + number, url + '#x', url.replace('https://', 'https://user@'), url.replace('tracklocal', 'track'), url.replace(number, 'short'), url.replace(number, number.toLowerCase())]) {
    assert.equal(ghanaPostBrowserNumber(u, capture), null, u);
  }
  assert.equal(ghanaPostBrowserNumber(url, { captureResponses: [PAGE, PAGE] }), null);
});
test('projects both tables row by row, without the form or its verification', () => {
  const result = ghanaPostHistory(html, number);
  assert.equal(result.kind, 'history'); assert.equal(result.number, number);
  assert.deepEqual(result.local, [{ clock: 'Thu, 5 Jan 2023: 02:20:00 PM', location: 'GENERAL POST OFFICE', statement: 'ITEM RECIEVED AT ORIGIN FACILTY' }]);
  assert.deepEqual(result.foreign.map(row => row.statement), ['OK: DELIVERY. Collectd By: ALEX G', 'CR: CLEARANCE RELEASE.']);
  assert(!JSON.stringify(result).includes('PRIVATE'));
  assert.deepEqual(ghanaPostHistory(html, 'EE123456794GH'), { kind: 'identity_mismatch' });
  assert.deepEqual(ghanaPostHistory(html.replace('</body>', table('Other', []) + '</body>'), number), { kind: 'schema' });
});
test('only the explicit missing notice is a negative result', () => {
  assert.deepEqual(ghanaPostHistory(missing, number), { kind: 'not_found' });
  assert.deepEqual(ghanaPostHistory('<html><body>Please complete the reCAPTCHA.</body></html>', number), { kind: 'challenge' });
  assert.deepEqual(ghanaPostHistory('<html><body>Service unavailable</body></html>', number), { kind: 'unconfirmed' });
  assert.deepEqual(ghanaPostHistory(missing.replace('<div', '<div hidden'), number), { kind: 'unconfirmed' });
});
test('binds the whole native main-frame POST and its fresh answer', () => {
  const f = fixture(); assert(ghanaPostMatches(request(f.page), f.page, number));
  for (const r of [request(f.page, number.slice(0, -1)), request(f.page, number, { method: () => 'GET' }), request(f.page, number, { frame: () => ({}) }),
    request(f.page, number, { postData: () => new URLSearchParams({ hawb: number }).toString() }), request(f.page, number, { postData: () => form(number, '&hawb=' + number) }),
    request(f.page, number, { postData: () => form(number, '&other=1') })]) assert(!ghanaPostMatches(r, f.page, number));
});
test('captures the verified POST and its number-bound page after delayed decoding', async () => {
  const f = fixture({ delay: 10 }); const r = await runGhanaPostBrowser(f.options);
  assert(f.state.observerBeforeNavigation); assert.equal(f.state.native, 1); assert.equal(f.state.posts, 1); assert.equal(f.state.closed, 1);
  assert.equal(r.capturedResponses.length, 1); assert.deepEqual(JSON.parse(r.capturedResponses[0].body), ghanaPostHistory(html, number));
  assert.equal(r.html, ''); assert.deepEqual(r.cookies, []); assert(!JSON.stringify(r).includes('PRIVATE'));
  const m = fixture({ data: missing }); assert.deepEqual(JSON.parse((await runGhanaPostBrowser(m.options)).capturedResponses[0].body), { kind: 'not_found' });
});
test('keeps status refusals separate from history', async () => {
  for (const status of [403, 429, 503]) {
    const f = fixture({ status }); const r = await runGhanaPostBrowser(f.options);
    assert.equal(r.capturedResponses.at(-1).status, status); assert.equal(r.capturedResponses.at(-1).body, null); assert.equal(f.state.closed, 1);
  }
});
test('does not submit without verification, and never overrides the audio pause', async () => {
  const f = fixture({ token: false, cooldown: 1000 }); const r = await runGhanaPostBrowser(f.options);
  assert.equal(f.state.native, 0); assert.equal(f.state.checkbox, 1); assert.equal(f.state.posts, 0); assert.equal(r.capturedResponses.length, 0); assert.equal(f.state.closed, 1);
});
test('rejects a reply from another address without reading its body', async () => {
  const f = fixture({ address: 'https://other.invalid/' }); const r = await runGhanaPostBrowser(f.options);
  assert.equal(r.capturedResponses[0].error, 'unexpected-redirect'); assert.equal(r.capturedResponses[0].body, null); assert.equal(f.state.closed, 1);
});
test('deadline and cancellation close the context and discard unfinished bodies', async () => {
  const f = fixture({ delay: 100 }); f.options.maxTimeout = 30; const r = await runGhanaPostBrowser(f.options);
  assert.equal(f.state.closed, 1); assert.equal(r.capturedResponses.at(-1).body, null);
  const c = new AbortController(); c.abort(); const g = fixture({ abort: c.signal }); await runGhanaPostBrowser(g.options); assert.equal(g.state.posts, 0);
});
