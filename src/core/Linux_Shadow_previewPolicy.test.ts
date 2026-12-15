import assert from 'node:assert/strict';
import test from 'node:test';
import { previewFrameAncestors } from './Linux_Shadow_previewPolicy.ts';

test('preview embedding is denied by default and allows only explicitly configured exact HTTPS origins', () => {
  assert.equal(previewFrameAncestors(), "'none'");
  assert.equal(previewFrameAncestors('https://aistudio.google.com, https://preview.example.org'), 'https://aistudio.google.com https://preview.example.org');
  for (const invalid of ['*', 'https://*.google.com', 'http://aistudio.google.com', 'https://example.org/path', 'https://a:b@example.org', "https://example.org;script-src *"]) {
    assert.throws(() => previewFrameAncestors(invalid));
  }
});
