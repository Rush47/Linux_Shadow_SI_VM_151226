import type {
  DoubleVpnPatch,
  DoubleVpnPolicyState,
  VmTransmissionState,
  VpnConnectionMode,
  VpnProtocol,
} from '../types/Linux_Shadow_transmission';

const ENDPOINT_REGEX = /^[a-zA-Z0-9.-]+:\d{1,5}$/;
const VALID_MODES = new Set<VpnConnectionMode>(['double-vpn', 'single-vpn', 'direct']);
const VALID_PROTOCOLS = new Set<VpnProtocol>(['WireGuard', 'OpenVPN-DCO']);

export function createInitialDoubleVpnPolicy(
  _nowIso = new Date().toISOString()
): DoubleVpnPolicyState {
  return {
    enforceDoubleVpnOnly: true,
    requestedMode: 'double-vpn',
    hop1: {
      id: 'hop1',
      name: 'Wejście',
      protocol: 'WireGuard',
      endpoint: '',
      cipher: 'ChaCha20-Poly1305',
      connected: false,
      latencyMs: null,
    },
    hop2: {
      id: 'hop2',
      name: 'Wyjście',
      protocol: 'WireGuard',
      endpoint: '',
      cipher: 'ChaCha20-Poly1305',
      connected: false,
      latencyMs: null,
    },
    tunnelActive: false,
    killSwitchEngaged: false,
    blockReason: 'Brak potwierdzenia rzeczywistego łańcucha VPN.',
    blockedAttemptsCount: 0,
    lastVerifiedAt: null,
  };
}

export function evaluateDoubleVpnGate(policy: DoubleVpnPolicyState): {
  allowed: boolean;
  reason: string | null;
} {
  if (policy.requestedMode !== 'double-vpn') {
    const modeLabel =
      policy.requestedMode === 'direct'
        ? 'połączenie bezpośrednie (bez VPN)'
        : 'pojedynczy VPN (single-hop)';
    return {
      allowed: false,
      reason: `Reguła Double VPN Only zablokowała ${modeLabel}. Dozwolone jest wyłącznie dwuskokowe połączenie Double VPN.`,
    };
  }

  if (!policy.hop1.endpoint || !policy.hop2.endpoint) {
    return { allowed: false, reason: 'Skonfiguruj oba endpointy.' };
  }

  if (
    policy.hop1.endpoint.trim().toLowerCase() ===
    policy.hop2.endpoint.trim().toLowerCase()
  ) {
    return {
      allowed: false,
      reason:
        'Reguła Double VPN Only: Hop 1 i Hop 2 muszą wskazywać na dwa różne serwery VPN.',
    };
  }

  return { allowed: true, reason: null };
}

