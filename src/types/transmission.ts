export type VpnConnectionMode = 'double-vpn' | 'single-vpn' | 'direct';
export type VpnProtocol = 'WireGuard' | 'OpenVPN-DCO';

export interface DoubleVpnHopConfig {
  id: 'hop1' | 'hop2';
  name: string;
  protocol: VpnProtocol;
  endpoint: string;
  cipher: string;
  connected: boolean;
  latencyMs: number;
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
  lastVerifiedAt: string;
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
}
