// Ephemeral in-memory operator session holder for Shadow Anti-Eavesdrop Shield.
// Intentionally kept strictly in JavaScript memory (never written to localStorage/sessionStorage).

export interface ShieldSessionState {
  sessionId: string;
  token: string;
  keyEpoch: number;
  expiresAtMs: number;
}

let activeSession: ShieldSessionState | null = null;
let inflightSessionPromise: Promise<ShieldSessionState | null> | null = null;

export function getOperatorShieldSession(): ShieldSessionState | null {
  if (activeSession && activeSession.expiresAtMs <= Date.now()) {
    activeSession = null;
  }
  return activeSession;
}

export function setOperatorShieldSession(next: ShieldSessionState | null): void {
  activeSession = next;
}

export async function ensureOperatorShieldSession(
  label = 'Mateusz Mitek',
  adminToken?: string
): Promise<ShieldSessionState | null> {
  const current = getOperatorShieldSession();
  if (current) return current;
  if (inflightSessionPromise) return inflightSessionPromise;

  inflightSessionPromise = fetch('/api/security/shield/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
    body: JSON.stringify({ label }),
  })
    .then(async (res) => {
      if (!res.ok) {
        if (res.status === 401) window.dispatchEvent(new Event('shadow:authentication-required'));
        return null;
      }
      const data = await res.json();
      if (data?.ok && typeof data.token === 'string' && typeof data.sessionId === 'string') {
        const next: ShieldSessionState = {
          sessionId: data.sessionId,
          token: data.token,
          keyEpoch: Number(data.keyEpoch) || 1,
          expiresAtMs: Number(data.expiresAtMs) || Date.now() + 3_600_000,
        };
        activeSession = next;
        return next;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflightSessionPromise = null;
    });

  return inflightSessionPromise;
}

export function buildShieldHeaders(extraHeaders?: HeadersInit): Headers {
  const headers = new Headers(extraHeaders);
  const current = getOperatorShieldSession();
  if (current?.token) {
    headers.set('X-Shadow-Session', current.token);
  }
  headers.set('X-Shadow-Operator', 'Mateusz Mitek');
  return headers;
}

export function buildAuthenticatedWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live-transmission`;
}

export function buildAuthenticatedWsProtocols(): string[] {
  const current = getOperatorShieldSession();
  return current?.token ? ['shadow-session', `shadow-token.${current.token}`] : [];
}

export async function shieldFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const target = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  if (target.origin !== window.location.origin) throw new Error('Token operatora nie może być wysyłany poza bieżący origin.');
  if (!getOperatorShieldSession()) {
    await ensureOperatorShieldSession('Mateusz Mitek');
  }
  const headers = buildShieldHeaders(init?.headers);
  const res = await fetch(input, {
    ...init,
    headers,
  });
  if (res.status === 403) {
    try {
      const cloned = res.clone();
      const body = (await cloned.json()) as {
        lockedByOperator?: boolean;
        reasonCode?: string;
        authRequired?: boolean;
        blocked?: boolean;
      };
      const isRecoverableSessionFailure =
        Boolean(body?.authRequired) ||
        (Boolean(body?.lockedByOperator) &&
          !body?.blocked &&
          body.reasonCode !== 'IMPERSONATION');
      if (isRecoverableSessionFailure) {
        activeSession = null;
        const renewed = await ensureOperatorShieldSession('Mateusz Mitek');
        if (renewed?.token) {
          const retryHeaders = buildShieldHeaders(init?.headers);
          return fetch(input, {
            ...init,
            headers: retryHeaders,
          });
        }
        if (body.authRequired) {
          window.dispatchEvent(new Event('shadow:authentication-required'));
        }
        return res;
      }
    } catch {
      // keep original 403 response
    }
  }
  return res;
}
