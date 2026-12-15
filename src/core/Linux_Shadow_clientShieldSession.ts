export interface ShieldSessionState {
  sessionId: string;
  token: string;
  keyEpoch: number;
  expiresAtMs: number;
}

let activeSession: ShieldSessionState | null = null;
let inflightSessionPromise: Promise<ShieldSessionState | null> | null = null;

export function getOperatorShieldSession(): ShieldSessionState | null {
  if (activeSession && activeSession.expiresAtMs <= Date.now()) activeSession = null;
  return activeSession;
}

export function setOperatorShieldSession(next: ShieldSessionState | null): void {
  activeSession = next;
}

export async function ensureOperatorShieldSession(
  label = 'Mateusz Mitek',
  adminToken?: string
): Promise<ShieldSessionState | null> {
  if (adminToken?.trim()) activeSession = null;
  if (getOperatorShieldSession()) return getOperatorShieldSession();
  if (!adminToken?.trim()) return null;
  if (inflightSessionPromise) return inflightSessionPromise;
  inflightSessionPromise = fetch('/api/security/shield/session', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
    body: JSON.stringify({ label }),
  }).then(async (res) => {
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok || typeof data.token !== 'string' || typeof data.sessionId !== 'string') return null;
    activeSession = {
      sessionId: data.sessionId,
      token: data.token,
      keyEpoch: Number(data.keyEpoch) || 1,
      expiresAtMs: Number(data.expiresAtMs) || Date.now() + 60 * 60 * 1000,
    };
    return activeSession;
  }).catch(() => null).finally(() => {
    inflightSessionPromise = null;
  });
  return inflightSessionPromise;
}

export async function shieldFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const session = await ensureOperatorShieldSession();
  const headers = new Headers(init?.headers);
  if (session) headers.set('X-Shadow-Session', session.token);
  const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) throw new Error('Niedozwolony adres API.');
  const response = await fetch(input, { ...init, headers, cache: 'no-store', redirect: 'error', signal: init?.signal ?? AbortSignal.timeout(12000) });
  if (response.status === 403 && activeSession === session) activeSession = null;
  return response;
}

export async function endOperatorShieldSession(): Promise<void> {
  const session = getOperatorShieldSession();
  try {
    if (!session) return;
    const response = await fetch('/api/security/shield/session', {
      method: 'DELETE', redirect: 'error', headers: { 'X-Shadow-Session': session.token },
      cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok && response.status !== 401 && response.status !== 403) throw new Error('Logout failed.');
  } finally { activeSession = null; }
}
