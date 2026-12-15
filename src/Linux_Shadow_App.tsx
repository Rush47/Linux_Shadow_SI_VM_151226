import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Shield, ShieldAlert } from 'lucide-react';
import {
  ensureOperatorShieldSession,
  shieldFetch,
} from './core/Linux_Shadow_clientShieldSession';
import type {
  DoubleVpnPatch,
  VmTransmissionState,
  VpnProtocol,
} from './types/Linux_Shadow_transmission';

type ApiResult = {
  ok: boolean;
  error?: string;
  message?: string;
  state?: VmTransmissionState;
};

export default function App() {
  const [adminToken, setAdminToken] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [state, setState] = useState<VmTransmissionState | null>(null);
  const [hopEndpoints, setHopEndpoints] = useState<Record<'hop1' | 'hop2', string>>({
    hop1: '',
    hop2: '',
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadState = useCallback(async () => {
    const response = await shieldFetch('/api/state');
    if (response.status === 401 || response.status === 403) {
      setAuthenticated(false); setState(null);
      throw new Error('Sesja wygasła lub dostęp został odrzucony. Zaloguj się ponownie.');
    }
    const data = (await response.json()) as ApiResult;
    if (!response.ok || !data.ok || !data.state?.doubleVpn?.hop1 || !data.state.doubleVpn.hop2) {
      throw new Error(data.error ?? 'Nie udało się odczytać stanu Double VPN.');
    }
    setState(data.state);
  }, []);

  useEffect(() => {
    let active = true;
    void ensureOperatorShieldSession().then(async (session) => {
      if (!active || !session) return;
      try {
        await loadState();
        if (active) setAuthenticated(true);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Błąd odczytu stanu.');
      }
    });
    return () => {
      active = false;
    };
  }, [loadState]);

  useEffect(() => {
    if (!state) return;
    setHopEndpoints({
      hop1: state.doubleVpn.hop1.endpoint,
      hop2: state.doubleVpn.hop2.endpoint,
    });
  }, [state?.doubleVpn.hop1.endpoint, state?.doubleVpn.hop2.endpoint]);

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = await ensureOperatorShieldSession('Mateusz Mitek', adminToken);
      if (!session) throw new Error('Nieprawidłowy SVL Token Operator.');
      await loadState();
      setAuthenticated(true);
      setAdminToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zalogować.');
    } finally {
      setBusy(false);
    }
  };

  const updateVpn = async (patch: DoubleVpnPatch) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await shieldFetch('/api/vm/double-vpn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (response.status === 401 || response.status === 403) {
        setAuthenticated(false); setState(null);
        throw new Error('Sesja wygasła lub dostęp został odrzucony. Zaloguj się ponownie.');
      }
      const data = (await response.json()) as ApiResult;
      if (!response.ok || !data.ok || !data.state?.doubleVpn?.hop1 || !data.state.doubleVpn.hop2) {
        throw new Error(data.error ?? 'Nie udało się zmienić ustawień Double VPN.');
      }
      setState(data.state);
      setNotice(data.message ?? 'Zapisano ustawienia Double VPN.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd komunikacji z serwerem.');
    } finally {
      setBusy(false);
    }
  };

  if (!authenticated || !state) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 p-6 text-slate-100">
        <form onSubmit={login} className="w-full max-w-sm space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-6">
          <div className="flex items-center gap-3">
            <Shield className="h-7 w-7 text-cyan-300" />
            <h1 className="text-lg font-semibold">Linux_Shadow · Double VPN</h1>
          </div>
          <p className="text-sm text-slate-400">Panel zarządzania polityką Double VPN. Pozostałe moduły i integracje są wyłączone.</p>
          <input
            type="password"
            autoComplete="current-password"
            aria-label="SVL Token Operator"
            placeholder="SVL_TOKEN_OPERATOR"
            value={adminToken}
            onChange={(event) => setAdminToken(event.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm"
          />
          <p className="text-xs text-slate-400">SVL Token Operator: odczytaj wygenerowany token w prywatnym terminalu poleceniem <code>npm run token:operator</code> i przepisz go w pole powyżej. W AI Studio użyj prywatnego sekretu SVL_TOKEN_OPERATOR.</p>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <button disabled={busy || !adminToken.trim()} className="w-full rounded-lg bg-cyan-400 p-3 font-semibold text-slate-950 disabled:opacity-50">
            {busy ? 'Łączenie…' : 'Zaloguj'}
          </button>
        </form>
      </main>
    );
  }

  const vpn = state.doubleVpn;
  const updateHop = (hop: 'hop1' | 'hop2', patch: Partial<{ endpoint: string; protocol: VpnProtocol }>) =>
    void updateVpn({ [hop]: patch });

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-8">
      <section className="mx-auto max-w-2xl space-y-6">
        <header className="flex items-center gap-3">
          {vpn.tunnelActive ? <Shield className="h-8 w-8 text-emerald-400" /> : <ShieldAlert className="h-8 w-8 text-rose-400" />}
          <div>
            <h1 className="text-xl font-semibold">Linux_Shadow · Double VPN</h1>
            <p className="text-sm text-slate-400">Pozostałe połączenia i moduły aplikacji są wyłączone.</p>
          </div>
        </header>

        <div className={`rounded-xl border p-4 ${vpn.tunnelActive ? 'border-emerald-700 bg-emerald-950/30' : 'border-rose-700 bg-rose-950/30'}`}>
          <p className="font-medium">{vpn.tunnelActive ? 'Polityka Double VPN aktywna' : 'Kill Switch aktywny — tunel nie jest dostępny'}</p>
          {vpn.blockReason && <p className="mt-1 text-sm text-rose-200">{vpn.blockReason}</p>}
          <p className="mt-2 text-xs text-slate-400">Zmiana ustawień polityki nie konfiguruje systemowych interfejsów VPN ani nie potwierdza routingu hosta.</p>
        </div>

        {(['hop1', 'hop2'] as const).map((hopKey) => {
          const hop = vpn[hopKey];
          return (
            <fieldset key={hopKey} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <legend className="px-2 font-medium">{hop.name}</legend>
              <label className="block space-y-1 text-sm">
                <span>Endpoint</span>
                <input
                  value={hopEndpoints[hopKey]}
                  onChange={(event) =>
                    setHopEndpoints((current) => ({ ...current, [hopKey]: event.target.value }))
                  }
                  onBlur={(event) => {
                    if (event.target.value !== hop.endpoint) updateHop(hopKey, { endpoint: event.target.value });
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Protokół</span>
                <select
                  value={hop.protocol}
                  onChange={(event) => updateHop(hopKey, { protocol: event.target.value as VpnProtocol })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5"
                >
                  <option value="WireGuard">WireGuard</option>
                  <option value="OpenVPN-DCO">OpenVPN-DCO</option>
                </select>
              </label>
              <p className="text-xs text-slate-400">Stan zapisany: {hop.connected ? 'połączony' : 'rozłączony'}</p>
            </fieldset>
          );
        })}

        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
        <button
          type="button"
          disabled={busy}
          onClick={() => void updateVpn({ restoreDoubleVpn: true })}
          className="w-full rounded-lg bg-emerald-400 p-3 font-semibold text-slate-950 disabled:opacity-50"
        >
          {busy ? 'Zapisywanie…' : 'Przywróć politykę Double VPN'}
        </button>
      </section>
    </main>
  );
}
