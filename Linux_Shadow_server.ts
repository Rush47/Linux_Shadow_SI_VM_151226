import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  applyDoubleVpnPatch,
  createInitialDoubleVpnPolicy,
  evaluateDoubleVpnGate,
} from './src/core/Linux_Shadow_doubleVpnGuard.ts';
import { isInternalNetworkAddress, isValidAdminCredential } from './src/core/Linux_Shadow_serverSecurity.ts';
import type { DoubleVpnPatch, VmTransmissionState } from './src/types/Linux_Shadow_transmission.ts';

import { resolveOperatorToken } from './src/core/Linux_Shadow_operatorToken.ts';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'vm-transmission-state.json');
// Resolve once, before listening. Never log the credential or allow unauthenticated fallback.
const operatorToken = resolveOperatorToken(process.env, DATA_DIR);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

type OperatorSession = {
  sessionId: string;
  token: string;
  expiresAtMs: number;
};

const sessions = new Map<string, OperatorSession>();

function createInitialState(): VmTransmissionState {
  return {
    schemaVersion: 1,
    syncRevision: 1,
    lastSyncedAt: new Date().toISOString(),
    doubleVpn: createInitialDoubleVpnPolicy(),
  } as VmTransmissionState;
}

function loadState(): VmTransmissionState {
  if (!fs.existsSync(STATE_FILE)) return createInitialState();
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as Partial<VmTransmissionState>;
    if (parsed.doubleVpn) {
      return {
        ...createInitialState(),
        ...parsed,
        doubleVpn: {
          ...createInitialDoubleVpnPolicy(),
          ...parsed.doubleVpn,
        },
      } as VmTransmissionState;
    }
  } catch {
    // Recreate only the minimal state below if persisted data is malformed.
  }
  return createInitialState();
}

let vmState = loadState();

function persistState(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(vmState, null, 2));
}

function internalCidrs(): readonly string[] {
  return (process.env.SHADOW_INTERNAL_CIDRS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function isInternalRequest(req: express.Request): boolean {
  return isInternalNetworkAddress(req.ip, internalCidrs());
}

function getSession(req: express.Request): OperatorSession | null {
  const token =
    req.header('x-shadow-session') ??
    req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAtMs <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function requireSession(req: express.Request, res: express.Response): boolean {
  if (getSession(req)) return true;
  res.status(403).json({
    ok: false,
    authRequired: true,
    error: 'Wymagana uwierzytelniona sesja operatora.',
  });
  return false;
}

app.use((req, res, next) => {
  if (!isInternalRequest(req)) {
    res.status(403).json({
      ok: false,
      error: 'Dostęp zablokowany: dozwolone są tylko połączenia z sieci wewnętrznej.',
    });
    return;
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'");
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'double-vpn', enabled: true });
});

app.post('/api/security/shield/session', (req, res) => {
  const authorization = req.header('authorization');
  const adminHeader = req.header('x-admin-token');
  if (!isValidAdminCredential(authorization, adminHeader, operatorToken)) {
    res.status(401).json({ ok: false, error: 'Nieprawidłowy token operatora.' });
    return;
  }
  const sessionId = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAtMs = Date.now() + 60 * 60 * 1000;
  sessions.set(token, { sessionId, token, expiresAtMs });
  res.json({
    ok: true,
    sessionId,
    token,
    keyEpoch: 1,
    expiresAtMs,
  });
});

app.get('/api/state', (req, res) => {
  if (!requireSession(req, res)) return;
  res.json({ ok: true, state: vmState });
});

app.post('/api/vm/double-vpn', (req, res) => {
  if (!requireSession(req, res)) return;
  const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as DoubleVpnPatch;
  if (patch.restoreDoubleVpn) {
    const restored = applyDoubleVpnPatch(vmState, { restoreDoubleVpn: true });
    if (!restored.ok) {
      res.status(400).json(restored);
      return;
    }
    vmState = restored.state;
    persistState();
    res.json({ ok: true, blocked: restored.blocked, message: restored.logMessage, state: vmState });
    return;
  }
  const updated = applyDoubleVpnPatch(vmState, patch);
  if (!updated.ok) {
    res.status(400).json(updated);
    return;
  }
  vmState = updated.state;
  persistState();
  res.json({ ok: true, blocked: updated.blocked, message: updated.logMessage, state: vmState });
});

app.use(['/api', '/v1'], (req, res) => {
  res.status(410).json({
    ok: false,
    error: 'Endpoint wyłączony: dostępna jest tylko funkcja Double VPN.',
  });
});

const distDir = path.resolve(process.cwd(), 'dist');
const preferBuiltDist =
  (process.env.NODE_ENV === 'production' || process.env.ENABLE_HMR !== 'true') &&
  fs.existsSync(distDir);

if (preferBuiltDist) {
  app.use(express.static(distDir, { index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
} else {
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

const httpServer = http.createServer(app);
httpServer.listen(PORT, HOST, () => {
  const gate = evaluateDoubleVpnGate(vmState.doubleVpn);
  console.log(
    `[Linux_Shadow] Listening on http://${HOST}:${PORT}; Double VPN=${gate.allowed ? 'active' : 'blocked'}; other connections disabled`
  );
});
