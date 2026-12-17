import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { BUFFALO_PAGE, buffaloBrowserRequest, buffaloPageUrl, buffaloReplyKind, isBuffaloLookup, readBuffaloCode, redactBuffaloReply,
  runBuffaloBrowser } from './buffalo-ex-browser.mjs';

const number = 'BUFZA0000000001YQ';
const digits = '1234';
const url = `${buffaloPageUrl(number)}#trawl-phone-digits=${digits}`;
const capture = { captureResponses: [BUFFALO_PAGE] };
const tip = (kind, text) => `<div class="tracking_tips${kind ? ` ${kind}` : ''}" style="">${text}</div>`;
const form = (tips = '') => '<form action="/tracks.html" method="post" novalidate><input type="hidden" name="_csrf" value="SESSION">'
  + `<input type="text" name="order" class="inp" id="so-order" value="${number}" maxlength="25" />`
  + `<input type="text" class="inp" id="tracking-phone" name="phone" value="${digits}" maxlength="4" />`
  + '<div class="tracking_tips tracking_captcha_tip" style="display:none"></div>'
  + '<input type="hidden" name="turnstile_token" id="turnstile-token" value="TOKEN">'
  + `<div class="tracking_tips tracking_turnstile_tip" style="display:none"></div>${tips}</form><div class="buffalo_tracking_wrapper"></div>`;
const WRONG_CODE = form(tip('tracking_captcha_tip', 'Incorrect captcha'));
const NO_TRACE = form(tip('', "Sorry, no trace information was found for this waybill. Please verify the waybill number or the last 4 digits of the recipient's phone number and try again!"));

test('accepts only the whole number with four phone digits on the official page', () => {
  assert.deepEqual(buffaloBrowserRequest(url, capture), { number, digits });
  for (const candidate of [buffaloPageUrl(number), `${buffaloPageUrl(number)}#trawl-phone-digits=123`, `${url}&x=1`,
    url.replace(number, 'BUFZA-1'), url.replace('www.buffaloex.com', 'example.test'), url.replace('https:', 'http:'),
    url.replace('order=', 'orders='), `${BUFFALO_PAGE}?order=${number}&order=${number}#trawl-phone-digits=${digits}`]) {
    assert.equal(buffaloBrowserRequest(candidate, capture), null, candidate);
  }
  assert.equal(buffaloBrowserRequest(url, { captureResponses: [`${BUFFALO_PAGE}?x=1`] }), null);
  assert.equal(buffaloBrowserRequest(url, { captureResponses: [BUFFALO_PAGE, BUFFALO_PAGE] }), null);
});

const post = (fields) => new URLSearchParams({ _csrf: 'SESSION', order: number, phone: digits, captcha: 'abcde', captcha_id: 'ab'.repeat(20),
  turnstile_token: '', ...fields }).toString();
const request = (body, { method = 'POST', address = BUFFALO_PAGE, frame, navigation = true } = {}) => ({
  url: () => address, method: () => method, frame: () => frame, postData: () => body, isNavigationRequest: () => navigation });

test("binds only the form's post of the whole number and these digits", () => {
  const mainFrame = {}, page = { mainFrame: () => mainFrame };
  const ok = (body, options) => isBuffaloLookup(request(body, { frame: mainFrame, ...options }), number, digits, page);
  assert.equal(ok(post()), true);
  assert.equal(ok(new URLSearchParams({ _csrf: 'S', order: number, phone: digits }).toString()), true);
  assert.equal(ok(post({ order: 'BUFZA0000000002YQ' })), false);
  assert.equal(ok(post({ phone: '4321' })), false);
  assert.equal(ok(`${post()}&order=${number}`), false);
  assert.equal(ok(`${post()}&extra=1`), false);
  assert.equal(ok(new URLSearchParams({ order: number, phone: digits }).toString()), false);
  assert.equal(ok(post(), { method: 'GET' }), false);
  assert.equal(ok(post(), { address: `${BUFFALO_PAGE}?x=1` }), false);
  assert.equal(ok(post(), { navigation: false }), false);
  assert.equal(isBuffaloLookup(request(post(), { frame: {} }), number, digits, page), false);
});

test('tells a refused code or Turnstile token from a reply, and leaves no posted value in it', () => {
  assert.equal(buffaloReplyKind(WRONG_CODE), 'captcha');
  assert.equal(buffaloReplyKind(form(tip('tracking_turnstile_tip', 'Security check failed, please try again'))), 'turnstile');
  assert.equal(buffaloReplyKind(NO_TRACE), 'reply');
  assert.equal(buffaloReplyKind(form()), 'reply');
  const redacted = redactBuffaloReply(NO_TRACE);
  assert.ok(!redacted.includes(digits) && !redacted.includes('SESSION') && !redacted.includes('TOKEN'));
  assert.ok(redacted.includes(`value="${number}"`) && redacted.includes('no trace information'));
});

