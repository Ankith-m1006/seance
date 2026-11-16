// Spec mcp-server, task 4: stdio transport. One JSON-RPC message per line in, one per line out.
// Run: npm run mcp   (registered for Kiro in .kiro/settings/mcp.json)
import { createInterface } from 'node:readline';
import { handle } from '../src/mcp/server';

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let reply;
  try {
    reply = handle(JSON.parse(line));
  } catch {
    reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } };
  }
  if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
});
