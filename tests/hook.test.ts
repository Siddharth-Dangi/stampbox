import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  classifyClaudeToolCall,
  evaluateClaudeHookPayload,
  generateClaudeHookConfig,
  writeClaudeHookConfig,
} from '../src/integrations/claude-hook.js';
import { startStampBoxServer } from '../src/server/index.js';

const CLI_ENTRY = join(process.cwd(), 'dist', 'cli.js');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Claude Code hook generator & fail-closed hook-bridge', () => {
  it('prints safe copy-paste hook config and creates timestamped .bak on explicit write', () => {
    const cfg = generateClaudeHookConfig({ port: 4343, hookEvent: 'PreToolUse' });
    expect(cfg.hooks.PreToolUse).toBeDefined();
    expect(cfg.hooks.PreToolUse![0]!.hooks[0]!.command).toContain('127.0.0.1:4343');

    const cliPrint = spawnSync(
      process.execPath,
      [CLI_ENTRY, 'hook', '--print', '--event', 'PermissionRequest'],
      { encoding: 'utf8' }
    );
    expect(cliPrint.status).toBe(0);
    const printedJson = JSON.parse(cliPrint.stdout) as { hooks: Record<string, unknown> };
    expect(printedJson.hooks.PermissionRequest).toBeDefined();

    // Explicit write preserves unrelated keys and creates a timestamped .bak backup.
    const dir = mkdtempSync(join(tmpdir(), 'stampbox-hook-'));
    tempDirs.push(dir);
    const settingsPath = join(dir, 'settings.json');
    const originalContent = JSON.stringify({ theme: 'solarized', hooks: { Stop: [] } }, null, 2);
    writeFileSync(settingsPath, originalContent, 'utf8');

    const written = writeClaudeHookConfig({
      settingsPath,
      config: cfg,
      now: () => new Date('2026-12-22T15:00:00.000Z'),
    });

    expect(written.backupPath).toContain('.2026-12-22T15-00-00-000Z.bak');
    expect(readFileSync(written.backupPath!, 'utf8')).toBe(originalContent);

    const updated = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
      theme: string;
      hooks: { Stop: unknown[]; PreToolUse: unknown[] };
    };
    expect(updated.theme).toBe('solarized');
    expect(updated.hooks.Stop).toEqual([]);
    expect(updated.hooks.PreToolUse).toHaveLength(1);
  });

  it('never gates routine reads/edits and gates high-consequence actions', () => {
    expect(classifyClaudeToolCall({ tool_name: 'Read', tool_input: { file_path: 'a.ts' } }).gate).toBe(false);
    expect(classifyClaudeToolCall({ tool_name: 'Edit', tool_input: { file_path: 'a.ts' } }).gate).toBe(false);
    expect(classifyClaudeToolCall({ tool_name: 'Bash', tool_input: { command: 'ls -la' } }).gate).toBe(false);

    expect(
      classifyClaudeToolCall({
        tool_name: 'Bash',
        tool_input: { command: 'git push --force origin main' },
      })
    ).toMatchObject({ gate: true, risk_level: 'CRITICAL' });

    expect(
      classifyClaudeToolCall({
        tool_name: 'Bash',
        tool_input: { command: 'rm -rf /var/www/app' },
      })
    ).toMatchObject({ gate: true, risk_level: 'CRITICAL' });

    expect(
      classifyClaudeToolCall({
        tool_name: 'mcp__mail__send_email',
        tool_input: { to: 'investors@acme.dev' },
      })
    ).toMatchObject({ gate: true, risk_level: 'MEDIUM' });
  });

  it('allows routine calls, blocks risky calls on StampBox, and fails closed on unreachable/timeout/bad JSON', async () => {
    const server = await startStampBoxServer({ host: '127.0.0.1', port: 0 });
    try {
      // Routine call passes straight through with zero queue items created.
      const routine = await evaluateClaudeHookPayload(
        JSON.stringify({
          hook_event_name: 'PreToolUse',
          tool_name: 'Read',
          tool_input: { file_path: 'README.md' },
        }),
        { baseUrl: server.url }
      );
      expect(routine.hookSpecificOutput).toMatchObject({
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
      });
      expect(server.engine.listRequests()).toHaveLength(0);

      // Risky PreToolUse -> APPROVED.
      const approvePromise = evaluateClaudeHookPayload(
        JSON.stringify({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'git push --force origin main' },
        }),
        { baseUrl: server.url }
      );
      const req1 = await waitForHookPending(server);
      server.engine.decideRequest(req1.id, { decision: 'APPROVED', reason: 'Rebased OK' });
      const approved = await approvePromise;
      expect(approved.hookSpecificOutput).toMatchObject({
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
      });

      // Risky PermissionRequest -> DENIED.
      const denyPromise = evaluateClaudeHookPayload(
        JSON.stringify({
          hook_event_name: 'PermissionRequest',
          tool_name: 'Bash',
          tool_input: { command: 'DROP TABLE users;' },
        }),
        { baseUrl: server.url }
      );
      const req2 = await waitForHookPending(server);
      server.engine.decideRequest(req2.id, { decision: 'DENIED', reason: 'Blocked!' });
      const denied = await denyPromise;
      expect(denied.hookSpecificOutput).toMatchObject({
        hookEventName: 'PermissionRequest',
        decision: { behavior: 'deny', message: 'Blocked!' },
      });

      // Fail-closed on malformed JSON.
      const badJson = await evaluateClaudeHookPayload('{bad', { baseUrl: server.url });
      expect(badJson.hookSpecificOutput).toMatchObject({
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
      });
    } finally {
      server.close();
    }

    // Fail-closed CLI subprocess check when StampBox is unreachable.
    const offlineBridge = spawnSync(
      process.execPath,
      [CLI_ENTRY, 'hook-bridge', '--url', 'http://127.0.0.1:1', '--event', 'PreToolUse'],
      {
        input: JSON.stringify({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'git push --force origin main' },
        }),
        encoding: 'utf8',
      }
    );
    expect(offlineBridge.status).toBe(0);
    const out = JSON.parse(offlineBridge.stdout) as {
      hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
    };
    expect(out.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(out.hookSpecificOutput.permissionDecisionReason).toMatch(/unreachable/i);
  });
});

async function waitForHookPending(
  server: Awaited<ReturnType<typeof startStampBoxServer>>
) {
  for (let i = 0; i < 100; i += 1) {
    const match = server.engine.listRequests('PENDING').find((r) => r.source === 'HOOK');
    if (match) {
      return match;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timed out waiting for pending HOOK request');
}