function worker(output, code = 0) {
  const calls = [];
  const spawnWorker = (exe, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough(); child.stdin = new PassThrough(); child.kill = () => {};
    let input = '';
    child.stdin.on('data', part => { input += part; });
    child.stdin.on('finish', () => {
      calls.push({ exe, args, options, input });
      setImmediate(() => { child.stdout.end(output); child.emit('close', code); });
    });
    return child;
  };
  return { spawnWorker, calls };
}

test('reads one code through a bounded local process', async () => {
  const image = Buffer.from('PNG');
  const ok = worker('"x3k9q"\n');
  assert.equal(await readBuffaloCode(image, undefined, 5000, ok), 'x3k9q');
  assert.equal(ok.calls[0].exe, '/opt/zto-ocr/bin/python');
  assert.ok(ok.calls[0].args[0].endsWith('/trawl/buffalo-ex-ocr.py'));
  assert.equal(JSON.parse(ok.calls[0].input), image.toString('base64'));
  assert.equal(await readBuffaloCode(image, undefined, 5000, worker('null\n')), null);
  assert.equal(await readBuffaloCode(image, undefined, 5000, worker('"x3k9"\n')), null);
  assert.equal(await readBuffaloCode(image, undefined, 5000, worker('"x3k9q"\n', 1)), null);
  assert.equal(await readBuffaloCode(image, undefined, 500, worker('"x3k9q"\n')), null);
  assert.equal(await readBuffaloCode(Buffer.alloc(200_000), undefined, 5000, worker('"x3k9q"\n')), null);
});

/** The tracking page as the browser would run it: each open, refresh and post asks the status, then loads that code's image. */
function fixture({ replies, answers, captchaRequired = true }) {
  const handlers = {}, state = { closed: 0, posts: [], fills: {}, refreshes: 0, aborted: 0, analytics: 0, opened: 0 };
  const mainFrame = {};
  const routes = [];
  let serial = 0, shownId = '';
  const respond = (address, method, { status = 200, json, body, frame = mainFrame, postBody } = {}) => handlers.response?.({
    url: () => address, status: () => status, headers: () => ({ 'content-type': 'text/html; charset=UTF-8', 'set-cookie': 'PRIVATE' }),
    request: () => request(postBody, { method, address, frame }), json: async () => json, body: async () => Buffer.from(body ?? ''),
  });
  const ask = () => setTimeout(() => {
    const id = (++serial).toString(16).padStart(40, '0');
    shownId = captchaRequired ? id : '';
    respond(`https://www.buffaloex.com/track-captcha-status.html?_=${serial}`, 'GET',
      { json: { captchaRequired, captchaId: captchaRequired ? id : '', turnstileRequired: false, turnstilePaused: false, turnstileSiteKey: '' } });
    if (captchaRequired) respond(`https://www.buffaloex.com/track-captcha-image.html?captcha_id=${id}&_=${serial}`, 'GET', { body: `IMAGE${serial}` });
  }, 2);
  const page = {
    on: (name, fn) => { handlers[name] = fn; }, off: name => { delete handlers[name]; },
    route: async (pattern, fn) => { routes.push([pattern, fn]); },
    goto: async () => { state.opened++; ask(); return { status: () => 200 }; },
    url: () => BUFFALO_PAGE, bringToFront: async () => {}, mainFrame: () => mainFrame, frames: () => [],
    mouse: { click: async () => {} },
    waitForTimeout: async ms => { await new Promise(resolve => setTimeout(resolve, Math.min(ms, 10))); },
    $eval: async selector => (selector.startsWith('#tracking-captcha ') ? shownId : false),
    fill: async (selector, value) => { state.fills[selector] = value; },
    click: async selector => {
      if (selector === '#tracking-captcha-refresh') { state.refreshes++; ask(); return; }
      assert.equal(selector, '.so-order-sub');
      const body = new URLSearchParams({ _csrf: 'SESSION', order: state.fills['#so-order'], phone: state.fills['#tracking-phone'],
        ...(captchaRequired ? { captcha: state.fills['.tracking-captcha-answer'], captcha_id: shownId } : {}), turnstile_token: '' }).toString();
      // The page's analytics ask first; the route stops them.
      for (const [pattern, fn] of routes) if (pattern.test('https://connect.facebook.net/en_US/fbevents.js')) {
        await fn({ request: () => request(null, { method: 'GET' }), abort: async () => { state.analytics++; }, fallback: async () => {} });
      }
      let allowed = true;
      const [, route] = routes.find(([pattern]) => pattern.test(BUFFALO_PAGE));
      await route({ request: () => request(body, { frame: mainFrame }), abort: async () => { allowed = false; state.aborted++; }, fallback: async () => {} });
      if (!allowed) return;
      state.posts.push(Object.fromEntries(new URLSearchParams(body)));
      const reply = replies.shift();
      setTimeout(() => { respond(BUFFALO_PAGE, 'POST', { postBody: body, ...reply }); ask(); }, 2);
    },
  };
  const options = { url, capture, tier: 3, maxTimeout: 5000,
    handle: { browser: { newContext: async () => ({ newPage: async () => page, close: async () => { state.closed++; } }) } },
    installPolicy: async () => {}, readCode: async image => answers.shift()?.(image) ?? null };
  return { options, state };
}

