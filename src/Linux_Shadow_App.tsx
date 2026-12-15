import { useState, type FormEvent } from 'react';
import RootConsole from './Linux_Shadow_RootConsole';
import { ArrowDown, ArrowRight, Eye, EyeOff, Lock, LogOut, RefreshCw, RotateCcw, Save, Server, Shield, ShieldAlert } from 'lucide-react';
import { ensureOperatorShieldSession, endOperatorShieldSession, setOperatorShieldSession, shieldFetch } from './core/Linux_Shadow_clientShieldSession';
import type { DoubleVpnPatch, DoubleVpnPolicyState, VmTransmissionState, VpnProtocol, VpnHostTelemetry } from './types/Linux_Shadow_transmission';

type HopKey = 'hop1' | 'hop2';
type Draft = Record<HopKey, { endpoint: string; protocol: VpnProtocol }>;
type ApiResult = { ok: boolean; error?: string; state?: VmTransmissionState };
const HOPS = ['hop1', 'hop2'] as const;

export function makeDraft(vpn: DoubleVpnPolicyState): Draft {
  return {
    hop1: { endpoint: vpn.hop1.endpoint, protocol: vpn.hop1.protocol },
    hop2: { endpoint: vpn.hop2.endpoint, protocol: vpn.hop2.protocol },
  };
}

function Brand() {
  return <div className="ls-brand"><span className="ls-mark"><Shield size={23} strokeWidth={1.7} aria-hidden="true" /></span><span>Linux_Shadow<small>DOUBLE VPN</small></span></div>;
}

function Feedback({ error, notice }: { error: string; notice?: string }) {
  return <>
    {error && <p className="ls-feedback ls-error" role="alert">{error}</p>}
    {notice && !error && <p className="ls-feedback" role="status">{notice}</p>}
  </>;
}

export function PolicyPanel({ vpn, telemetry, draft, busy, onEdit, onSave, onReset, onRestore }: {
  vpn: DoubleVpnPolicyState;
  telemetry?: VpnHostTelemetry;
  draft: Draft;
  busy: boolean;
  onEdit: (key: HopKey, patch: Partial<Draft[HopKey]>) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
  onRestore: () => void;
}) {
  const dirty = HOPS.some(key => draft[key].endpoint !== vpn[key].endpoint || draft[key].protocol !== vpn[key].protocol);
  const StatusIcon = ShieldAlert;
  return <>
    <section className="ls-status-panel" aria-label="Stan polityki">
      <div className="ls-status-main">
        <span className="ls-status-symbol ls-danger"><StatusIcon size={28} strokeWidth={1.7} aria-hidden="true" /></span>
        <div><p className="ls-kicker">POLITYKA DOUBLE VPN</p><h1>Niezweryfikowana</h1></div>
        <span className="ls-pill ls-neutral">Kill switch: niezweryfikowany</span>
      </div>
      {vpn.blockReason && <p className="ls-feedback ls-error" role="alert">{vpn.blockReason}</p>}
      <div className="ls-host-note"><span className="ls-dot ls-dot-amber" aria-hidden="true" />VPN hosta: niezweryfikowany · {telemetry?.status === 'measured' ? 'odczyt interfejsów' : telemetry?.status === 'unavailable' ? 'brak odpowiedzi VM' : 'brak konfiguracji VM'}{telemetry?.measuredAt && <> · Pomiar: <time dateTime={telemetry.measuredAt}>{telemetry.measuredAt}</time></>}</div>
    </section>
    <form className="ls-config" onSubmit={onSave}>
      <div className="ls-section-head"><h2>Węzły</h2><span className="ls-muted">Konfiguracja</span></div>
      <div className="ls-hop-grid">
        {HOPS.map((key, index) => {
          const measurement = telemetry?.[key];
          return <fieldset className="ls-hop" key={key} disabled={busy}>
            <legend className="ls-sr-only">Hop {index + 1}</legend>
            <div className="ls-hop-head"><span className="ls-node-icon"><Server size={20} aria-hidden="true" /></span><div><p className="ls-kicker">HOP 0{index + 1}</p><h3>{index === 0 ? 'Wejście' : 'Wyjście'}</h3></div></div>
            <label className="ls-field"><span>Endpoint</span><input className="ls-mono" autoCapitalize="none" spellCheck={false} required maxLength={260} value={draft[key].endpoint} onChange={event => onEdit(key, { endpoint: event.target.value })} /></label>
            <label className="ls-field"><span>Protokół</span><select value={draft[key].protocol} onChange={event => onEdit(key, { protocol: event.target.value as VpnProtocol })}><option>WireGuard</option><option>OpenVPN-DCO</option></select></label>
            <span className="ls-saved-state"><span className={'ls-dot ' + (measurement?.recentHandshake ? 'ls-dot-neutral' : 'ls-dot-amber')} aria-hidden="true" />{measurement ? (measurement.recentHandshake ? 'Handshake WireGuard potwierdzony' : 'Brak świeżego handshake') : 'Brak pomiaru'}</span>
          {measurement && <p className="ls-footnote">{measurement.interfaceName} · {measurement.endpoint} · {measurement.lastHandshakeAt ?? 'brak handshake'}</p>}
          </fieldset>;
        })}
        <span className="ls-route-arrow" aria-hidden="true"><ArrowRight className="ls-arrow-horizontal" size={18}/><ArrowDown className="ls-arrow-vertical" size={18}/></span>
      </div>
      <div className="ls-actions">
        <button type="button" className="ls-button ls-secondary" disabled={busy || dirty} onClick={onRestore}><RotateCcw size={17} aria-hidden="true" />Przywróć politykę</button>
        <div className="ls-action-right">
          {dirty && <button type="button" className="ls-button ls-plain" disabled={busy} onClick={onReset}>Cofnij</button>}
          <button type="submit" className="ls-button ls-primary" disabled={busy || !dirty}><Save size={17} aria-hidden="true" />Zapisz</button>
        </div>
      </div>
      <p className="ls-footnote">Zmiany dotyczą polityki, nie tuneli ani firewalla systemu.</p>
    </form>
  </>;
}

