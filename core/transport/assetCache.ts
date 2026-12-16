/**
 * Static files that lookups in browsers running elsewhere share. Each lookup opens a fresh
 * context, whose own cache starts empty, so without this every lookup downloads a site's
 * scripts, styles, fonts and pictures again over the browser's metered address. A response
 * is kept as an ordinary browser cache would keep it, for the lifetime its own headers give,
 * and only one that looks the same to every page and visitor; it is kept for the URL and the
 * origin that asked for it, which a reply may depend on. Routing every request turns Chrome's
 * own cache off, so the pages of frames inside a page, such as a captcha's, are kept too: a
 * page loads the same frame more than once. Many sites refresh a routing
 * cookie on every file they serve: such a file is kept without its cookies, and served only to
 * a context that already holds them, so a cookie's first value always comes from the site.
 */
import type { BrowserContext, Request, Response } from 'playwright-core';

/** The kinds of request a page loads as it renders, never its own document or API calls. */
const KINDS = new Set(['script', 'stylesheet', 'image', 'font']);
/** A response fresh for less long is not worth keeping. */
const SHORTEST_MS = 60_000;
/** The largest file kept, decoded: a site's main bundle can pass 5 MB. */
const LARGEST_BYTES = 8 * 1024 * 1024;
/** Room for a few carriers' sets of files at once, so one carrier's lookups don't push out another's. */
const HELD_BYTES = 96 * 1024 * 1024;
/** Describe the body as it was on the wire, not as the cache hands it back, decoded. */
const WIRE_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'set-cookie']);
/**
 * Cookies of the bot managers (Akamai, Cloudflare, DataDome, Imperva, PerimeterX, Kasada): a
 * file that sets one always comes from the site, so the manager sees each of its loads.
 */
const BOT_COOKIES = /^(?:_abck|bm_\w+|ak_bmsc|akavpau_\w+|__cf_bm|cf_clearance|_cfuvid|datadome|incap_ses_\w+|visid_incap_\w+|nlbi_\w+|reese84|_px\w*|kp_uidz?|x-kpsdk-\w+)$/i;

interface Asset { status: number; headers: Record<string, string>; body: Buffer; freshUntil: number; cookies: readonly string[] }

const assets = new Map<string, Asset>();
let heldBytes = 0;

function directives(header: string | undefined): Map<string, string> {
  const found = new Map<string, string>();
  for (const part of (header ?? '').split(',')) {
    const [name, value = ''] = part.trim().split('=');
    if (name) found.set(name.toLowerCase(), value.trim().replace(/^"|"$/g, ''));
  }
  return found;
}

/**
 * How long a response stays fresh by its headers, in milliseconds, or null when a browser
 * cache shared by different sites and visitors should not keep it: a status other than 200,
 * `no-store`, `no-cache` or `private`, or a reply that depends on something but the encoding
 * and the asking origin. The cookies it sets are left to `refreshedCookies`.
 */
export function sharedLifetimeMs(status: number, headers: Readonly<Record<string, string>>, now: number): number | null {
  if (status !== 200) return null;
  const control = directives(headers['cache-control']);
  if (control.has('no-store') || control.has('no-cache') || control.has('private')) return null;
  const vary = (headers.vary ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean);
  if (vary.some(name => name !== 'accept-encoding' && name !== 'origin')) return null;
  const age = Math.max(0, Number(headers.age) || 0) * 1000;
  let lifetime: number;
  if (control.has('max-age')) lifetime = Number(control.get('max-age')) * 1000;
  else if (headers.expires !== undefined) {
    const sent = Date.parse(headers.date ?? '');
    lifetime = Date.parse(headers.expires) - (Number.isNaN(sent) ? now : sent);
  } else return null;
  const remaining = lifetime - age;
  return Number.isFinite(remaining) && remaining >= SHORTEST_MS ? remaining : null;
}

const cookieNames = (lines: string | undefined, separator: string): string[] =>
  (lines ?? '').split(separator).map(line => line.split('=')[0]!.trim()).filter(Boolean);

