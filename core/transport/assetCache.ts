/**
 * Static files that lookups in browsers running elsewhere share. Each lookup opens a fresh
 * context, whose own cache starts empty, so without this every lookup downloads a site's
 * scripts, styles, fonts and pictures again over the browser's metered address. A response
 * is kept as an ordinary browser cache would keep it, for the lifetime its own headers give,
 * and only one that looks the same to every page and visitor. Many sites refresh a routing
 * cookie on every file they serve: such a file is kept without its cookies, and served only to
 * a context that already holds them, so a cookie's first value always comes from the site.
 */
import type { BrowserContext, Request, Response } from 'playwright-core';

/** The kinds of request a page loads as it renders, never its documents or API calls. */
const KINDS = new Set(['script', 'stylesheet', 'image', 'font']);
/** A response fresh for less long is not worth keeping. */
const SHORTEST_MS = 60_000;
const LARGEST_BYTES = 4 * 1024 * 1024;
const HELD_BYTES = 48 * 1024 * 1024;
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
 * `no-store`, `no-cache` or `private`, a lifetime that depends on something but the encoding,
 * or one served to a single origin. The cookies it sets are left to `refreshedCookies`.
 */
export function sharedLifetimeMs(status: number, headers: Readonly<Record<string, string>>, now: number): number | null {
  if (status !== 200) return null;
  const control = directives(headers['cache-control']);
  if (control.has('no-store') || control.has('no-cache') || control.has('private')) return null;
  const vary = (headers.vary ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean);
  if (vary.some(name => name !== 'accept-encoding')) return null;
  const allowed = headers['access-control-allow-origin'];
  if (allowed !== undefined && allowed.trim() !== '*') return null;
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

const keyOf = (request: Request): string | null =>
  request.method() === 'GET' && KINDS.has(request.resourceType()) && !request.headers().range ? request.url() : null;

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
  const key = keyOf(response.request());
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
  await context.route('**/*', async (route) => {
    const request = route.request();
    const key = keyOf(request);
    const asset = key ? held(key, Date.now()) : undefined;
    if (asset && await holds(request.url(), asset.cookies)) await route.fulfill({ status: asset.status, headers: asset.headers, body: asset.body });
    else await route.fallback();
  });
  // A body read after its context closed, or one the browser never finished, is simply not kept.
  context.on('response', (response) => { void keep(response).catch(() => {}); });
}

/** Forgets every kept file: for tests. */
export function forgetSharedAssets(): void {
  assets.clear();
  heldBytes = 0;
}
