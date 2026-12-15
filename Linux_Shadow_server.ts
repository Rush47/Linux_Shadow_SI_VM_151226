import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { ApiRequestBudget } from './src/core/Linux_Shadow_requestBudget.ts';
import { loadPreviewAssets } from './src/core/Linux_Shadow_previewAssets.ts';
import { readMitekVpnTelemetry, stripUnverifiedVpnState } from './src/core/Linux_Shadow_vpnTelemetry.ts';
import { buildRootReport, configuredRunner } from './src/core/Linux_Shadow_rootExecutor.ts';
import { previewFrameAncestors } from './src/core/Linux_Shadow_previewPolicy.ts';
import {
  applyDoubleVpnPatch,
  createInitialDoubleVpnPolicy,
  evaluateDoubleVpnGate,
} from './src/core/Linux_Shadow_doubleVpnGuard.ts';
import { CredentialFailureLimiter, isInternalNetworkAddress, isValidAdminCredential, resolveRootCredential, securityAudit } from './src/core/Linux_Shadow_serverSecurity.ts';
import type { DoubleVpnPatch, VmTransmissionState } from './src/types/Linux_Shadow_transmission.ts';

import { resolveOperatorToken } from './src/core/Linux_Shadow_operatorToken.ts';
import { readPrivateState, writePrivateState, ensurePrivateDataDir } from './src/core/Linux_Shadow_privateState.ts';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'vm-transmission-state.json');
// Resolve once, before listening. Never log the credential or allow unauthenticated fallback.
const frameAncestors = previewFrameAncestors(process.env.SHADOW_PREVIEW_ORIGINS);
const distDir = path.resolve(process.cwd(), 'dist');
// Snapshot only the published HTML and JS/CSS at startup; never serve live filesystem paths.
const previewAssets = loadPreviewAssets(distDir);
ensurePrivateDataDir(DATA_DIR);
const operatorToken = resolveOperatorToken(process.env, DATA_DIR);
const rootCredential = resolveRootCredential(operatorToken);
if (!rootCredential) securityAudit('root_credential_unconfigured');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', false);

type OperatorSession = {
  sessionId: string;
  expiresAtMs: number;
  lastUsedAtMs: number;
};

const sessions = new Map<string, OperatorSession>();
const loginFailures = new CredentialFailureLimiter();
const rootFailures = new CredentialFailureLimiter();
const MAX_SESSIONS = 128;
const apiBudget = new ApiRequestBudget();
const MAX_ACTIVE_API = 32;
let activeApi = 0;
const SESSION_IDLE_MS = 15 * 60 * 1000;
const sessionKey = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

function allowCredentialAttempt(req: express.Request, res: express.Response, limiter: CredentialFailureLimiter): boolean {
  const wait = limiter.retryAfter(req.ip ?? 'unknown');
  if (!wait) return true;
  res.setHeader('Retry-After', String(wait));
  res.status(429).json({ ok: false, error: 'Zbyt wiele nieudanych prób. Spróbuj ponownie później.' });
  return false;
}

function createInitialState(): VmTransmissionState {
  return {
    schemaVersion: 1,
    syncRevision: 1,
    lastSyncedAt: new Date().toISOString(),
    doubleVpn: createInitialDoubleVpnPolicy(),
  } as VmTransmissionState;
}

function loadState(): VmTransmissionState {
  const stored = readPrivateState(STATE_FILE);
  if (stored === null) return createInitialState();
  try {
    const parsed = JSON.parse(stored) as Partial<VmTransmissionState>;
    if (parsed.doubleVpn) {
      const base = createInitialState();
      const sanitized = stripUnverifiedVpnState({
        ...base.doubleVpn, ...parsed.doubleVpn,
        hop1: { ...base.doubleVpn.hop1, ...parsed.doubleVpn.hop1 },
        hop2: { ...base.doubleVpn.hop2, ...parsed.doubleVpn.hop2 },
      });
      // Rebuild only allowlisted configuration fields, never hydrate arbitrary saved objects.
      const patch: DoubleVpnPatch = { requestedMode: sanitized.requestedMode };
      for (const key of ['hop1','hop2'] as const) {
        const hop = sanitized[key];
        patch[key] = { name: hop.name, protocol: hop.protocol, ...(hop.endpoint ? { endpoint: hop.endpoint } : {}) };
      }
      const checked = applyDoubleVpnPatch(base, patch);
      if (!checked.ok) throw new Error('Invalid stored policy.');
      return checked.state as VmTransmissionState;
    }
  } catch {
    securityAudit('state_invalid');
    // Safe empty policy; unsafe files are rejected before this parse.
  }
  return createInitialState();
}

