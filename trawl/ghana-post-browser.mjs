import { withHelperContext } from './helper-context.mjs';
import { parseHTML } from 'linkedom';
import { recaptchaAudioBackoff } from './recaptcha-backoff.mjs';

// The tracker's page posts its form back to itself, with the reCAPTCHA answer, as a native document POST.
export const GHANA_POST_PAGE = 'https://epstools.ghanapost.com.gh/tracklocal.php';
const MAX_BODY = 1_000_000;
const MAX_ROWS = 300;
const MISSING = 'No tracking information record on parcel.';
const LOCAL = /^Local Tracking Information for ([A-Z0-9]{1,40})$/;
const FOREIGN = 'Foreign Tracking Information';
const clean = node => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

export function ghanaPostBrowserNumber(rawUrl, capture = {}) {
  let url; try { url = new URL(rawUrl); } catch { return null; }
  const number = url.searchParams.get('hawb');
  if (url.origin + url.pathname !== GHANA_POST_PAGE || url.username || url.password || url.hash
    || [...url.searchParams].length !== 1 || !/^[A-Z0-9]{8,30}$/.test(number ?? '') || !/\d/.test(number)
    || capture.captureResponses?.length !== 1 || capture.captureResponses[0] !== GHANA_POST_PAGE) return null;
  return number;
}

/** The two result tables only, row by row; forms, scripts and verification values stay in the context. */
export function ghanaPostHistory(html, expected) {
  if (Buffer.byteLength(html) > MAX_BODY) return { kind: 'schema' };
  const { document } = parseHTML(html);
  // The page closes its form before the divs it opened there, so only the fields go, not the form.
  document.querySelectorAll('script,style,input,textarea,select,iframe,[hidden],[aria-hidden="true"],[style*="display:none"],[style*="display: none"]').forEach(e => e.remove());
  const tables = [...document.querySelectorAll('table.grid')];
  if (!tables.length) {
    const text = clean(document.body);
    if (text.includes(MISSING)) return { kind: 'not_found' };
    return { kind: /recaptcha|not a robot/i.test(text) ? 'challenge' : 'unconfirmed' };
  }
  if (tables.length > 2) return { kind: 'schema' };
  let number = null, local = null, foreign = null;
  for (const table of tables) {
    const title = clean(table.querySelector('thead tr td')), heading = LOCAL.exec(title);
    if (heading && !local) { number = heading[1]; local = []; }
    else if (title === FOREIGN && !foreign) foreign = [];
    else return { kind: 'schema' };
    const rows = [...table.querySelectorAll('tbody tr')];
    if (rows.length > MAX_ROWS) return { kind: 'schema' };
    for (const row of rows) {
      const cells = row.querySelectorAll('td');
      if (cells.length !== 4) return { kind: 'schema' };
      const event = { clock: clean(cells[1]), location: clean(cells[2]), statement: clean(cells[3]) };
      if (!event.clock || event.clock.length > 40 || event.location.length > 200 || event.statement.length > 1000) return { kind: 'schema' };
      (heading ? local : foreign).push(event);
    }
  }
  if (number !== null && number !== expected) return { kind: 'identity_mismatch' };
  return { kind: 'history', number, local: local ?? [], foreign: foreign ?? [] };
}

export function ghanaPostMatches(request, page, number) {
  if (request.url() !== GHANA_POST_PAGE || request.method() !== 'POST' || request.frame() !== page.mainFrame()) return false;
  const form = new URLSearchParams(request.postData() ?? '');
  return form.getAll('hawb').length === 1 && form.get('hawb') === number
    && form.getAll('g-recaptcha-response').length === 1 && !!form.get('g-recaptcha-response')
    && form.getAll('hawbsub').length <= 1 && [...form.keys()].every(key => ['hawb', 'hawbsub', 'g-recaptcha-response'].includes(key));
}

