import assert from 'node:assert/strict';
import test from 'node:test';
import { CredentialFailureLimiter } from './Linux_Shadow_serverSecurity.ts';

test('failure budget isolates sources, expires and resets after successful authentication', () => {
  const limiter = new CredentialFailureLimiter();
  const now = 100000;
  for (let i=0;i<8;i++) { assert.equal(limiter.retryAfter('a',now),0); limiter.record('a',now); }
  assert.equal(limiter.retryAfter('a',now),60);
  assert.equal(limiter.retryAfter('b',now),0);
  assert.equal(limiter.retryAfter('a',now+59999),1);
  assert.equal(limiter.retryAfter('a',now+60000),0);
  limiter.record('a',now+60000);
  limiter.clear('a');
  assert.equal(limiter.retryAfter('a',now+60000),0);
});

test('failure storage is bounded and recovers after expiry', () => {
  const limiter = new CredentialFailureLimiter();
  for(let i=0;i<1024;i++) limiter.record(String(i),0);
  assert.equal(limiter.retryAfter('new',0),60);
  assert.equal(limiter.retryAfter('new',60000),0);
});
