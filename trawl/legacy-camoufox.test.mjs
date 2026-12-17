import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installLegacyCamoufox, legacyLaunchOptions, LegacyCamoufox } from './legacy-camoufox.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
const browserFixture = () => {
  const listeners = {};
  return { closed: 0, connected: true, on(event, listener) { listeners[event] = listener; }, isConnected() { return this.connected; },
    async close() { this.closed++; }, disconnect() { this.connected = false; listeners.disconnected?.(); } };
};
const fixture = (options = {}) => {
  const launched = [], said = [];
  const legacy = new LegacyCamoufox({ idleMs: 60_000, maxRuns: 3, report: fields => said.push(fields),
    launch: async () => { const browser = browserFixture(); launched.push(browser); return browser; }, ...options });
  return { legacy, launched, said };
};
const pool = { browser: 'pool', noteTemporaryContext: () => {}, requestBrowserReplacement: () => {} };
const budget = (ms = 60_000, signal) => ({ remaining: () => ms, signal });

test('concurrent lookups share one legacy browser, launched on first use', async () => {
  const { legacy, launched, said } = fixture();
  const seen = await Promise.all([1, 2].map(() => legacy.run(pool, budget(), async handle => handle.browser)));
  assert.equal(launched.length, 1);
  assert.deepEqual(seen, [launched[0], launched[0]]);
  assert.equal(said.filter(row => row.outcome === 'launched').length, 1);
  assert.equal(legacy.browser, launched[0]);
});

test('a lookup runs on the pool handle when the legacy browser cannot start, or not in time', async () => {
  const failing = fixture({ launch: async () => { throw new Error('no browser'); } });
  assert.equal(await failing.legacy.run(pool, budget(), async handle => handle), pool);
  assert.deepEqual(failing.said.map(row => row.outcome), ['failed', 'pool']);
  const late = fixture({ launch: () => new Promise(() => {}), launchMs: 30_000, reserveMs: 20_000 });
  assert.equal(await late.legacy.run(pool, budget(20_500), async handle => handle), pool);
  const short = fixture();
  assert.equal(await short.legacy.run(pool, budget(15_000), async handle => handle), pool);
  assert.equal(short.launched.length, 0);
});

test('a cancelled lookup stops waiting for the launch and fails as cancelled', async () => {
  const controller = new AbortController();
  const { legacy } = fixture({ launch: () => new Promise(() => {}) });
  const run = legacy.run(pool, budget(60_000, controller.signal), async () => 'ran');
  controller.abort(new Error('cancelled'));
  await assert.rejects(run, /cancelled/);
});

test('the browser gives way after its lookups, closing once the last one ends', async () => {
  const { legacy, launched } = fixture({ maxRuns: 2 });
  let release;
  const held = legacy.run(pool, budget(), () => new Promise(resolve => { release = resolve; }));
  await tick();
  await legacy.run(pool, budget(), async () => {});
  assert.equal(launched[0].closed, 0);
  await legacy.run(pool, budget(), async handle => assert.equal(handle.browser, launched[1]));
  release();
  await held;
  await tick();
  assert.equal(launched[0].closed, 1);
  assert.equal(launched[1].closed, 0);
});

test('a helper can ask for a new browser, and a disconnected one is replaced', async () => {
  const { legacy, launched, said } = fixture();
  await legacy.run(pool, budget(), async handle => handle.requestBrowserReplacement('cleanup failed'));
  await tick();
  assert.equal(launched[0].closed, 1);
  assert.equal(said.at(-1).outcome, 'replaced');
  await legacy.run(pool, budget(), async () => {});
  launched[1].disconnect();
  await legacy.run(pool, budget(), async handle => assert.equal(handle.browser, launched[2]));
  assert.equal(launched.length, 3);
});

test('an idle browser closes after its idle time', async () => {
  const { legacy, launched } = fixture({ idleMs: 5 });
  await legacy.run(pool, budget(), async () => {});
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(launched[0].closed, 1);
  assert.equal(legacy.browser, undefined);
});

