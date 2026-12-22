import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startStampBoxServer } from '../src/server/index.js';

const CLI_ENTRY = join(process.cwd(), 'dist', 'cli.js');

describe('MCP stdio server (stampbox mcp)', () => {
  it('exposes request_approval over clean stdio and handles approve, deny, timeout, and unreachable server', async () => {
    const agentToken = 'mcp-agent-token-0123456789abcdef01234';
    const sessionToken = 'mcp-human-session-fedcba9876543210fed';
    const server = await startStampBoxServer({
      host: '127.0.0.1',
      port: 0,
      agentToken,
      sessionToken,
    });

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI_ENTRY, 'mcp', '--url', server.url, '--agent-token', agentToken],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'stampbox-test-client', version: '1.0.0' });

    try {
      await client.connect(transport);

      const tools = await client.listTools();
      expect(tools.tools.map((t) => t.name)).toEqual(['request_approval']);

      // 1. APPROVED flow (with edited payload).
      const approveCall = client.callTool({
        name: 'request_approval',
        arguments: {
          agent: 'cursor-agent',
          action: 'email.send',
          target: 'investors@acme.dev',
          risk_level: 'MEDIUM',
          payload: { subject: 'Draft' },
          timeout_sec: 10,
        },
      });

      const pendingApprove = await waitForPending(server, 'email.send');
      const decidedApprove = server.engine.decideRequest(pendingApprove.id, {
        decision: 'APPROVED',
        reason: 'Sent after copy edit',
        edited_payload: { subject: 'Final Q4 Update' },
      });

      const approveResult = await approveCall;
      const approveJson = JSON.parse(
        ((approveResult.content as Array<{ text: string }>)[0]!).text
      ) as Record<string, unknown>;
      expect(approveJson).toEqual({
        decision: 'APPROVED',
        reason: 'Sent after copy edit',
        edited_payload: { subject: 'Final Q4 Update' },
        approval_hash: decidedApprove.request.edited_payload_hash,
      });

      // 2. DENIED flow.
      const denyCall = client.callTool({
        name: 'request_approval',
        arguments: {
          agent: 'claude-code',
          action: 'git.push',
          target: 'origin/main',
          risk_level: 'CRITICAL',
          payload: { force: true },
          timeout_sec: 10,
        },
      });

      const pendingDeny = await waitForPending(server, 'git.push');
      server.engine.decideRequest(pendingDeny.id, {
        decision: 'DENIED',
        reason: 'Never force-push main',
      });

      const denyResult = await denyCall;
      const denyJson = JSON.parse(
        ((denyResult.content as Array<{ text: string }>)[0]!).text
      ) as Record<string, unknown>;
      expect(denyJson).toMatchObject({
        decision: 'DENIED',
        reason: 'Never force-push main',
        edited_payload: null,
        approval_hash: pendingDeny.payload_hash,
      });

      // 3. Fail-closed timeout flow (EXPIRED -> DENIED).
      const timeoutResult = await client.callTool({
        name: 'request_approval',
        arguments: {
          agent: 'deploy-bot',
          action: 'prod.migrate',
          target: 'prod-db',
          risk_level: 'CRITICAL',
          payload: { sql: 'DROP TABLE temp;' },
          timeout_sec: 1,
        },
      });
      const timeoutJson = JSON.parse(
        ((timeoutResult.content as Array<{ text: string }>)[0]!).text
      ) as Record<string, unknown>;
      expect(timeoutJson.decision).toBe('DENIED');
      expect(String(timeoutJson.reason)).toMatch(/timeout/i);
    } finally {
      await client.close();
      server.close();
    }

    // 4. Unreachable StampBox server fails closed to DENIED.
    const offlineTransport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI_ENTRY, 'mcp', '--url', 'http://127.0.0.1:1'],
      stderr: 'pipe',
    });
    const offlineClient = new Client({ name: 'stampbox-offline-test', version: '1.0.0' });
    try {
      await offlineClient.connect(offlineTransport);
      const offlineResult = await offlineClient.callTool({
        name: 'request_approval',
        arguments: {
          agent: 'offline-agent',
          action: 'stripe.refund',
          target: 'ch_999',
          risk_level: 'CRITICAL',
          payload: { amount_cents: 1000 },
        },
      });
      const offlineJson = JSON.parse(
        ((offlineResult.content as Array<{ text: string }>)[0]!).text
      ) as Record<string, unknown>;
      expect(offlineJson.decision).toBe('DENIED');
      expect(String(offlineJson.reason)).toMatch(/unreachable/i);
    } finally {
      await offlineClient.close();
    }
  }, 15_000);
});

async function waitForPending(
  server: Awaited<ReturnType<typeof startStampBoxServer>>,
  action: string
) {
  for (let i = 0; i < 100; i += 1) {
    const match = server.engine
      .listRequests('PENDING')
      .find((r) => r.action === action && r.source === 'MCP');
    if (match) {
      return match;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Timed out waiting for pending MCP request with action=${action}`);
}
