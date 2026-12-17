import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEST_MY_API, bestMyBrowserNumber, bestMyPageUrl, isBestMyLookup, projectBestMyReply, runBestMyBrowser } from './best-express-my-browser.mjs';

const number = '60850000000001';
const url = bestMyPageUrl(number);
const capture = { captureResponses: [BEST_MY_API] };
const VERIFIED = `${BEST_MY_API}?captchaProvider=cloudflare&captchaToken=TOKEN`;
const body = (id = number) => JSON.stringify({ expressIds: [id] });
const RISK = JSON.stringify({ riskCfg: { providers: 'cloudflare' }, success: false, errorCode: 'risk_001', message: 'GW-0000: request has risk!' });
const REPLY = JSON.stringify({ success: true, message: null, data: { expressList: [{ expressId: number, currentScanType: 'Sign',
  expressUser: { senderName: null, addresseeName: null, addresseeProvName: null, phone: 'PRIVATE' }, recGoodsManPhone: 'PRIVATE',
  traceCoordinateList: [{ lat: 'PRIVATE' }],
  traceDetails: [{ seqNum: 1, acceptTime: 1767225600000, acceptAddress: 'Kajang', remark: 'Kajang【SGKJG04】,Pickup', scanTypeCode: '01',
    scanPhone: 'PRIVATE', contactPhone: 'PRIVATE' }] }], notMatchCodeList: [] } });

function fixture({ second = [VERIFIED, body(), 200, REPLY], widget = true } = {}) {
  const handlers = {}, state = { closed: 0, clicks: 0, policy: 0, aborted: 0, routed: 0 };
  const mainFrame = {};
  let route;
  const request = (address, post) => ({ url: () => address, method: () => 'POST', frame: () => mainFrame, postData: () => post });
  // The page's own lookups pass its route first, as the browser would send them.
  const send = async ([address, post, status, text]) => {
    let allowed = true;
    await route({ request: () => request(address, post), abort: async () => { allowed = false; state.aborted++; }, fallback: async () => { state.routed++; } });
    if (allowed) handlers.response({ url: () => address, status: () => status, headers: () => ({ 'set-cookie': 'PRIVATE' }),
      request: () => request(address, post), body: async () => Buffer.from(text) });
  };
  const frame = { url: () => 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', parentFrame: () => mainFrame,
    frameElement: async () => ({ boundingBox: async () => ({ x: 500, y: 330, width: 273, height: 65 }) }) };
  const page = { on: (name, fn) => { handlers[name] = fn; }, off: name => { delete handlers[name]; },
    route: async (_pattern, fn) => { route = fn; },
    goto: async () => { setTimeout(() => send([BEST_MY_API, body(), 200, RISK]), 5); return { status: () => 200 }; },
    url: () => url, bringToFront: async () => {}, mainFrame: () => mainFrame, frames: () => widget ? [frame] : [],
    mouse: { click: async () => { state.clicks++; if (second) await send(second); } },
    waitForTimeout: async ms => { await new Promise(resolve => setTimeout(resolve, Math.min(ms, 20))); },
  };
  const options = { url, capture, tier: 3, maxTimeout: 3000, nudgeAfterMs: 0,
    handle: { browser: { newContext: async () => ({ newPage: async () => page, close: async () => { state.closed++; } }) } },
    installPolicy: async () => { state.policy++; } };
  return { options, handlers, state };
}

test('accepts only the whole waybill on the official page and exact API', () => {
  assert.equal(bestMyBrowserNumber(url, capture), number);
  for (const candidate of [url + '&extra=1', url + '#x', url.replace(number, number + 'x'), url.replace('www.best-inc.my', 'example.test'),
    url.replace('https:', 'http:'), url.replace(number, '6085-1'), url.replace('bills=', 'bill=')]) {
    assert.equal(bestMyBrowserNumber(candidate, capture), null);
  }
  assert.equal(bestMyBrowserNumber(url, { captureResponses: [BEST_MY_API + '?x=1'] }), null);
  assert.equal(bestMyBrowserNumber(url, { captureResponses: [BEST_MY_API, BEST_MY_API] }), null);
});

