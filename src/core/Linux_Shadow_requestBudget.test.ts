import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApiRequestBudget } from './Linux_Shadow_requestBudget.ts';
import { loadPreviewAssets } from './Linux_Shadow_previewAssets.ts';

test('request budget limits sources, aggregate and table capacity, then expires', () => {
  const b = new ApiRequestBudget(2, 3, 2, 1000);
  assert.equal(b.take('a',0),0);
  assert.equal(b.take('a',0),0);
  assert.equal(b.take('a',0),1);
  assert.equal(b.take('b',0),0);
  assert.equal(b.take('b',0),1);
  assert.equal(b.take('c',0),1);
  assert.equal(b.take('c',1000),0);
  const c = new ApiRequestBudget(10,100,1,1000);
  assert.equal(c.take('a',0),0);
  assert.equal(c.take('b',0),1);
  assert.equal(c.take('b',1000),0);
});

test('static publication ignores secrets, source maps and symlinks and does not reread disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'shadow-assets-'));
  try {
    fs.mkdirSync(path.join(dir,'assets'));
    fs.writeFileSync(path.join(dir,'index.html'),'<html></html>');
    const js = path.join(dir,'assets','app.js');
    fs.writeFileSync(js,'const app = true;');
    fs.writeFileSync(path.join(dir,'secret.txt'),'secret');
    fs.writeFileSync(path.join(dir,'assets','app.js.map'),'secret');
    fs.symlinkSync(path.join(dir,'secret.txt'),path.join(dir,'assets','leak.js'));
    const snapshot = loadPreviewAssets(dir);
    assert.deepEqual([...snapshot.keys()],['/','/assets/app.js']);
    fs.writeFileSync(js,'modified');
    assert.equal(snapshot.get('/assets/app.js')?.bytes.toString(),'const app = true;');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