test('launch options are TRAWL 1\'s Linux identity on TRAWL\'s build and Firefox version', () => {
  const dir = mkdtempSync(join(tmpdir(), 'legacy-camoufox-'));
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ version: '159.0', release: 'beta.43' }));
  const options = legacyLaunchOptions({ timeoutMs: 30_000, browserDir: dir });
  assert.equal(options.executable_path, `${dir}/camoufox-bin`);
  assert.equal(options.ff_version, '159');
  assert.deepEqual(options.os, ['linux']);
  assert.equal(options.geoip, true);
  assert.equal(options.timeout, 30_000);
  assert.equal(options.firefox_user_prefs['network.proxy.failover_direct'], false);
  assert.equal(options.handleSIGTERM, false);
});

test('the build installs camoufox-js from its lockfile and points it at an install of its own', () => {
  const root = mkdtempSync(join(tmpdir(), 'legacy-camoufox-'));
  const dir = join(root, 'legacy'), browserDir = join(root, 'camoufox');
  mkdirSync(join(dir, 'node_modules/camoufox-js/dist'), { recursive: true });
  mkdirSync(join(dir, 'node_modules/playwright-core'), { recursive: true });
  mkdirSync(browserDir);
  writeFileSync(join(browserDir, 'version.json'), JSON.stringify({ version: '159.0', release: 'beta.43' }));
  const pkgman = join(dir, 'node_modules/camoufox-js/dist/pkgman.js');
  writeFileSync(pkgman, 'const a = 1;\nexport const INSTALL_DIR = process.env.CAMOUFOX_INSTALL_DIR\n'
    + '    ? path.resolve(process.env.CAMOUFOX_INSTALL_DIR)\n    : userCacheDir("camoufox");\n');
  const runs = [];
  installLegacyCamoufox({ dir, browserDir, geoip: '/geoip.mmdb', playwright: '/app/playwright', run: (...args) => runs.push(args) });
  assert.deepEqual(runs[0].slice(0, 2), ['bun', ['install', '--frozen-lockfile', '--production', '--ignore-scripts']]);
  assert.equal(runs[0][2].cwd, dir);
  assert.match(readFileSync(pkgman, 'utf8'), new RegExp(`export const INSTALL_DIR = "${dir}/browser";`));
  assert.equal(readlinkSync(join(dir, 'node_modules/playwright-core')), '/app/playwright');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'browser/version.json'), 'utf8')), { version: '159.0', release: 'beta.31' });
  assert.equal(readlinkSync(join(dir, 'browser/fontconfig')), `${browserDir}/fontconfig`);
  assert.equal(readlinkSync(join(dir, 'browser/GeoLite2-City.mmdb')), '/geoip.mmdb');
  assert.throws(() => installLegacyCamoufox({ dir, browserDir, run: () => {} }), /camoufox-js changed/);
});

test('the installer runs every reCAPTCHA picture helper in the legacy browser, and Docker ships its package', () => {
  const install = readFileSync(new URL('./install.mjs', import.meta.url), 'utf8');
  const docker = readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8');
  for (const helper of ['DhlPoland', 'CostaRica', 'Pasarex', 'FreightAero', 'KuwaitPost', 'GhanaPost', 'PosteItaliane']) {
    assert.match(install, new RegExp(`legacyCamoufox\\.run\\(handle, budget, legacy => run${helper}Browser\\(\\{\\s*\\.\\.\\.carrierRun, \\.\\.\\.legacyRun\\(legacy\\)`));
  }
  assert.equal(install.split('solveDhlPolandNative(page, timeout').length - 1, 7);
  assert.match(install, /installLegacyCamoufox\(\);\nawait checkLegacyCamoufox\(\);/);
  for (const line of ['COPY legacy-camoufox.mjs /app/packages/tiers/src/utils/legacy-camoufox.mjs',
    'COPY legacy-camoufox.package.json /opt/legacy-camoufox/package.json', 'COPY legacy-camoufox.bun.lock /opt/legacy-camoufox/bun.lock']) {
    assert.ok(docker.includes(line), line);
  }
  const lock = readFileSync(new URL('./legacy-camoufox.bun.lock', import.meta.url), 'utf8');
  assert.match(lock, /"camoufox-js": \["camoufox-js@0\.13\.0"/);
});
