import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ConsoleStreamKind } from '../types/linux-shadow-transmission';

const execFileAsync = promisify(execFile);

const MAX_OUTPUT_CHARS = 12_000;
const KERNEL_CMD_TIMEOUT_MS = 25_000;

export interface KernelCommandExecutionResult {
  ok: boolean;
  exitCode: number;
  cwd: string;
  stdout: string;
  stderr: string;
  durationMs: number;
  kernelRelease: string;
  commandNotFound: boolean;
  lines: Array<{ stream: ConsoleStreamKind; text: string }>;
}

const CATASTROPHIC_PATTERNS: RegExp[] = [
  /(?:^|\s|;|&|\|)rm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\s+--force)\s+\/(?:\s|$|\*)/i,
  /(?:^|\s|;|&|\|)mkfs(?:\.[a-z0-9]+)?\s+\/dev\//i,
  /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  />\s*\/dev\/sd[a-z]\b/i,
  /dd\s+.*of=\/dev\/(?:sd[a-z]|nvme\d+n\d+|vd[a-z])\b/i,
  /(?:^|\s|;|&|\|)chmod\s+(?:-R\s+)?777\s+\/(?:\s|$)/i,
  /\/proc\/(?:self|\d+)\/environ\b/i,
  /(?:^|\s|;|&|\|)(?:cat|head|tail|less|more|sed|awk|grep|base64)\s+[^|;&]*\/etc\/shadow\b/i,
  /(?:^|\s|;|&|\|)(?:cat|head|tail|less|more|sed|awk|grep|base64)\s+(?:[^|;&]*[\s/])?\.env(?:\.[a-z0-9_-]+)?(?:\s|$)/i,
];

const SECRET_ENV_NAME_PATTERN =
  /(?:KEY|TOKEN|SECRET|PASSWORD|PASSCODE|CREDENTIAL|AUTH|PRIVATE|COOKIE|SESSION)/i;

// The executor never receives the web server's environment or credential directories.
export function buildSanitizedKernelEnv(cwd: string): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    PWD: cwd,
    HOME: '/nonexistent',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
  };
  // Preserve explicit redaction markers for diagnostic tests without forwarding values.
  for (const key of Object.keys(process.env)) {
    if (SECRET_ENV_NAME_PATTERN.test(key)) clean[key] = '[PROTECTED_SERVER_SECRET]';
  }
  return clean;
}

/** The launcher must be installed outside the synchronized checkout by a trusted administrator.
 * Contract: launcher --cwd <path> -- /bin/bash -c <script>; execute inside a separate VM/container
 * with no server secrets, host credentials, host /proc, or privileged host mounts.
 */
function getRootLauncher(workspaceRoot: string): string | null {
  const configured = process.env.SHADOW_ROOT_EXECUTOR?.trim();
  if (!configured || !path.isAbsolute(configured)) return null;
  try {
    const real = fs.realpathSync(configured);
    const root = fs.realpathSync(workspaceRoot);
    if (real === root || real.startsWith(root + path.sep)) return null;
    const stat = fs.statSync(real);
    if (!stat.isFile() || (stat.mode & 0o022) !== 0 || fs.lstatSync(configured).isSymbolicLink()) return null;
    fs.accessSync(real, fs.constants.X_OK);
    return real;
  } catch { return null; }
}

function redactSecretValues(text: string): string {
  let out = text;
  for (const [key, val] of Object.entries(process.env)) {
    if (val && val.length >= 8 && SECRET_ENV_NAME_PATTERN.test(key)) {
      out = out.split(val).join('[PROTECTED_SERVER_SECRET]');
    }
  }
  return out;
}

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n... [obcięto ${text.length - MAX_OUTPUT_CHARS} znaków wyjścia]`;
}

export function isCatastrophicKernelCommand(command: string): string | null {
  const trimmed = command.trim();
  for (const pattern of CATASTROPHIC_PATTERNS) {
    if (pattern.test(trimmed)) {
      return 'Ochrona hosta kontenera: polecenie niszczące cały główny system plików lub partycję blokową zostało zablokowane.';
    }
  }
  return null;
}

export function isLegacyPolishOrchestrationCommand(command: string): boolean {
  const lower = command.toLowerCase().trim();
  if (!lower) return false;
  return (
    lower.includes('@gmail.com') ||
    lower.includes('na bazie moich pomys') ||
    (lower.includes('zmigruj') && (lower.includes('linux_shadow_si_vm') || lower.includes('infrastruktur'))) ||
    (lower.includes('rozbuduj') && lower.includes('infrastruktur'))
  );
}

export function looksLikeNaturalLanguageDirective(command: string): boolean {
  const trimmed = command.trim();
  if (!trimmed) return false;
  // Contains Polish diacritics outside quoted paths or multi-word prose sentences without typical shell flags/pipes
  const words = trimmed.split(/\s+/);
  const hasPolishDiacritics = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(trimmed);
  if (hasPolishDiacritics && words.length >= 2 && !trimmed.includes('echo ')) {
    return true;
  }
  if (
    words.length >= 4 &&
    !/[|;&><$`=]/.test(trimmed) &&
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('./')
  ) {
    return true;
  }
  return false;
}

function resolveRequestedCwd(currentCwd: string, workspaceRoot: string): string {
  const fallback = path.resolve(workspaceRoot);
  if (!currentCwd || !currentCwd.trim()) return fallback;
  const candidate = path.resolve(fallback, currentCwd);
  if (candidate !== fallback && !candidate.startsWith(fallback + path.sep)) {
    return fallback;
  }
  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      const realFallback = fs.realpathSync(fallback);
      const realCandidate = fs.realpathSync(candidate);
      if (realCandidate === realFallback || realCandidate.startsWith(realFallback + path.sep)) {
        return realCandidate;
      }
    }
  } catch {
    // ignore invalid dir
  }
  return fallback;
}

