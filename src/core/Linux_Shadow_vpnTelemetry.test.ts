import assert from 'node:assert/strict';
import test from 'node:test';
import { parseVpnProbe, stripUnverifiedVpnState } from './Linux_Shadow_vpnTelemetry.ts';
import { createInitialDoubleVpnPolicy } from './Linux_Shadow_doubleVpnGuard.ts';
test('only fresh valid remote evidence is displayed and no chain or firewall is inferred', () => {
  const clock = 1800000000;
  const raw = JSON.stringify({ clock, interfaces: [{name:'wg0',up:true,peers:[{handshake:clock-30,endpoint:'192.0.2.1:51820'}]}] });
  const result = parseVpnProbe(raw,['wg0','wg1'],clock*1000);
  assert.equal(result.hop1?.recentHandshake,true);
  assert.equal(result.hop2,null);
  assert.equal(result.chainVerified,false);
  assert.equal(result.firewallVerified,false);
  assert.equal(parseVpnProbe(raw,['wg0','wg1'],clock*1000+120000).status,'unavailable');
  assert.equal(parseVpnProbe(raw,['wg0','wg0'],clock*1000).status,'unavailable');
});
test('legacy saved simulation cannot restore fake tunnel', () => {
  const old = createInitialDoubleVpnPolicy();
  old.hop1.endpoint = 'ch-zrh-01.vpn.internal:51820';
  old.hop1.connected = true;
  old.hop1.latencyMs = 14;
  old.tunnelActive = true;
  const migrated = stripUnverifiedVpnState(old);
  assert.equal(migrated.hop1.endpoint,'');
  assert.equal(migrated.hop1.connected,false);
  assert.equal(migrated.hop1.latencyMs,null);
  assert.equal(migrated.tunnelActive,false);
});
