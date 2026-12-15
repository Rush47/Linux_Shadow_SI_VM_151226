import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { isInternalNetworkAddress, resolveRootCredential } from './Linux_Shadow_serverSecurity.ts';
import { launcherHashMatches } from './Linux_Shadow_rootExecutor.ts';
import { readPrivateState, writePrivateState } from './Linux_Shadow_privateState.ts';
import { applyDoubleVpnPatch, createInitialDoubleVpnPolicy } from './Linux_Shadow_doubleVpnGuard.ts';

test('network allowlist defaults to loopback and rejects unrestricted or malformed CIDR', () => {
  assert.equal(isInternalNetworkAddress('127.0.0.1'),true);
  assert.equal(isInternalNetworkAddress('::1'),true);
  assert.equal(isInternalNetworkAddress('10.2.3.4'),false);
  assert.equal(isInternalNetworkAddress('10.2.3.4',['10.2.3.0/24']),true);
  assert.equal(isInternalNetworkAddress('203.0.113.1',['0.0.0.0/0']),false);
  assert.equal(isInternalNetworkAddress('10.2.3.4',['10.2.3.0/']),false);
  assert.equal(isInternalNetworkAddress('10.2.3.4',['10.2.3./24']),false);
});
test('live ROOT requires a separate strong credential', () => {
  const op = 'x'.repeat(40);
  assert.equal(resolveRootCredential(op,{}),op);
  assert.equal(resolveRootCredential(op,{SHADOW_ROOT_EXECUTOR:'/trusted'}),null);
  assert.equal(resolveRootCredential(op,{SHADOW_ROOT_OPERATOR_TOKEN:op}),null);
  assert.equal(resolveRootCredential(op,{SHADOW_ROOT_OPERATOR_TOKEN:'short'}),null);
  assert.equal(resolveRootCredential(op,{SHADOW_ROOT_OPERATOR_TOKEN:'y'.repeat(40)}),'y'.repeat(40));
});
test('private atomic state and launcher integrity reject links and preserve unrelated files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'shadow-hardening-'));
  try {
    const data = path.join(root,'data'), file=path.join(data,'state.json');
    assert.equal(readPrivateState(file),null);
    writePrivateState(file,{a:1});
    assert.equal(fs.statSync(data).mode & 0o777,0o700);
    assert.equal(fs.statSync(file).mode & 0o777,0o600);
    writePrivateState(file,{a:2});
    assert.deepEqual(JSON.parse(readPrivateState(file)!),{a:2});
    const external=path.join(root,'external');
    fs.writeFileSync(external,'unchanged');
    const digest=crypto.createHash('sha256').update('unchanged').digest('hex');
    assert.equal(launcherHashMatches(external,digest),true);
    assert.equal(launcherHashMatches(external,'0'.repeat(64)),false);
    fs.unlinkSync(file); fs.symlinkSync(external,file);
    assert.equal(launcherHashMatches(file,digest),false);
    assert.throws(()=>writePrivateState(file,{a:3}));
    assert.equal(fs.readFileSync(external,'utf8'),'unchanged');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('VPN patch rejects invalid shape and restore mixed with changes',()=>{
  const state={schemaVersion:1,syncRevision:1,lastSyncedAt:'',doubleVpn:createInitialDoubleVpnPolicy()};
  for(const patch of [[],{restoreDoubleVpn:'yes'},{restoreDoubleVpn:true,hop1:{}},{hop1:[]},{hop2:null},{unexpected:true}]){
    assert.equal(applyDoubleVpnPatch(state,patch as any).ok,false);
  }
});