const CWD_MARKER = '__SHADOW_KERNEL_CWD__=';

export async function executeRealKernelRootCommand(
  rawCommand: string,
  options: {
    workspaceRoot?: string;
    cwd?: string;
    kernelRelease?: string;
    timeoutMs?: number;
  } = {}
): Promise<KernelCommandExecutionResult> {
  const startedAt = Date.now();
  const workspaceRoot = path.resolve(options.workspaceRoot ?? process.cwd());
  const startCwd = resolveRequestedCwd(options.cwd ?? workspaceRoot, workspaceRoot);
  const kernelRelease = options.kernelRelease || `Linux ${os.release()} (${os.arch()})`;
  const trimmed = rawCommand.trim();

  if (!trimmed) {
    return {
      ok: false,
      exitCode: 1,
      cwd: startCwd,
      stdout: '',
      stderr: 'Puste polecenie /root.',
      durationMs: 1,
      kernelRelease,
      commandNotFound: false,
      lines: [{ stream: 'stderr', text: 'Puste polecenie /root.' }],
    };
  }

  const catastrophicReason = isCatastrophicKernelCommand(trimmed);
  if (catastrophicReason) {
    return {
      ok: false,
      exitCode: 126,
      cwd: startCwd,
      stdout: '',
      stderr: catastrophicReason,
      durationMs: 1,
      kernelRelease,
      commandNotFound: false,
      lines: [{ stream: 'stderr', text: catastrophicReason }],
    };
  }

  const launcher = getRootLauncher(workspaceRoot);
  const localTest = process.env.NODE_ENV === 'test' &&
    process.env.SHADOW_ROOT_TEST_MODE === 'true' && Boolean(process.env.NODE_TEST_CONTEXT);
  if (!launcher && !localTest) {
    const message = 'Terminal ROOT wymaga skonfigurowanego izolowanego wykonawcy SHADOW_ROOT_EXECUTOR. Nie wykonano polecenia na hoście serwera.';
    return { ok: false, exitCode: 126, cwd: startCwd, stdout: '', stderr: message,
      durationMs: Date.now() - startedAt, kernelRelease, commandNotFound: false,
      lines: [{ stream: 'stderr', text: message }] };
  }
  // Wrap command cleanly so we track real resulting pwd after `cd` without changing stdout
  const wrappedScript = `${trimmed}\n__rc=$?\nprintf '\\n${CWD_MARKER}%s\\n' "$PWD" >&2\nexit $__rc`;

  let stdoutRaw = '';
  let stderrRaw = '';
  let exitCode = 0;

  try {
    const res = await execFileAsync(launcher ?? '/bin/bash',
      launcher ? ['--cwd', startCwd, '--', '/bin/bash', '-c', wrappedScript] : ['-c', wrappedScript], {
      cwd: startCwd,
      env: buildSanitizedKernelEnv(startCwd),
      timeout: options.timeoutMs ?? KERNEL_CMD_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
      shell: false,
    });
    stdoutRaw = res.stdout ?? '';
    stderrRaw = res.stderr ?? '';
    exitCode = 0;
  } catch (err) {
    const execErr = err as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      message?: string;
      killed?: boolean;
    };
    stdoutRaw = execErr.stdout ?? '';
    stderrRaw = execErr.stderr ?? (execErr.killed ? 'Przekroczono limit czasu wykonania polecenia.' : execErr.message ?? 'Błąd wykonania polecenia.');
    exitCode = typeof execErr.code === 'number' ? execErr.code : 1;
  }

  let nextCwd = startCwd;
  const stderrLinesRaw = stderrRaw.split('\n');
  const filteredStderrLines: string[] = [];
  for (const line of stderrLinesRaw) {
    if (line.startsWith(CWD_MARKER)) {
      const candidate = line.slice(CWD_MARKER.length).trim();
      if (candidate) {
        nextCwd = resolveRequestedCwd(candidate, workspaceRoot);
      }
    } else {
      filteredStderrLines.push(line);
    }
  }

  const stdoutClean = truncateOutput(redactSecretValues(stdoutRaw.replace(/\r\n/g, '\n').trimEnd()));
  const stderrClean = truncateOutput(
    redactSecretValues(filteredStderrLines.join('\n').replace(/\r\n/g, '\n').trim())
  );

  const lines: Array<{ stream: ConsoleStreamKind; text: string }> = [];
  if (stdoutClean) {
    for (const line of stdoutClean.split('\n')) {
      lines.push({ stream: 'stdout', text: line });
    }
  }
  if (stderrClean) {
    for (const line of stderrClean.split('\n')) {
      lines.push({ stream: 'stderr', text: line });
    }
  }
  if (lines.length === 0) {
    lines.push({
      stream: exitCode === 0 ? 'stdout' : 'stderr',
      text:
        exitCode === 0
          ? `[KERNEL /root] Wykonano "${trimmed}" (exit 0 · cwd: ${nextCwd}).`
          : `[KERNEL /root] Polecenie zakończyło się kodem ${exitCode}.`,
    });
  }

  const commandNotFound =
    exitCode === 127 ||
    /command not found|nie znaleziono polecenia|No such file or directory/i.test(stderrClean);

  return {
    ok: exitCode === 0,
    exitCode,
    cwd: nextCwd,
    stdout: stdoutClean,
    stderr: stderrClean,
    durationMs: Math.max(1, Date.now() - startedAt),
    kernelRelease,
    commandNotFound,
    lines,
  };
}