/**
 * The names of the cookies a response sets (Playwright joins its `set-cookie` lines with a
 * line break), when each refreshes one its request already sent and none is a bot manager's;
 * otherwise null, and the response is not kept.
 */
export function refreshedCookies(responseHeaders: Readonly<Record<string, string>>, requestCookie: string | undefined): string[] | null {
  const set = [...new Set(cookieNames(responseHeaders['set-cookie'], '\n'))];
  const sent = new Set(cookieNames(requestCookie, ';'));
  return set.every(name => sent.has(name) && !BOT_COOKIES.test(name)) ? set : null;
}

function inFrame(request: Request): boolean {
  try {
    return request.frame().parentFrame() !== null;
  } catch {
    return false;
  }
}

/** The URL and the origin that asked for it, for a request whose reply may be kept. */
async function keyOf(request: Request): Promise<string | null> {
  const kind = request.resourceType();
  if (request.method() !== 'GET' || request.headers().range
    || !(KINDS.has(kind) || (kind === 'document' && inFrame(request)))) return null;
  return `${request.url()} ${await request.headerValue('origin') ?? ''}`;
}

function held(key: string, now: number): Asset | undefined {
  const asset = assets.get(key);
  if (!asset) return undefined;
  assets.delete(key);
  if (asset.freshUntil <= now) {
    heldBytes -= asset.body.length;
    return undefined;
  }
  // Most recently used last, so the oldest go first when the cache is full.
  assets.set(key, asset);
  return asset;
}

async function keep(response: Response): Promise<void> {
  const key = await keyOf(response.request());
  const now = Date.now();
  if (!key || held(key, now)) return;
  const headers = await response.allHeaders();
  const lifetime = sharedLifetimeMs(response.status(), headers, now);
  if (lifetime === null || Number(headers['content-length']) > LARGEST_BYTES) return;
  const cookies = headers['set-cookie'] === undefined ? []
    : refreshedCookies(headers, (await response.request().allHeaders()).cookie);
  if (!cookies) return;
  const body = await response.body();
  if (body.length > LARGEST_BYTES || held(key, now)) return;
  assets.set(key, { status: response.status(), body, freshUntil: now + lifetime, cookies,
    headers: Object.fromEntries(Object.entries(headers).filter(([name]) => !WIRE_HEADERS.has(name))) });
  heldBytes += body.length;
  for (const [oldest, asset] of assets) {
    if (heldBytes <= HELD_BYTES) break;
    assets.delete(oldest);
    heldBytes -= asset.body.length;
  }
}

/**
 * Serves the context the static files earlier lookups kept, and keeps those it downloads.
 * Routes the caller adds later run first, and fall back to this one.
 */
export async function shareAssets(context: BrowserContext): Promise<void> {
  const holds = async (url: string, cookies: readonly string[]) => {
    if (!cookies.length) return true;
    const names = new Set((await context.cookies(url)).map(cookie => cookie.name));
    return cookies.every(name => names.has(name));
  };
  const kept = async (request: Request) => {
    const key = await keyOf(request);
    const asset = key ? held(key, Date.now()) : undefined;
    return asset && await holds(request.url(), asset.cookies) ? asset : undefined;
  };
  await context.route('**/*', async (route) => {
    // A request still loading when its lookup ends finds its page, context or browser closed, and every
    // call about it fails: nothing waits for its reply any more, so the failure is dropped.
    try {
      const asset = await kept(route.request());
      if (asset) await route.fulfill({ status: asset.status, headers: asset.headers, body: asset.body });
      else await route.fallback();
    } catch {
      await route.fallback().catch(() => {});
    }
  });
  // A body read after its context closed, or one the browser never finished, is simply not kept.
  context.on('response', (response) => { void keep(response).catch(() => {}); });
}

/** Forgets every kept file: for tests. */
export function forgetSharedAssets(): void {
  assets.clear();
  heldBytes = 0;
}
