import { useState, type FormEvent } from 'react';
import { Terminal, Play } from 'lucide-react';
import { shieldFetch } from './core/Linux_Shadow_clientShieldSession';
import { ROOT_TARGET, type RootReport } from './types/Linux_Shadow_rootReport';

export default function RootConsole() {
  const [command, setCommand] = useState('');
  const [credential, setCredential] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<RootReport | null>(null);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !confirmed || !command.trim() || !credential.trim()) return;
    setBusy(true); setError(''); setReport(null); setConfirmed(false);
    try {
      const response = await shieldFetch('/api/vm/root/execute', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Root-Operator': credential },
        body: JSON.stringify({ command, confirmed: true }),
        signal: AbortSignal.timeout(35000),
      });
      const data = await response.json();
      if (!data.report) { setError(typeof data.error === 'string' ? data.error : 'Brak raportu.'); return; }
      setReport(data.report);
    } catch { setError('Brak potwierdzenia wykonania. Nie ponawiaj automatycznie. Sprawdź sesję i VM.'); }
    finally { setBusy(false); setCredential(''); }
  }
  return <section className="ls-config ls-root" aria-busy={busy}>
    <div className="ls-section-head"><h2><Terminal size={19} aria-hidden="true"/> Konsola ROOT</h2><span className="ls-muted">VM</span></div>
    <p className="ls-footnote">{ROOT_TARGET} · tylko zaufany wykonawca</p>
    <form className="ls-root-form" onSubmit={submit}>
      <div className="ls-command-editor">
      <label className="ls-field">Polecenie<textarea className="ls-mono" value={command} onChange={event => { setCommand(event.target.value); setConfirmed(false); }} maxLength={4096} rows={3} disabled={busy} required spellCheck={false} autoCapitalize="none" /></label>
      </div>
      <label className="ls-field">Token ROOT<input type="password" autoComplete="off" value={credential} onChange={event => setCredential(event.target.value)} disabled={busy} required /></label>
      <label className="ls-root-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy}/> Potwierdzam wykonanie na VM.</label>
      <button className="ls-button ls-primary" disabled={busy || !confirmed || !command.trim() || !credential.trim()}><Play size={16}/> {busy ? 'Wykonywanie…' : 'Wykonaj'}</button>
    </form>
    {error && <p className="ls-feedback ls-error" role="alert">{error}</p>}
    {report && <div className="ls-root-report" role="status">
      <h3>Raport · {({ executed: 'Sukces', failed: 'Błąd', rejected: 'Odrzucono', unknown: 'Niepotwierdzony' })[report.status]}</h3>
      <p>{report.message}</p><p className="ls-mono">ID: {report.id}</p>
      <p>UID: {report.effectiveUid ?? '—'} · Exit: {report.exitCode ?? '—'} · {report.durationMs} ms</p>
      <p className="ls-report-time"><time dateTime={report.startedAt}>{report.startedAt}</time><span aria-hidden="true"> → </span><time dateTime={report.finishedAt}>{report.finishedAt}</time></p>
      <details><summary>Etapy</summary><ol>{report.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></details>
      <details open><summary>stdout</summary><pre>{report.stdout || '—'}</pre></details>
      <details open={Boolean(report.stderr)}><summary>stderr</summary><pre>{report.stderr || '—'}</pre></details>
      <details><summary>Skutki zgłoszone przez wykonawcę</summary><ul>{report.observations.map((item, index) => <li key={index}>{item}</li>)}</ul></details>
    </div>}
  </section>;
}
