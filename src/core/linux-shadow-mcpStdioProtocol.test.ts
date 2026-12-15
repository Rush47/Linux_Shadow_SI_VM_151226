import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('local MCP stdio performs a real handshake and read-only diagnostic calls', () => {
  const script = fileURLToPath(new URL('../../scripts/mcp-stdio.mjs', import.meta.url));
  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { jsonrpc: '2.0', id: 2, method: 'initialize', params: {
      protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'ci', version: '1' },
    } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'host_status', arguments: {} } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'project_status', arguments: {} } },
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'host_status', arguments: { unexpected: true } } },
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'unknown_tool', arguments: {} } },
  ];
  const child = spawnSync(process.execPath, [script], {
    input: requests.map(request => JSON.stringify(request)).join('\n') + '\n',
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 1024 * 1024,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  const replies = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(replies.length, 7);
  const byId = new Map(replies.map(reply => [reply.id, reply]));
  assert.equal(byId.get(1)?.error?.code, -32002);
  assert.equal(byId.get(2)?.result?.protocolVersion, '2025-11-25');
  const tools = byId.get(3)?.result?.tools;
  assert.ok(Array.isArray(tools));
  assert.deepEqual(tools.map(tool => tool.name).sort(), ['git_status', 'host_status', 'project_status']);
  assert.ok(tools.every(tool => tool.annotations?.readOnlyHint === true));
  assert.equal(byId.get(4)?.result?.isError, false);
  const host = JSON.parse(byId.get(4).result.content[0].text);
  assert.equal(host.source, 'local_os');
  assert.ok(host.totalMemoryBytes > 0);
  assert.equal(byId.get(5)?.result?.isError, false);
  const snapshot = JSON.parse(byId.get(5).result.content[0].text);
  assert.equal(snapshot.source, 'local_snapshot');
  assert.equal(snapshot.remoteVerified, false);
  assert.equal(byId.get(6)?.error?.code, -32602);
  assert.equal(byId.get(7)?.error?.code, -32602);
});
