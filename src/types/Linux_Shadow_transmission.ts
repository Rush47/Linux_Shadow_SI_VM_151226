export type VpnConnectionMode = 'double-vpn' | 'single-vpn' | 'direct';
export type VpnProtocol = 'WireGuard' | 'OpenVPN-DCO';

export interface DoubleVpnHopConfig {
  id: 'hop1' | 'hop2';
  name: string;
  protocol: VpnProtocol;
  endpoint: string;
  cipher: string;
  connected: boolean;
  latencyMs: number | null;
}

export interface DoubleVpnPolicyState {
  enforceDoubleVpnOnly: true;
  requestedMode: VpnConnectionMode;
  hop1: DoubleVpnHopConfig;
  hop2: DoubleVpnHopConfig;
  tunnelActive: boolean;
  killSwitchEngaged: boolean;
  blockReason: string | null;
  blockedAttemptsCount: number;
  lastVerifiedAt: string | null;
}

export interface DoubleVpnPatch {
  requestedMode?: VpnConnectionMode;
  hop1?: Partial<Pick<DoubleVpnHopConfig, 'name' | 'protocol' | 'endpoint' | 'connected'>>;
  hop2?: Partial<Pick<DoubleVpnHopConfig, 'name' | 'protocol' | 'endpoint' | 'connected'>>;
  restoreDoubleVpn?: boolean;
}

export interface VmTransmissionState {
  schemaVersion: number;
  syncRevision: number;
  lastSyncedAt: string;
  doubleVpn: DoubleVpnPolicyState;
  vpnTelemetry?: VpnHostTelemetry;
}

export interface VpnHopMeasurement {
  interfaceName: string;
  up: boolean;
  endpoint: string;
  lastHandshakeAt: string | null;
  recentHandshake: boolean;
}
export interface VpnHostTelemetry {
  target: string;
  status: 'unconfigured' | 'unavailable' | 'measured';
  measuredAt: string | null;
  hop1: VpnHopMeasurement | null;
  hop2: VpnHopMeasurement | null;
  chainVerified: false;
  firewallVerified: false;
}
