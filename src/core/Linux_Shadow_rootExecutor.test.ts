import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRootReport } from './Linux_Shadow_rootExecutor.ts';
import { ROOT_TARGET } from '../types/Linux_Shadow_rootReport.ts';

test('root console fails closed without trusted runner or confirmation', async () => {
  assert.equal((await buildRootReport('id', true, null)).status, 'rejected');
  assert.equal((await buildRootReport('id', false, async () => { throw Error('must not run'); })).status, 'rejected');
});
test('report records only runner evidence and protects operator token', async () => {
  const report = await buildRootReport('id', true, async input => {
    const req = JSON.parse(input);
    assert.equal(req.target, ROOT_TARGET);
    return JSON.stringify({ id: req.id, target: req.target, effectiveUid: 0, exitCode: 0, stdout: 'uid=0 test-secret', stderr: '' });
  }, ['test-secret']);
  assert.equal(report.status, 'executed');
  assert.equal(report.effectiveUid, 0);
  assert.match(report.stdout, /REDACTED/);
  assert.match(report.observations[0], /nie zostały niezależnie/);
  assert.equal((await buildRootReport('id', true, async () => '{}')).status, 'unknown');
  assert.equal((await buildRootReport('id', true, async () => { throw Error('timeout'); })).status, 'unknown');
});
