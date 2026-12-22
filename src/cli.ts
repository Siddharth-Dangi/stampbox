#!/usr/bin/env node
import {
  generateClaudeHookConfig,
  writeClaudeHookConfig,
  evaluateClaudeHookPayload,
  type ClaudeHookEvent,
} from './integrations/claude-hook.js';
import { DEFAULT_STAMPBOX_URL, runStampBoxMcpStdio } from './mcp/server.js';
import { startStampBoxServer } from './server/index.js';

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

async function readStdinAll(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parsePort(raw: string | undefined, fallback = 4242): number {
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    throw new Error(`Invalid port: ${raw}`);
  }
  return value;
}

function parseTimeoutSec(raw: string | undefined, fallback = 180): number {
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value > 3600) {
    throw new Error(`Invalid timeout: ${raw}`);
  }
  return value;
}

function parseHookEvent(raw: string | undefined): ClaudeHookEvent {
  if (!raw || raw === 'PreToolUse') {
    return 'PreToolUse';
  }
  if (raw === 'PermissionRequest') {
    return 'PermissionRequest';
  }
  throw new Error(`Unsupported hook event: ${raw} (expected PreToolUse or PermissionRequest)`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const subcommand = args[0] && !args[0].startsWith('-') ? args[0] : 'start';

  if (subcommand === 'mcp') {
    // STRICT STDOUT HYGIENE: never write anything to stdout except MCP JSON-RPC frames.
    await runStampBoxMcpStdio({
      baseUrl: getFlagValue(args, '--url') ?? process.env.STAMPBOX_URL ?? DEFAULT_STAMPBOX_URL,
      agentToken: getFlagValue(args, '--agent-token') ?? process.env.STAMPBOX_AGENT_TOKEN,
      defaultTimeoutSec: parseTimeoutSec(getFlagValue(args, '--timeout'), 180),
    });
    return;
  }

  if (subcommand === 'hook') {
    const hookEvent = parseHookEvent(getFlagValue(args, '--event'));
    const host = getFlagValue(args, '--host') ?? '127.0.0.1';
    const port = parsePort(getFlagValue(args, '--port'), 4242);
    const config = generateClaudeHookConfig({ host, port, hookEvent });

    if (hasFlag(args, '--write')) {
      const settingsPath = getFlagValue(args, '--settings');
      const result = writeClaudeHookConfig({ settingsPath, config });
      process.stderr.write(
        `Updated ${result.settingsPath}${result.backupPath ? ` (backup: ${result.backupPath})` : ''}\n`
      );
      process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
      return;
    }

    // Default safe behavior (--print): never mutate any user config file.
    process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
    return;
  }

  if (subcommand === 'hook-bridge') {
    const rawStdin = await readStdinAll();
    const output = await evaluateClaudeHookPayload(rawStdin, {
      baseUrl: getFlagValue(args, '--url') ?? process.env.STAMPBOX_URL ?? DEFAULT_STAMPBOX_URL,
      agentToken: getFlagValue(args, '--agent-token') ?? process.env.STAMPBOX_AGENT_TOKEN,
      hookEvent: parseHookEvent(getFlagValue(args, '--event')),
      timeoutSec: parseTimeoutSec(getFlagValue(args, '--timeout'), 180),
    });
    process.stdout.write(`${JSON.stringify(output)}\n`);
    return;
  }

  if (subcommand === 'start') {
    const host = getFlagValue(args, '--host') ?? '127.0.0.1';
    const port = parsePort(getFlagValue(args, '--port'), 4242);
    const lan = hasFlag(args, '--lan');
    const demo = hasFlag(args, '--demo');
    const defaultTimeoutSec = parseTimeoutSec(getFlagValue(args, '--timeout'), 180);
    const dbPath = getFlagValue(args, '--db') ?? ':memory:';
    const sessionToken = getFlagValue(args, '--session-token') ?? process.env.STAMPBOX_SESSION_TOKEN;
    const agentToken = getFlagValue(args, '--agent-token') ?? process.env.STAMPBOX_AGENT_TOKEN;

    const running = await startStampBoxServer({
      host,
      port,
      lan,
      demo,
      defaultTimeoutSec,
      dbPath,
      sessionToken,
      agentToken,
    });

    process.stderr.write(`StampBox server listening on ${running.url}\n`);
    process.stderr.write(`WebSocket stream: ${running.wsUrl}\n`);
    process.stderr.write(`Session token: ${running.sessionToken}\n`);
    if (demo) {
      process.stderr.write('Demo mode: ACTIVE\n');
    }

    const shutdown = () => {
      running.close();
      process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    return;
  }

  throw new Error(`Unknown command: ${subcommand}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`[stampbox] ${message}\n`);
  process.exit(1);
});
