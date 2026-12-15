import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const read = file => fs.readFileSync(fileURLToPath(new URL('../' + file, import.meta.url)), 'utf8');
const pkg = JSON.parse(read('package.json'));
const npm = JSON.parse(read('package-lock.json'));
// Bun's text lockfile permits trailing commas; do not strip commas inside JSON strings.
const bun = JSON.parse(read('bun.lock').replace(/"(?:\\.|[^"\\])*"|(,)(?=\s*[}\]])/g, (match, comma) => comma ? '' : match));
const sorted = obj => Object.fromEntries(Object.entries(obj ?? {}).sort(([a],[b]) => a.localeCompare(b)));
for (const group of ['dependencies', 'devDependencies']) {
  assert.deepEqual(sorted(npm.packages[''][group]), sorted(pkg[group]), 'npm root manifest mismatch');
  assert.deepEqual(sorted(bun.workspaces[''][group]), sorted(pkg[group]), 'Bun root manifest mismatch');
}
const npmPackages = Object.entries(npm.packages).filter(([name]) => name !== '');
assert.equal(npmPackages.length, Object.keys(bun.packages).length, 'Lockfile package count mismatch');
for (const [location, entry] of npmPackages) {
  assert.ok(location.startsWith('node_modules/'), 'Non-registry workspace package');
  const name = location.slice('node_modules/'.length);
  assert.match(name, /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i, 'Unexpected package path');
  const other = bun.packages[name];
  assert.ok(Array.isArray(other) && other.length === 4, 'Missing Bun package: ' + name);
  assert.equal(other[0], name + '@' + entry.version, 'Version mismatch: ' + name);
  assert.equal(other[1], '', 'Unexpected Bun registry override: ' + name);
  assert.match(entry.version, /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.+-]+)?$/, 'Invalid version: ' + name);
  assert.match(entry.integrity ?? '', /^sha512-[A-Za-z0-9+/]{86}==$/, 'Missing SHA-512: ' + name);
  assert.equal(other[3], entry.integrity, 'Integrity mismatch: ' + name);
  assert.equal(entry.resolved, 'https://registry.npmjs.org/' + name + '/-/' + name.split('/').at(-1) + '-' + entry.version + '.tgz', 'Unexpected package source: ' + name);
  assert.ok(!entry.link, 'Linked package is not permitted');
}
console.log('Linux_Shadow: ' + npmPackages.length + ' registry packages verified in both lockfiles.');
