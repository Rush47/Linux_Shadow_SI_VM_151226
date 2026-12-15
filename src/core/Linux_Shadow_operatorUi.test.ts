import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import RootConsole from '../Linux_Shadow_RootConsole';
import App, { PolicyPanel, makeDraft } from '../Linux_Shadow_App';
import { createInitialDoubleVpnPolicy } from './Linux_Shadow_doubleVpnGuard';

test('compact operator UI keeps login, both hops and explicit unverified VPN warning', () => {
  const login = renderToStaticMarkup(createElement(App));
  assert.match(login, /SVL Token Operator/);
  assert.match(login, /type="password"/);
  assert.match(login, /Zaloguj/);
  const vpn = createInitialDoubleVpnPolicy();
  const panel = renderToStaticMarkup(createElement(PolicyPanel, {
    vpn, draft: makeDraft(vpn), busy: false, onEdit: () => {},
    onSave: () => {}, onReset: () => {}, onRestore: () => {},
  }));
  assert.match(panel, /HOP 01/);
  assert.match(panel, /HOP 02/);
  assert.match(panel, /VPN hosta: niezweryfikowany/);
  assert.match(panel, /Przywróć politykę/);
  assert.match(panel, /Zapisz/);
});

test('mobile ROOT form retains confirmation, credential and accessible native controls', () => {
  const html = renderToStaticMarkup(createElement(RootConsole));
  assert.match(html, /Konsola ROOT/);
  assert.match(html, /<textarea/);
  assert.match(html, /type="password"/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /disabled=""/);
  assert.match(html, /Potwierdzam wykonanie na VM/);
});
