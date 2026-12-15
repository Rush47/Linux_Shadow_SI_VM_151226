import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

test('built preview serves stable HTML/assets and keeps state and credentials private', { timeout: 25000 }, async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-preview-'));
  const built = process.env.SHADOW_TEST_BUILT_PREVIEW === '1';
  const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
  if (built) {
    assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'Run npm run build before test:preview');
    fs.cpSync(dist, path.join(cwd, 'dist'), { recursive: true });
  } else {
    fs.mkdirSync(path.join(cwd, 'dist', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'dist', 'index.html'), '<!doctype html><title>Linux_Shadow</title><script type="module" src="/assets/app.js"></script>');
    fs.writeFileSync(path.join(cwd, 'dist', 'assets', 'app.js'), 'export const ok = true;');
  }
  fs.mkdirSync(path.join(cwd, 'data'));
  fs.writeFileSync(path.join(cwd, 'data', 'Linux_Shadow_operator-token'), 'test-private-file');
  fs.writeFileSync(path.join(cwd, 'dist', 'accidental-secret.txt'), 'not-public');
  fs.writeFileSync(path.join(cwd, 'dist', 'assets', 'debug.js.map'), 'not-public');
  fs.symlinkSync(path.join(cwd, 'data', 'Linux_Shadow_operator-token'), path.join(cwd, 'dist', 'assets', 'private.js'));
  const server = fileURLToPath(new URL('../../Linux_Shadow_server.ts', import.meta.url));
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), server], {
    cwd, env: { ...process.env, HOST: '127.0.0.1', PORT: '0',
      SVL_TOKEN_OPERATOR: 'integration-test-only', SHADOW_ROOT_EXECUTOR: '', SHADOW_ROOT_OPERATOR_TOKEN: '', SHADOW_ROOT_EXECUTOR_SHA256: '', SHADOW_MITEK_VPN_HOP1: '', SHADOW_MITEK_VPN_HOP2: '',
      SHADOW_PREVIEW_ORIGINS: 'https://aistudio.google.com', SHADOW_INTERNAL_CIDRS: '127.0.0.1/32' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  try {
    const port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Preview startup timeout: ' + logs)), 12000);
      child.stdout.on('data', chunk => {
        logs += String(chunk);
        const match = logs.match(/Listening on http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timer); resolve(Number(match[1])); }
      });
      child.stderr.on('data', chunk => { logs += String(chunk); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Preview exited: ' + code + ' ' + logs)); });
    });
    const base = 'http://127.0.0.1:' + port;
    const get = (p: string, init?: RequestInit) => fetch(base + p, { ...init, signal: AbortSignal.timeout(5000) });
    const root = await get('/');
    assert.equal(root.status, 200);
    assert.match(root.headers.get('content-security-policy') || '', /frame-ancestors https:\/\/aistudio\.google\.com/);
    assert.match(root.headers.get('permissions-policy') || '', /camera=\(\)/);
    assert.equal(root.headers.get('x-frame-options'), null);
    const html = await root.text();
    assert.match(html, /Linux_Shadow/);
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
    const styles = [...html.matchAll(/<link\b[^>]*\bhref="([^"]+\.css)"/g)].map(m => m[1]);
    assert.ok(scripts.length > 0, 'HTML must reference a JavaScript entry');
    if (built) assert.ok(styles.length > 0, 'Production build must reference CSS');
    for (const [urls, mime] of [[scripts, /javascript/], [styles, /text\/css/]] as const) {
      for (const url of urls) {
        assert.match(url, /^\/assets\/[a-zA-Z0-9._/-]+$/, 'Assets must be local built files');
        const asset = await get(url);
        assert.equal(asset.status, 200, url);
        assert.match(asset.headers.get('content-type') || '', mime);
        assert.ok((await asset.arrayBuffer()).byteLength > 0, url + ' must not be empty');
      }
    }
    assert.equal((await get('/assets/missing.js')).status, 404);
    assert.equal((await get('/assets/private.js')).status, 404);
    assert.equal((await get('/assets/debug.js.map')).status, 404);
    assert.equal((await get('/accidental-secret.txt')).status, 404);
    fs.writeFileSync(path.join(cwd, 'dist', 'assets', 'new.js'), 'not part of startup snapshot');
    assert.equal((await get('/assets/new.js')).status, 404);
    assert.equal((await get('/api/security/shield/session', {method:'POST', headers:{'Content-Type':'application/json','Content-Encoding':'gzip'}, body:'{}'})).status,415);
    assert.equal((await get('/data/Linux_Shadow_operator-token')).status, 404);
    assert.equal((await get('/api/state')).status, 403);
    assert.equal((await get('/api/health', {headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
    assert.equal((await get('/api/unknown')).status, 410);
    assert.equal((await get('/v1/unknown')).status, 410);
    assert.equal((await get('/api/security/shield/session', { method: 'POST' })).status, 401);
    const login = await get('/api/security/shield/session', { method: 'POST', headers: { Authorization: 'Bearer integration-test-only' } });
    assert.equal(login.status, 200);
    const session = await login.json();
    const stateResponse = await get('/api/state', { headers: { 'X-Shadow-Session': session.token } });
    assert.equal(stateResponse.status, 200);
    const stateData = await stateResponse.json();
    assert.equal(stateData.state.doubleVpn.tunnelActive, false);
    assert.equal(stateData.state.vpnTelemetry.status, 'unconfigured');
    const policyHeaders = { 'X-Shadow-Session': session.token, 'Content-Type': 'application/json' };
    for (const body of ['[]', '{"restoreDoubleVpn":"yes"}', '{"hop1":[]}', '{"unexpected":true}', '{']) {
      assert.equal((await get('/api/vm/double-vpn', {method:'POST', headers:policyHeaders, body})).status,400);
    }
    const saved = await get('/api/vm/double-vpn', {method:'POST', headers:policyHeaders, body:JSON.stringify({hop1:{endpoint:'entry.example:51820'},hop2:{endpoint:'exit.example:51820'}})});
    assert.equal(saved.status,200);
    assert.equal(fs.statSync(path.join(cwd,'data','vm-transmission-state.json')).mode & 0o777, 0o600);
    assert.equal((await get('/api/vm/root/execute', { method: 'POST' })).status, 403);
    const rootHeaders = { 'X-Shadow-Session': session.token, 'Content-Type': 'application/json' };
    assert.equal((await get('/api/vm/root/execute', { method: 'POST', headers: rootHeaders, body: JSON.stringify({ command: 'id', confirmed: true }) })).status, 401);
    const rootResult = await get('/api/vm/root/execute', { method: 'POST', headers: { ...rootHeaders, 'X-Root-Operator': 'integration-test-only' }, body: JSON.stringify({ command: 'id', confirmed: true }) });
    assert.equal((await rootResult.json()).report.status, 'rejected');
    assert.equal((await get('/api/vm/root/execute', {method:'POST', headers:{...rootHeaders,'X-Root-Operator':'integration-test-only'}, body:JSON.stringify({command:'id',confirmed:true,extra:true})})).status,400);
    assert.equal((await get('/api/security/shield/session', { method: 'DELETE', headers: { 'X-Shadow-Session': session.token } })).status, 204);
    assert.equal((await get('/api/state', { headers: { 'X-Shadow-Session': session.token } })).status, 403);
    assert.equal((await get('/api/health')).status, 200);
    for (let attempt = 0; attempt < 8; attempt++) {
      const bad = await get('/api/security/shield/session', { method: 'POST' });
      assert.equal(bad.status, 401);
    }
    const limited = await get('/api/security/shield/session', { method: 'POST' });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await get('/api/health')).status, 200);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