test('binds only the page\'s lookup of the whole waybill', () => {
  const mainFrame = {}, page = { mainFrame: () => mainFrame };
  const request = (address, post, method = 'POST', frame = mainFrame) => ({ url: () => address, method: () => method, frame: () => frame, postData: () => post });
  assert.equal(isBestMyLookup(request(BEST_MY_API, body()), number, page), true);
  assert.equal(isBestMyLookup(request(VERIFIED, body()), number, page), true);
  for (const candidate of [request(BEST_MY_API, body('60850000000002')), request(BEST_MY_API, JSON.stringify({ expressIds: [number, '60850000000002'] })),
    request(BEST_MY_API, JSON.stringify({ expressIds: [number], other: 1 })), request(BEST_MY_API, 'x'), request(BEST_MY_API, body(), 'GET'),
    request(BEST_MY_API, body(), 'POST', {}), request(`${BEST_MY_API}?captchaProvider=best&captchaToken=T`, body()),
    request(`${BEST_MY_API}?captchaProvider=cloudflare`, body()), request(`${VERIFIED}&x=1`, body()), request(`${BEST_MY_API}/other`, body())]) {
    assert.equal(isBestMyLookup(candidate, number, page), false);
  }
});

test('keeps the scans the adapter reads and nothing else', () => {
  const projected = projectBestMyReply(JSON.parse(REPLY));
  assert.equal(projected.includes('PRIVATE'), false);
  const reply = JSON.parse(projected);
  assert.equal(reply.data.expressList[0].traceDetails[0].remark, 'Kajang【SGKJG04】,Pickup');
  assert.equal(reply.data.expressList[0].traceCoordinateList, undefined);
  assert.deepEqual(JSON.parse(projectBestMyReply(JSON.parse(RISK))), { success: false, errorCode: 'risk_001' });
  assert.equal(projectBestMyReply([]), 'null');
});

test('clicks the widget the refusal opens and captures the verified lookup', async () => {
  const active = fixture();
  const result = await runBestMyBrowser(active.options);
  assert.equal(result.reason, 'best-my-reply');
  assert.equal(result.capturedResponses.length, 2);
  assert.equal(JSON.parse(result.capturedResponses[0].body).errorCode, 'risk_001');
  const row = result.capturedResponses[1];
  assert.equal(row.trackingNumberSubmitted, number);
  assert.equal(JSON.parse(row.body).data.expressList[0].expressId, number);
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  assert.equal('risk' in row, false);
  assert.equal(active.state.clicks, 1); assert.equal(active.state.closed, 1); assert.equal(active.state.policy, 1);
  assert.deepEqual(Object.keys(active.handlers), []);
});

test('lets no lookup of another waybill through', async () => {
  const active = fixture({ second: [VERIFIED, body('60850000000002'), 200, REPLY] });
  const result = await runBestMyBrowser(active.options);
  assert.equal(active.state.aborted, 1);
  assert.equal(result.capturedResponses.length, 1);
  assert.equal(result.reason, 'best-my-verification_unfinished');
});

test('keeps a refusal\'s status without its page', async () => {
  const active = fixture({ second: [VERIFIED, body(), 403, '<title>Attention Required! PRIVATE'] });
  const result = await runBestMyBrowser(active.options);
  assert.equal(result.capturedResponses.at(-1).status, 403);
  assert.equal(result.capturedResponses.at(-1).body, null);
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
});

test('ends unfinished when no widget can be clicked', async () => {
  const active = fixture({ widget: false });
  const result = await runBestMyBrowser(active.options);
  assert.equal(active.state.clicks, 0);
  assert.equal(result.reason, 'best-my-verification_unfinished');
  assert.equal(result.capturedResponses.length, 1);
});