test('reads the code, posts the form once more after a refused code and returns each reply without the digits', async () => {
  const seen = [];
  const { options, state } = fixture({ replies: [{ body: WRONG_CODE }, { body: NO_TRACE }],
    answers: [image => { seen.push(String(image)); return 'aaaaa'; }, () => null, image => { seen.push(String(image)); return 'bbbbb'; }] });
  const result = await runBuffaloBrowser(options);
  assert.equal(result.reason, 'buffalo-ex-reply');
  assert.equal(result.effectiveUrl, buffaloPageUrl(number));
  assert.equal(result.statusCode, 200);
  assert.deepEqual(state.posts.map(p => [p.order, p.phone, p.captcha]), [[number, digits, 'aaaaa'], [number, digits, 'bbbbb']]);
  assert.equal(state.refreshes, 1);
  assert.deepEqual(seen, ['IMAGE1', 'IMAGE3']);
  assert.equal(result.capturedResponses.length, 2);
  for (const row of result.capturedResponses) {
    assert.equal(row.url, BUFFALO_PAGE); assert.equal(row.trackingNumberSubmitted, number); assert.equal(row.phoneDigitsSubmitted, true);
    assert.deepEqual(Object.keys(row.headers), ['content-type']); assert.equal(row.kind, undefined);
    assert.ok(!row.body.includes(`value="${digits}"`) && !row.body.includes('SESSION'));
  }
  assert.match(result.capturedResponses[1].body, /no trace information/);
  assert.equal(state.closed, 1);
  assert.equal(state.analytics, 2);
});

test('posts without a code when the page asks none', async () => {
  const { options, state } = fixture({ captchaRequired: false, replies: [{ body: NO_TRACE }], answers: [] });
  const result = await runBuffaloBrowser(options);
  assert.equal(result.reason, 'buffalo-ex-reply');
  assert.deepEqual(state.posts.map(p => [p.order, p.phone, p.captcha]), [[number, digits, undefined]]);
});

test('keeps an HTTP refusal of the post without its page', async () => {
  const { options } = fixture({ replies: [{ status: 418, body: 'blocked' }], answers: [() => 'aaaaa'] });
  const result = await runBuffaloBrowser(options);
  assert.equal(result.reason, 'buffalo-ex-reply');
  assert.deepEqual(result.capturedResponses.map(row => [row.status, row.body]), [[418, null]]);
});

test('stops after four refused codes and after eight images it cannot read', async () => {
  const refused = fixture({ replies: Array.from({ length: 6 }, () => ({ body: WRONG_CODE })), answers: Array.from({ length: 6 }, () => () => 'aaaaa') });
  const result = await runBuffaloBrowser(refused.options);
  assert.equal(result.reason, 'buffalo-ex-captcha_refused');
  assert.equal(refused.state.posts.length, 4);
  const unreadable = fixture({ replies: [], answers: [] });
  const none = await runBuffaloBrowser(unreadable.options);
  assert.equal(none.reason, 'buffalo-ex-captcha_unreadable');
  assert.equal(unreadable.state.posts.length, 0);
  assert.equal(unreadable.state.refreshes, 7);
});

test('is installed in the browser service', () => {
  const install = readFileSync(new URL('./install.mjs', import.meta.url), 'utf8');
  assert.match(install, /if \(carrierPage && buffaloBrowserRequest\(url, capture\)\) return await runBuffaloBrowser\(\{ \.\.\.carrierRun, signal: budget\.signal \}\)/);
  assert.ok(install.includes('import { buffaloBrowserRequest, runBuffaloBrowser } from "../utils/buffalo-ex-browser.mjs"'));
  const docker = readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8');
  for (const file of ['buffalo-ex-browser.mjs', 'buffalo-ex-ocr.py']) assert.ok(docker.includes(`COPY ${file} /app/packages/tiers/src/utils/${file}`));
});