export default function App() {
  const [adminToken, setAdminToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [state, setState] = useState<VmTransmissionState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function acceptState(next: VmTransmissionState) {
    setState(next);
    setDraft(makeDraft(next.doubleVpn));
  }

  async function readState(response: Response) {
    if (response.status === 401 || response.status === 403) {
      setOperatorShieldSession(null); setState(null); setDraft(null);
      throw new Error('Zaloguj się ponownie.');
    }
    const data = (await response.json()) as ApiResult;
    if (!response.ok || !data.ok || !data.state?.doubleVpn?.hop1 || !data.state.doubleVpn.hop2) {
      throw new Error(data.error ?? 'Błąd odczytu.');
    }
    return data.state;
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await task(); }
    catch (err) { setError(err instanceof Error && err.name === 'Error' ? err.message : 'Brak odpowiedzi serwera.'); }
    finally { setBusy(false); }
  }

  const login = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const session = await ensureOperatorShieldSession('Operator', adminToken);
      if (!session) throw new Error('Nieprawidłowy token lub brak dostępu.');
      acceptState(await readState(await shieldFetch('/api/state', { signal: AbortSignal.timeout(35000) })));
      setAdminToken(''); setShowToken(false);
    });
  };

  const update = (patch: DoubleVpnPatch) => void run(async () => {
    const next = await readState(await shieldFetch('/api/vm/double-vpn', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch), signal: AbortSignal.timeout(35000),
    }));
    acceptState(next);
    setNotice('Zapisano politykę.');
  });

  if (!state || !draft) return <main className="ls-login-page">
    <section className="ls-login">
      <Brand />
      <form className="ls-login-form" onSubmit={login}>
        <h1>Operator</h1>
        <label className="ls-field"><span>SVL Token Operator</span><div className="ls-token-input"><Lock size={18} aria-hidden="true" /><input type={showToken ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required value={adminToken} onChange={event => setAdminToken(event.target.value)} /><button type="button" className="ls-icon-button" aria-label={showToken ? 'Ukryj token' : 'Pokaż token'} onClick={() => setShowToken(value => !value)}>{showToken ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div></label>
        <Feedback error={error} notice={notice} />
        <button type="submit" className="ls-button ls-primary ls-full" disabled={busy || !adminToken.trim()}>{busy ? 'Łączenie…' : 'Zaloguj'}<ArrowRight size={18} aria-hidden="true" /></button>
        <details className="ls-token-help"><summary>Skąd wziąć token?</summary><p>Prywatny terminal: <code>npm run token:operator</code>. AI Studio: Secrets → SVL_TOKEN_OPERATOR.</p></details>
      </form>
    </section>
  </main>;

  const vpn = state.doubleVpn;
  const dirty = HOPS.some(key => draft[key].endpoint !== vpn[key].endpoint || draft[key].protocol !== vpn[key].protocol);
  const logout = () => void run(async () => {
    try { await endOperatorShieldSession(); }
    catch { setNotice('Sesja lokalna zamknięta; serwer nie potwierdził wylogowania.'); }
    finally { setState(null); setDraft(null); setAdminToken(''); setShowToken(false); }
  });
  return <main className="ls-shell" aria-busy={busy}>
    <header className="ls-header"><Brand/><div className="ls-toolbar">
      <button type="button" className="ls-icon-button" title="Odśwież stan" aria-label="Odśwież stan" disabled={busy || dirty} onClick={() => void run(async () => { acceptState(await readState(await shieldFetch('/api/state', { signal: AbortSignal.timeout(35000) }))); setNotice('Stan odświeżony.'); })}><RefreshCw size={19}/></button>
      <button type="button" className="ls-icon-button" title="Wyloguj" aria-label="Wyloguj" disabled={busy} onClick={logout}><LogOut size={19}/></button>
    </div></header>
    <div className="ls-content">
      <div className="ls-policy-column">
      <PolicyPanel vpn={vpn} telemetry={state.vpnTelemetry} draft={draft} busy={busy} onEdit={(key, patch) => setDraft(current => current ? { ...current, [key]: { ...current[key], ...patch } } : current)} onSave={event => { event.preventDefault(); if (dirty) update(draft); }} onReset={() => setDraft(makeDraft(vpn))} onRestore={() => update({ restoreDoubleVpn: true })}/>
      <Feedback error={error} notice={notice}/>
      </div>
      <RootConsole />
    </div>
  </main>;
}