export function applyDoubleVpnPatch(
  state: VmTransmissionState,
  patch: DoubleVpnPatch,
  nowIso = new Date().toISOString()
): { ok: true; state: VmTransmissionState; logMessage: string; blocked: boolean } | { ok: false; error: string } {
  const cur = state.doubleVpn;
  const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  const invalid = { ok: false as const, error: 'Nieprawidłowa struktura aktualizacji polityki VPN.' };
  if (!isRecord(patch) || Object.keys(patch).some(k => !['requestedMode','hop1','hop2','restoreDoubleVpn'].includes(k))) return invalid;
  if (patch.restoreDoubleVpn !== undefined && typeof patch.restoreDoubleVpn !== 'boolean') return invalid;
  if (patch.restoreDoubleVpn && Object.keys(patch).length !== 1) return invalid;
  for (const hop of [patch.hop1, patch.hop2]) {
    if (hop !== undefined && (!isRecord(hop) || Object.keys(hop).some(k => !['name','protocol','endpoint','connected'].includes(k)))) return invalid;
  }

  if (patch.restoreDoubleVpn === true) {
    const restored: DoubleVpnPolicyState = {
      ...cur,
      enforceDoubleVpnOnly: true,
      requestedMode: 'double-vpn',
      hop1: { ...cur.hop1, connected: false },
      hop2: { ...cur.hop2, connected: false },
      tunnelActive: false,
      killSwitchEngaged: false,
      blockReason: 'Brak potwierdzenia rzeczywistego łańcucha VPN.',
      lastVerifiedAt: null,
    };
    const gate = evaluateDoubleVpnGate(restored);
    const finalPolicy: DoubleVpnPolicyState = {
      ...restored,
      tunnelActive: false,
      killSwitchEngaged: false,
      blockReason: gate.reason ?? 'Brak potwierdzenia rzeczywistego łańcucha VPN.',
    };
    const msg = gate.allowed
      ? 'Przywrócono ustawienia polityki; nie zestawiono tunelu.'
      : gate.reason ?? 'Nie udało się przywrócić polityki Double VPN.';
    return {
      ok: true,
      blocked: !gate.allowed,
      logMessage: msg,
      state: {
        ...state,
        doubleVpn: finalPolicy,
      },
    };
  }

  const nextHop1 = { ...cur.hop1 };
  const nextHop2 = { ...cur.hop2 };
  let nextMode: VpnConnectionMode = cur.requestedMode;

  if (patch.requestedMode !== undefined) {
    if (!VALID_MODES.has(patch.requestedMode)) {
      return { ok: false, error: 'Nieprawidłowy tryb połączenia VPN.' };
    }
    nextMode = patch.requestedMode;
  }

  for (const [key, target] of [
    ['hop1', nextHop1],
    ['hop2', nextHop2],
  ] as const) {
    const hopPatch = patch[key];
    if (!hopPatch) continue;
    if (hopPatch.name !== undefined) {
      const name = typeof hopPatch.name === 'string' ? hopPatch.name.trim() : '';
      if (!name || name.length > 64) {
        return { ok: false, error: `Nazwa ${key.toUpperCase()} musi mieć 1–64 znaki.` };
      }
      target.name = name;
    }
    if (hopPatch.protocol !== undefined) {
      if (!VALID_PROTOCOLS.has(hopPatch.protocol)) {
        return { ok: false, error: 'Dozwolone protokoły VPN: WireGuard lub OpenVPN-DCO.' };
      }
      target.protocol = hopPatch.protocol;
      target.cipher =
        hopPatch.protocol === 'WireGuard' ? 'ChaCha20-Poly1305' : 'AES-256-GCM';
    }
    if (hopPatch.endpoint !== undefined) {
      const ep = typeof hopPatch.endpoint === 'string' ? hopPatch.endpoint.trim() : '';
      if (!ENDPOINT_REGEX.test(ep) || Number(ep.split(':').at(-1)) < 1 || Number(ep.split(':').at(-1)) > 65535) {
        return {
          ok: false,
          error: `Endpoint ${key.toUpperCase()} musi mieć format host:port (np. ch-zrh-01.vpn.internal:51820).`,
        };
      }
      target.endpoint = ep;
    }
    if (hopPatch.connected !== undefined) {
      return { ok: false, error: 'Stan połączenia jest odczytywany z VM, nie ustawiany przez API.' };
    }
  }

  const candidate: DoubleVpnPolicyState = {
    ...cur,
    enforceDoubleVpnOnly: true,
    requestedMode: nextMode,
    hop1: nextHop1,
    hop2: nextHop2,
    lastVerifiedAt: null,
  };

  const gate = evaluateDoubleVpnGate(candidate);
  const blocked = !gate.allowed;

  const finalPolicy: DoubleVpnPolicyState = {
    ...candidate,
    tunnelActive: false,
    killSwitchEngaged: false,
    blockReason: gate.reason ?? 'Brak potwierdzenia rzeczywistego łańcucha VPN.',
    blockedAttemptsCount: cur.blockedAttemptsCount + (blocked ? 1 : 0),
  };

  const logMessage = blocked
    ? gate.reason ?? 'Zablokowano połączenie niezgodne z regułą Double VPN Only.'
    : 'Zapisano politykę Double VPN; stan tunelu pozostaje niezweryfikowany.';

  return {
    ok: true,
    blocked,
    logMessage,
    state: {
      ...state,
      doubleVpn: finalPolicy,
    },
  };
}
