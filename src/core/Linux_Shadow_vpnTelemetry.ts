import { buildRootReport, configuredRunner } from './Linux_Shadow_rootExecutor.ts';
import type { DoubleVpnPolicyState, VpnHostTelemetry } from '../types/Linux_Shadow_transmission.ts';

// Fixed read-only command; no operator input, secrets, private keys or network probes.
// wg show latest-handshakes and endpoints contain public keys; discard them inside VM.
const PROBE = "python3 -c " + "'" + [
  'import json, subprocess, time',
  'def read(args):',
  '    return subprocess.check_output(args, text=True, timeout=4)',
  'links = json.loads(read(["ip","-j","link","show"]))',
  'hand = read(["wg","show","all","latest-handshakes"])',
  'ends = read(["wg","show","all","endpoints"])',
  'endpoints = {}',
  'for row in ends.splitlines():',
  '    p = row.split()',
  '    if len(p)==3: endpoints[(p[0],p[1])] = p[2]',
  'peers = {}',
  'for row in hand.splitlines():',
  '    p = row.split()',
  '    if len(p)==3: peers.setdefault(p[0],[]).append({"handshake":int(p[2]),"endpoint":endpoints.get((p[0],p[1]))})',
  'print(json.dumps({"clock":int(time.time()),"interfaces":[{"name":x["ifname"],"up":"UP" in x.get("flags",[]),"peers":peers.get(x["ifname"],[])} for x in links if x["ifname"] in peers]}))',
].join("\n") + "'";

export function unknownTelemetry(status: VpnHostTelemetry['status'] = 'unconfigured'): VpnHostTelemetry {
  return { target: 'Mitek_1/Linux_Shadow_SI_VM', status, measuredAt: null, hop1: null, hop2: null, chainVerified: false, firewallVerified: false };
}

export function parseVpnProbe(raw: string, names: [string, string], now = Date.now()): VpnHostTelemetry {
  const unknown = unknownTelemetry('unavailable');
  try {
    const data = JSON.parse(raw);
    if (!Number.isInteger(data.clock) || Math.abs(data.clock * 1000 - now) > 60000 || !Array.isArray(data.interfaces)) return unknown;
    if (names[0] === names[1] || !names.every(n => /^[a-zA-Z0-9_.-]{1,15}$/.test(n))) return unknown;
    const hop = (name: string) => {
      const row = data.interfaces.find((x: any) => x?.name === name);
      if (!row || typeof row.up !== 'boolean' || !Array.isArray(row.peers) || row.peers.length !== 1) return null;
      const peer = row.peers[0];
      if (!Number.isInteger(peer?.handshake) || peer.handshake < 0 || peer.handshake > data.clock ||
          typeof peer.endpoint !== 'string' || !/^(?:[a-zA-Z0-9.:-]+|\[[a-fA-F0-9:]+\]):\d{1,5}$/.test(peer.endpoint)) return null;
      return { interfaceName: name, up: row.up, endpoint: peer.endpoint, lastHandshakeAt: peer.handshake ? new Date(peer.handshake * 1000).toISOString() : null,
        recentHandshake: row.up && peer.handshake > 0 && data.clock - peer.handshake <= 180 };
    };
    return { ...unknown, status: 'measured', measuredAt: new Date(data.clock * 1000).toISOString(), hop1: hop(names[0]), hop2: hop(names[1]) };
  } catch { return unknown; }
}

let inFlight: Promise<VpnHostTelemetry> | null = null;
export function readMitekVpnTelemetry(): Promise<VpnHostTelemetry> {
  const names: [string,string] = [process.env.SHADOW_MITEK_VPN_HOP1?.trim() || '', process.env.SHADOW_MITEK_VPN_HOP2?.trim() || ''];
  if (!names.every(n => /^[a-zA-Z0-9_.-]{1,15}$/.test(n)) || names[0] === names[1]) return Promise.resolve(unknownTelemetry());
  const runner = configuredRunner();
  if (!runner) return Promise.resolve(unknownTelemetry());
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const report = await buildRootReport(PROBE, true, runner);
    return report.status === 'executed' ? parseVpnProbe(report.stdout, names) : unknownTelemetry('unavailable');
  })().catch(() => unknownTelemetry('unavailable')).finally(() => { inFlight = null; });
  return inFlight;
}

// Never restore runtime claims from a persisted policy or from test fixtures.
export function stripUnverifiedVpnState(policy: DoubleVpnPolicyState): DoubleVpnPolicyState {
  const sanitizeHop = (hop: DoubleVpnPolicyState['hop1'], id: 'hop1'|'hop2') => {
    const legacy = id === 'hop1' ? 'ch-zrh-01.vpn.internal:51820' : 'is-rek-04.vpn.internal:51820';
    return { ...hop, name: id === 'hop1' ? 'Wejście' : 'Wyjście', endpoint: typeof hop.endpoint === 'string' && hop.endpoint !== legacy ? hop.endpoint : '',
      connected: false, latencyMs: null };
  };
  return { ...policy, hop1: sanitizeHop(policy.hop1, 'hop1'), hop2: sanitizeHop(policy.hop2, 'hop2'), tunnelActive: false,
    killSwitchEngaged: false, lastVerifiedAt: null, blockReason: 'Brak potwierdzenia rzeczywistego łańcucha VPN.' };
}
