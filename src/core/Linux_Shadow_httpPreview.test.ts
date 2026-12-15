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
  fs.mkdirSync(path.join(cwd, 'dist', 'assets'), { recursive: true });
  fs.mkdirSync(path.join(cwd, 'data'));
  fs.writeFileSync(path.join(cwd, 'dist', 'index.html'), '<!doctype html><title>Linux_Shadow</title>');
  fs.writeFileSync(path.join(cwd, 'dist', 'assets', 'app.js'), 'export const ok = true;');
  fs.writeFileSync(path.join(cwd, 'data', 'Linux_Shadow_operator-token'), 'test-private-file');
  const server = fileURLToPath(new URL('../../Linux_Shadow_server.ts', import.meta.url));
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), server], {
    cwd, env: { ...process.env, HOST: '127.0.0.1', PORT: '0',
      SVL_TOKEN_OPERATOR: 'integration-test-only', SHADOW_ROOT_EXECUTOR: '', SHADOW_MITEK_VPN_HOP1: '', SHADOW_MITEK_VPN_HOP2: '',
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
    assert.match(await root.text(), /Linux_Shadow/);
    const script = await get('/assets/app.js');
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type') || '', /javascript/);
    assert.equal((await get('/assets/missing.js')).status, 404);
    assert.equal((await get('/data/Linux_Shadow_operator-token')).status, 404);
    assert.equal((await get('/api/state')).status, 403);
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
    assert.equal((await get('/api/vm/root/execute', { method: 'POST' })).status, 403);
    const rootHeaders = { 'X-Shadow-Session': session.token, 'Content-Type': 'application/json' };
    assert.equal((await get('/api/vm/root/execute', { method: 'POST', headers: rootHeaders, body: JSON.stringify({ command: 'id', confirmed: true }) })).status, 401);
    const rootResult = await get('/api/vm/root/execute', { method: 'POST', headers: { ...rootHeaders, 'X-Root-Operator': 'integration-test-only' }, body: JSON.stringify({ command: 'id', confirmed: true }) });
    assert.equal((await rootResult.json()).report.status, 'rejected');
    assert.equal((await get('/api/security/shield/session', { method: 'DELETE', headers: { 'X-Shadow-Session': session.token } })).status, 204);
    assert.equal((await get('/api/state', { headers: { 'X-Shadow-Session': session.token } })).status, 403);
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
