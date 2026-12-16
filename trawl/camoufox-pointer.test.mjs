import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { humanizePointer } from './camoufox-pointer.mjs';

const launch = [
  '    const browser = await Camoufox({',
  '      geoip: this.geoipIp ?? true,',
  '      disable_coop: true,',
  '      block_webrtc: true,',
  '    })',
  '',
].join('\n');

test('the pool launches Camoufox with humanized pointer motion', () => {
  assert.equal(humanizePointer(launch), launch.replace('      disable_coop', '      humanize: true,\n      disable_coop'));
});

test('a changed launch stops the build for review', () => {
  assert.throws(() => humanizePointer(launch.replace('disable_coop: true', 'disable_coop: false')), /review the pointer patch/);
  assert.throws(() => humanizePointer(launch + launch), /review the pointer patch/);
  assert.throws(() => humanizePointer(launch.replace('      geoip', '      humanize: 1.5,\n      geoip')), /drop the pointer patch/);
});

test('the image patches the pool before it starts', () => {
  assert.match(readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8'),
    /^COPY camoufox-pointer\.mjs \/app\/packages\/tiers\/src\/utils\/camoufox-pointer\.mjs$/m);
  assert.match(readFileSync(new URL('./install.mjs', import.meta.url), 'utf8'),
    /writeFileSync\(poolPath, humanizePointer\(readFileSync\(poolPath, 'utf8'\)\)\)/);
});
