import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDoubleVpnPatch,
  createInitialDoubleVpnPolicy,
  evaluateDoubleVpnGate,
} from './Linux_Shadow_doubleVpnGuard.ts';

test('Double VPN policy accepts two different connected hops', () => {
  const policy = createInitialDoubleVpnPolicy();
  assert.deepEqual(evaluateDoubleVpnGate(policy), { allowed: true, reason: null });
});

test('Double VPN patch rejects direct mode and identical endpoints', () => {
  const state = {
    schemaVersion: 1,
    syncRevision: 1,
    lastSyncedAt: '2026-12-15T17:18:43.122Z',
    doubleVpn: createInitialDoubleVpnPolicy(),
  };
  const direct = applyDoubleVpnPatch(state, { requestedMode: 'direct' });
  assert.equal(direct.ok, true);
  if (direct.ok) assert.equal(direct.blocked, true);

  const identical = applyDoubleVpnPatch(state, {
    hop2: { endpoint: state.doubleVpn.hop1.endpoint },
  });
  assert.equal(identical.ok, true);
  if (identical.ok) assert.equal(identical.blocked, true);
});