let vmState = loadState();

function persistState(next: VmTransmissionState): void {
  writePrivateState(STATE_FILE, next);
}

function internalCidrs(): readonly string[] {
  return (process.env.SHADOW_INTERNAL_CIDRS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function isInternalRequest(req: express.Request): boolean {
  return isInternalNetworkAddress(req.ip ?? '', internalCidrs());
}

function getSession(req: express.Request): OperatorSession | null {
  const token =
    req.header('x-shadow-session') ??
    req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const key = sessionKey(token);
  const session = sessions.get(key);
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAtMs <= now || session.lastUsedAtMs + SESSION_IDLE_MS <= now) {
    sessions.delete(key);
    return null;
  }
  session.lastUsedAtMs = now;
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
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (frameAncestors === "'none'") res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', `default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors ${frameAncestors}`);
  next();
});

// Browser requests from other sites must not reach the protected API.
app.use(['/api', '/v1'], (req, res, next) => {
  const site = req.header('sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') {
    res.status(403).json({ ok: false, error: 'Niedozwolone źródło żądania.' });
    return;
  }
  next();
});
// Bound all API traffic, including malformed bodies and unauthenticated callers.
app.use(['/api', '/v1'], (req, res, next) => {
  const wait = apiBudget.take(req.ip ?? 'unknown');
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ ok: false, error: 'Limit żądań API.' });
    return;
  }
  if (activeApi >= MAX_ACTIVE_API) {
    res.setHeader('Retry-After', '2');
    res.status(503).json({ ok: false, error: 'Serwer zajęty.' });
    return;
  }
  activeApi++;
  let released = false;
  const release = () => { if (!released) { released = true; activeApi--; } };
  res.once('finish', release);
  res.once('close', release);
  next();
});
// Parse only API bodies, without compressed payloads.
app.use('/api', express.json({ limit: '32kb', strict: true, inflate: false }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'double-vpn', enabled: true });
});

app.post('/api/security/shield/session', (req, res) => {
  if (!allowCredentialAttempt(req, res, loginFailures)) return;
  const authorization = req.header('authorization');
  const adminHeader = req.header('x-admin-token');
  if (!isValidAdminCredential(authorization, adminHeader, operatorToken)) {
    loginFailures.record(req.ip ?? 'unknown');
    securityAudit('login_denied', { source: req.ip ?? 'unknown' });
    res.status(401).json({ ok: false, error: 'Nieprawidłowy token operatora.' });
    return;
  }
  loginFailures.clear(req.ip ?? 'unknown');
  const now = Date.now();
  for (const [key, session] of sessions) if (session.expiresAtMs <= now || session.lastUsedAtMs + SESSION_IDLE_MS <= now) sessions.delete(key);
  if (sessions.size >= MAX_SESSIONS) {
    res.status(429).json({ ok: false, error: 'Limit aktywnych sesji. Zakończ nieużywaną sesję.' });
    return;
  }
  const sessionId = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAtMs = Date.now() + 60 * 60 * 1000;
  sessions.set(sessionKey(token), { sessionId, expiresAtMs, lastUsedAtMs: now });
  securityAudit('login_success', { sessionId, source: req.ip ?? 'unknown' });
  res.json({
    ok: true,
    sessionId,
    token,
    keyEpoch: 1,
    expiresAtMs,
  });
});

app.delete('/api/security/shield/session', (req, res) => {
  const session = getSession(req);
  if (!session) { res.status(403).json({ ok: false }); return; }
  const token = req.header('x-shadow-session') ?? req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  sessions.delete(sessionKey(token));
  securityAudit('logout', { sessionId: session.sessionId });
  res.status(204).end();
});

app.get('/api/state', async (req, res) => {
  if (!requireSession(req, res)) return;
  const vpnTelemetry = await readMitekVpnTelemetry();
  res.json({ ok: true, state: { ...vmState, vpnTelemetry } });
});

