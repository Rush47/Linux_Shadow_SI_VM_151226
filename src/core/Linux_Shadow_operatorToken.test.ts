import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateOperatorToken, resolveOperatorToken, OPERATOR_TOKEN_SUFFIX } from './Linux_Shadow_operatorToken.ts';
import { isValidAdminCredential } from './Linux_Shadow_serverSecurity.ts';

test('generated operator tokens are random and end in the configured suffix', () => {
  const values = Array.from({ length: 64 }, generateOperatorToken);
  assert.equal(new Set(values).size, values.length);
  for (const token of values) {
    assert.equal(token.length, 40);
    assert.ok(token.endsWith(OPERATOR_TOKEN_SUFFIX));
    assert.match(token.slice(0, -OPERATOR_TOKEN_SUFFIX.length), /^[a-f0-9]{32}$/);
  }
});

test('missing environment token creates a private persistent credential; explicit configuration wins', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-shadow-token-'));
  try {
    const data = path.join(root, 'data');
    const token = resolveOperatorToken({}, data);
    assert.equal(resolveOperatorToken({}, data), token);
    assert.equal(fs.statSync(path.join(data, 'Linux_Shadow_operator-token')).mode & 0o777, 0o600);
    assert.equal(resolveOperatorToken({ SHADOW_ADMIN_TOKEN: 'legacy-test-only' }, data), 'legacy-test-only');
    assert.equal(resolveOperatorToken({ SVL_TOKEN_OPERATOR: 'configured-test-only', SHADOW_ADMIN_TOKEN: 'legacy-test-only' }, data), 'configured-test-only');
    assert.equal(isValidAdminCredential('Bearer ' + token, undefined, token), true);
    assert.equal(isValidAdminCredential(undefined, undefined, token), false);
    assert.equal(isValidAdminCredential('Bearer ' + OPERATOR_TOKEN_SUFFIX, undefined, token), false);
    assert.equal(isValidAdminCredential('Bearer ' + 'é'.repeat(token.length), undefined, token), false);
    fs.chmodSync(path.join(data, 'Linux_Shadow_operator-token'), 0o644);
    assert.throws(() => resolveOperatorToken({}, data), /private regular file/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