/** Let the official form own its reCAPTCHA state and read the page its one native POST returns. */
export async function runGhanaPostBrowser({ url, capture, handle, tier, maxTimeout, installPolicy, signal,
  solveNativeCaptcha, audioBackoff = recaptchaAudioBackoff }) {
  const number = ghanaPostBrowserNumber(url, capture);
  if (!number) return undefined;
  const start = Date.now(), cleanupMs = Math.min(1500, Math.max(1, Math.floor(maxTimeout / 5)));
  const deadline = start + maxTimeout - cleanupMs, remaining = () => Math.max(1, deadline - Date.now());
  let page, responseHandler, expired = false, accepting = true, statusCode = 0, postCount = 0;
  let finish; const terminal = new Promise(resolve => { finish = resolve; });
  const entries = [], bound = new WeakSet(), pending = new Set();
  const result = () => ({ tier, status: 'success', durationMs: Date.now() - start, effectiveUrl: url,
    html: '', body: new Uint8Array(), statusCode, cookies: [], capturedResponses: entries });
  const failed = () => statusCode || entries.length ? result() : { tier, status: 'error', durationMs: Date.now() - start, reason: 'Ghana Post browser retrieval failed' };
  if (!Number.isFinite(maxTimeout) || maxTimeout < 2 || signal?.aborted) return failed();
  return withHelperContext({ handle, label: 'Ghana Post', timeoutMs: remaining(), signal, installPolicy, cleanupMs,
    onExpire: () => { expired = true; }, onFailure: failed,
    onStop: () => {
      accepting = false; expired = true;
      if (page && responseHandler) page.off('response', responseHandler);
    } }, async run => {
    page = run.page;
    await page.route('**/*', async route => {
      const request = route.request(); let address; try { address = new URL(request.url()); } catch { return route.abort(); }
      if (address.origin + address.pathname === GHANA_POST_PAGE && request.method() !== 'GET') {
        if (expired || postCount >= 1 || !ghanaPostMatches(request, page, number)) return route.abort();
        postCount++; bound.add(request);
      }
      return route.fallback();
    });
    responseHandler = response => {
      if (!accepting || !bound.has(response.request())) return;
      const headers = response.headers(), status = response.status();
      const entry = { url: GHANA_POST_PAGE, status, trackingNumberSubmitted: number,
        headers: Object.fromEntries(['content-type', 'retry-after'].filter(k => headers[k]).map(k => [k, headers[k].slice(0, 100)])),
        body: null, truncated: false, base64Encoded: false, error: null };
      entries.push(entry);
      if (response.url() !== GHANA_POST_PAGE || (status >= 300 && status < 400)) { entry.error = 'unexpected-redirect'; finish(); return; }
      if (status !== 200) { finish(); return; }
      const size = Number(headers['content-length'] ?? 0);
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_BODY) { entry.truncated = true; finish(); return; }
      const read = response.body().then(bytes => {
        if (!accepting) return;
        if (bytes.length > MAX_BODY) entry.truncated = true;
        else entry.body = JSON.stringify(ghanaPostHistory(bytes.toString('utf8'), number));
      }).catch(() => { if (accepting) entry.error = 'body-read'; }).finally(() => { pending.delete(read); finish(); });
      pending.add(read);
    };
    page.on('response', responseHandler);
    statusCode = (await page.goto(GHANA_POST_PAGE, { waitUntil: 'domcontentloaded', timeout: remaining() }))?.status() ?? 0;
    if (statusCode >= 400 || expired) return result();
    await page.locator('#hawb').fill(number, { timeout: remaining() });
    if (await audioBackoff.remainingMs() > 0 || !solveNativeCaptcha) {
      await page.frameLocator('iframe[src*="recaptcha"][src*="anchor"]').first().locator('#recaptcha-anchor').click({ timeout: Math.min(10000, remaining()) });
      await page.waitForFunction(() => !!document.querySelector('[name="g-recaptcha-response"]')?.value, null, { timeout: Math.min(7000, remaining()) }).catch(() => {});
    } else await solveNativeCaptcha(page, Math.max(1, Math.min(30000, remaining() - 5000)), event => { if (event === 'audio_blocked') audioBackoff.block(); });
    if (expired || !await page.locator('[name="g-recaptcha-response"]').first().inputValue({ timeout: remaining() }).then(v => !!v, () => false)) return result();
    // The form's submit handler calls a function the page no longer ships, so the browser's own POST goes ahead.
    await page.evaluate(() => document.querySelector('#hawbsub')?.click()).catch(() => {});
    await terminal; await Promise.allSettled([...pending]); return result();
  });
}