app.post('/api/vm/double-vpn', async (req, res) => {
  if (!requireSession(req, res)) return;
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    res.status(400).json({ ok: false, error: 'Wymagany obiekt JSON.' }); return;
  }
  const patch = req.body as DoubleVpnPatch;
  const updated = applyDoubleVpnPatch(vmState, patch);
  if (!updated.ok) {
    res.status(400).json(updated);
    return;
  }
  persistState(updated.state);
  vmState = updated.state;
  securityAudit('vpn_policy_saved', { blocked: updated.blocked, sessionId: getSession(req)?.sessionId ?? 'unknown' });
  res.json({ ok: true, blocked: updated.blocked, message: updated.logMessage, state: { ...vmState, vpnTelemetry: await readMitekVpnTelemetry() } });
});

let rootBusy = false;
app.post('/api/vm/root/execute', async (req, res) => {
  if (!requireSession(req, res)) return;
  if (!rootCredential) { res.status(503).json({ ok: false, error: 'Brak odrębnego poświadczenia ROOT.' }); return; }
  if (!allowCredentialAttempt(req, res, rootFailures)) return;
  if (!isValidAdminCredential(undefined, req.header('x-root-operator'), rootCredential)) {
    rootFailures.record(req.ip ?? 'unknown');
    securityAudit('root_auth_denied', { source: req.ip ?? 'unknown' });
    res.status(401).json({ ok: false, error: 'Wymagane ponowne uwierzytelnienie operatora.' }); return;
  }
  rootFailures.clear(req.ip ?? 'unknown');
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' ||
      Array.isArray(req.body) || Object.keys(req.body).some(k => k !== 'command' && k !== 'confirmed') ||
      typeof req.body.command !== 'string' || typeof req.body.confirmed !== 'boolean') {
    res.status(400).json({ ok: false, error: 'Nieprawidłowe żądanie ROOT.' }); return;
  }
  if (rootBusy) { res.status(409).json({ ok: false, error: 'Wykonawca zajęty.' }); return; }
  rootBusy = true;
  try {
    const secrets = [operatorToken, rootCredential, req.header('x-shadow-session') ?? '', req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? '', ...Object.entries(process.env)
      .filter(([name, value]) => value && value.length >= 8 && /TOKEN|SECRET|PASSWORD|KEY|CREDENTIAL|AUTH/i.test(name))
      .map(([, value]) => value!)];
    securityAudit('root_requested', { sessionId: getSession(req)?.sessionId ?? 'unknown' });
    const report = await buildRootReport(req.body?.command, req.body?.confirmed === true, configuredRunner(), secrets);
    securityAudit('root_result', { reportId: report.id, status: report.status, exitCode: report.exitCode, durationMs: report.durationMs });
    res.json({ ok: report.status === 'executed', report });
  } finally { rootBusy = false; }
});

app.use(['/api', '/v1'], (req, res) => {
  res.status(410).json({
    ok: false,
    error: 'Endpoint wyłączony.',
  });
});

// Serve only the in-memory publication snapshot; no directory traversal, dotfiles or symlinks.
app.get('/', (_req, res) => {
  const asset = previewAssets.get('/')!;
  res.type(asset.type).send(asset.bytes);
});
app.get('/assets/:file', (req, res, next) => {
  const asset = previewAssets.get('/assets/' + req.params.file);
  if (!asset) { next(); return; }
  res.type(asset.type).send(asset.bytes);
});
// A missing JS/CSS chunk must never receive HTML with a 200 response.
app.use((_req, res) => res.status(404).type('text').send('Linux_Shadow: resource not found.'));
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) { next(err); return; }
  const status = (err as {status?: number} | null)?.status;
  if (status === 400 || status === 413 || status === 415) { res.status(status).json({ ok: false, error: 'Nieprawidłowe lub zbyt duże żądanie.' }); return; }
  securityAudit('server_error');
  res.status(500).json({ ok: false, error: 'Błąd serwera Linux_Shadow. Sprawdź konfigurację i logi procesu.' });
});

const httpServer = http.createServer({ maxHeaderSize: 16384, headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000 }, app);
httpServer.maxConnections = 256;
httpServer.maxHeadersCount = 64;
httpServer.maxRequestsPerSocket = 100;
httpServer.listen(PORT, HOST, () => {
  const address = httpServer.address();
  const activePort = typeof address === 'object' && address ? address.port : PORT;
  const gate = evaluateDoubleVpnGate(vmState.doubleVpn);
  console.log(
    `[Linux_Shadow] Listening on http://${HOST}:${activePort}; policy=${gate.allowed ? 'valid' : 'invalid'}; VPN host unverified`
  );
});
