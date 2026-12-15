import crypto from 'node:crypto';
import { isIP } from 'node:net';

export function isValidAdminCredential(
  authorizationHeader: string | undefined,
  adminHeader: string | undefined,
  expectedToken: string | undefined
): boolean {
  const expected = expectedToken?.trim();
  if (!expected) return false;
  const candidates = [
    authorizationHeader?.startsWith('Bearer ') ? authorizationHeader.slice('Bearer '.length) : '',
    adminHeader ?? '',
  ];
  const expectedBytes = Buffer.from(expected);
  return candidates.some((candidate) => {
    const bytes = Buffer.from(candidate);
    return bytes.length === expectedBytes.length && crypto.timingSafeEqual(bytes, expectedBytes);
  });
}

export function isInternalNetworkAddress(
  remoteAddress: string | undefined,
  cidrs: readonly string[] = []
): boolean {
  const raw = (remoteAddress ?? '').trim();
  const address = raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
  if (address === '127.0.0.1' || address === '::1') return true;

  if (isIP(address) !== 4) return false;
  // No implicit trust in RFC1918 networks or the platform proxy.
  for (const cidr of cidrs) {
    const [network, prefixText, ...extra] = cidr.split('/');
    if (extra.length > 0) continue;
    if (prefixText !== undefined && !/^\d{1,2}$/.test(prefixText)) continue;
    const prefix = prefixText === undefined ? 32 : Number(prefixText);
    if (ipv4InCidr(address, network, prefix)) return true;
  }
  return false;
}

function ipv4ToInt(address: string): number | null {
  if (isIP(address) !== 4) return null;
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return null;
  }
  return (((octets[0] * 256 + octets[1]) * 256 + octets[2]) * 256 + octets[3]) >>> 0;
}

function ipv4InCidr(address: string, network: string, prefix: number): boolean {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) return false;
  const addressInt = ipv4ToInt(address);
  const networkInt = ipv4ToInt(network);
  if (addressInt === null || networkInt === null) return false;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (addressInt & mask) === (networkInt & mask);
}

/** Bounded, per-source failure budget; expired entries are removed on demand, no timers. */
export class CredentialFailureLimiter {
  private readonly failures = new Map<string, { count: number; until: number }>();
  private static readonly MAX_SOURCES = 1024;
  private static readonly LIMIT = 8;
  private static readonly WINDOW_MS = 60_000;

  retryAfter(source: string, now = Date.now()): number {
    const row = this.failures.get(source);
    if (row && row.until <= now) this.failures.delete(source);
    else if (row && row.count >= CredentialFailureLimiter.LIMIT) return Math.max(1, Math.ceil((row.until - now) / 1000));
    // Refuse new sources at capacity until an expired entry becomes available.
    if (!this.failures.has(source) && this.failures.size >= CredentialFailureLimiter.MAX_SOURCES) {
      this.prune(now);
      if (this.failures.size >= CredentialFailureLimiter.MAX_SOURCES) return 60;
    }
    return 0;
  }

  record(source: string, now = Date.now()): void {
    if (this.retryAfter(source, now)) return;
    const row = this.failures.get(source);
    if (row) row.count += 1;
    else this.failures.set(source, { count: 1, until: now + CredentialFailureLimiter.WINDOW_MS });
  }

  clear(source: string): void { this.failures.delete(source); }

  private prune(now: number): void {
    for (const [source, row] of this.failures) if (row.until <= now) this.failures.delete(source);
  }
}

/** Distinct credential required whenever an external privileged runner is configured. */
export function resolveRootCredential(operator: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const dedicated = env.SHADOW_ROOT_OPERATOR_TOKEN?.trim();
  if (dedicated) return dedicated !== operator && dedicated.length >= 32 ? dedicated : null;
  // Keep the unconfigured console's rejection report accessible, never a live execution fallback.
  return env.SHADOW_ROOT_EXECUTOR?.trim() ? null : operator;
}

export function securityAudit(event: string, fields: Record<string, string | number | boolean | null> = {}): void {
  // Callers supply only fixed event labels and metadata, not request bodies, tokens or command output.
  console.log(JSON.stringify({ at: new Date().toISOString(), category: 'security', event, ...fields }));
}
