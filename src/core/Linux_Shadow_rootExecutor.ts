import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ROOT_TARGET, type RootReport } from '../types/Linux_Shadow_rootReport.ts';

type Runner = (request: string) => Promise<string>;
const LIMIT_MS = 25000;

// Only a trusted, separately installed launcher; never a shell from this checkout.
export function trustedLauncher(configured = process.env.SHADOW_ROOT_EXECUTOR, workspace = process.cwd(), expectedSha256 = process.env.SHADOW_ROOT_EXECUTOR_SHA256): string | null {
  if (!configured || !path.isAbsolute(configured) || process.getuid?.() === 0 || !/^[a-fA-F0-9]{64}$/.test(expectedSha256 ?? '')) return null;
  try {
    const real = fs.realpathSync(configured);
    const root = fs.realpathSync(workspace);
    if (real !== configured || real === root || real.startsWith(root + path.sep)) return null;
    const stat = fs.lstatSync(real);
    if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o6022) !== 0) return null;
    for (let dir = path.dirname(real); ; dir = path.dirname(dir)) {
      const parent = fs.lstatSync(dir);
      if (!parent.isDirectory() || parent.uid !== 0 || (parent.mode & 0o022) !== 0) return null;
      if (dir === path.dirname(dir)) break;
    }
    fs.accessSync(real, fs.constants.X_OK);
    if (!launcherHashMatches(real, expectedSha256!)) return null;
    return real;
  } catch { return null; }
}

export function launcherHashMatches(file: string, expected: string): boolean {
  if (!/^[a-fA-F0-9]{64}$/.test(expected)) return false;
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > 16 * 1024 * 1024) return false;
    const digest = crypto.createHash('sha256').update(fs.readFileSync(fd)).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(expected, 'hex'));
  } catch { return false; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

let launcherBusy = false;
export function configuredRunner(): Runner | null {
  const launcher = trustedLauncher();
  if (!launcher) return null;
  return async input => {
    if (launcherBusy) throw new Error('Runner is busy.');
    // Recheck the root-owned file and pin immediately before spawning.
    if (trustedLauncher() !== launcher) throw new Error('Runner integrity check failed.');
    launcherBusy = true;
    try { return await new Promise<string>((resolve, reject) => {
    const child = execFile(launcher, [], {
      cwd: '/', env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/nonexistent' },
      shell: false, timeout: LIMIT_MS + 3000, killSignal: 'SIGKILL',
      maxBuffer: 128 * 1024, encoding: 'utf8',
    }, (error, stdout) => error ? reject(new Error('Runner transport failed.')) : resolve(stdout));
    child.stdin?.on('error', () => {});
    child.stdin?.end(input + '\n');
    }); } finally { launcherBusy = false; }
  };
}

export async function buildRootReport(command: unknown, confirmed: boolean, runner: Runner | null, protectedValues: string[] = []): Promise<RootReport> {
  const started = Date.now();
  const report: RootReport = {
    id: crypto.randomUUID(), target: ROOT_TARGET, status: 'rejected',
    startedAt: new Date(started).toISOString(), finishedAt: '', durationMs: 0,
    exitCode: null, effectiveUid: null, stdout: '', stderr: '',
    steps: ['Odebrano żądanie operatora.'], observations: [], message: '',
  };
  const clean = (value: string) => {
    for (const secret of protectedValues) if (secret) value = value.split(secret).join('[REDACTED]');
    return value.slice(0, 32000);
  };
  const finish = (message: string) => {
    report.message = message;
    report.finishedAt = new Date().toISOString();
    report.durationMs = Date.now() - started;
    return report;
  };
  if (typeof command !== 'string' || !command.trim() || command.length > 4096 || command.includes('\0')) return finish('Nieprawidłowe polecenie (1–4096 znaków).');
  if (!confirmed) return finish('Wymagane potwierdzenie wykonania.');
  if (!runner) return finish('Brak skonfigurowanego zaufanego wykonawcy VM. Niczego nie uruchomiono.');
  report.steps.push('Przekazano polecenie do dedykowanego wykonawcy.');
  try {
    const result = JSON.parse(await runner(JSON.stringify({ version: 1, id: report.id, target: ROOT_TARGET, command, timeoutMs: LIMIT_MS })));
    if (!result || result.id !== report.id || result.target !== ROOT_TARGET || result.effectiveUid !== 0 ||
        !Number.isInteger(result.exitCode) || result.exitCode < 0 || result.exitCode > 255 ||
        typeof result.stdout !== 'string' || typeof result.stderr !== 'string') {
      report.status = 'unknown';
      return finish('Nieprawidłowe potwierdzenie wykonawcy; wynik niezweryfikowany.');
    }
    report.effectiveUid = result.effectiveUid;
    report.exitCode = result.exitCode;
    report.stdout = clean(result.stdout);
    report.stderr = clean(result.stderr);
    report.status = result.exitCode === 0 ? 'executed' : 'failed';
    report.steps.push('Odebrano raport wykonawcy z UID 0 i kodem wyjścia.');
    report.observations = Array.isArray(result.observations)
      ? result.observations.filter((v: unknown): v is string => typeof v === 'string').slice(0, 20).map((v: string) => clean(v).slice(0, 1000)) : [];
    if (!report.observations.length) report.observations.push('Zmiany systemowe nie zostały niezależnie zmierzone.');
    return finish(result.exitCode === 0 ? 'Wykonawca zgłosił sukces.' : 'Wykonawca zgłosił błąd.');
  } catch {
    report.status = 'unknown';
    return finish('Brak poprawnej odpowiedzi wykonawcy. Nie ponawiaj automatycznie; skutki nieznane.');
  }
}
