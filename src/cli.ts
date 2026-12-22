#!/usr/bin/env node
import { spawn } from 'node:child_process';
import {
  generateClaudeHookConfig,
  writeClaudeHookConfig,
  evaluateClaudeHookPayload,
  type ClaudeHookEvent,
} from './integrations/claude-hook.js';
import { DEFAULT_STAMPBOX_URL, runStampBoxMcpStdio } from './mcp/server.js';
import { startStampBoxServer } from './server/index.js';

function openBrowser(url: string): void {
  const platform = process.platform;
  let cmd: string;
  let args: string[];

  if (platform === 'darwin') {
    cmd = 'open';
    args = [url];
  } else if (platform === 'win32') {
    cmd = 'cmd';
    args = ['/c', 'start', '', url];
  } else {
    cmd = 'xdg-open';
    args = [url];
  }

  try {
    const child = spawn(cmd, args, {
      stdio: 'ignore',
      detached: true,
    });
    child.on('error', () => {
      // Headless or missing opener must never crash StampBox.
    });
    child.unref();
  } catch {
    // Ignore opener failures gracefully.
  }
}

function printHelp(): void {
  process.stdout.write(`StampBox — Vintage pixel post-office HITL approval desk

Usage:
  stampbox [start] [options]       Start local approval desk (127.0.0.1:4242)
  stampbox --demo [--no-open]      Launch instant Demo Mode with 5 live scenarios
  stampbox mcp [options]           Run MCP stdio server exposing request_approval
  stampbox hook [--print|--write]  Generate safe Claude Code hook JSON (never mutates by default)
  stampbox hook-bridge [options]   Read Claude Code hook JSON on stdin, fail closed on error

Options:
  --port <port>                    HTTP port (default: 4242)
  --host <host>                    Bind host (default: 127.0.0.1)
  --lan                            Explicitly allow non-loopback bind (requires strong token)
  --demo                           Auto-start realistic demo request stream
  --open / --no-open               Auto-open browser (default: on interactive non-CI TTY)
  --timeout <sec>                  Fail-closed timeout in seconds (default: 180)
  --db <path>                      SQLite database path (default: :memory:)
  --event <PreToolUse|PermissionRequest>  Claude Code hook event name
  --settings <path>                Override settings.json path for explicit --write
  --url <url>                      StampBox URL for mcp / hook-bridge
  --agent-token <token>            Optional separate submission token
  --session-token <token>          Override human UI session bearer token
  -h, --help                       Show this help message
`);
}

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
  if (hasFlag(args, '--help') || hasFlag(args, '-h')) {
    printHelp();
    return;
  }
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
    const noOpen = hasFlag(args, '--no-open');
    const explicitOpen = hasFlag(args, '--open');
    const shouldOpen =
      !noOpen && (explicitOpen || (Boolean(process.stdout.isTTY) && !process.env.CI));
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

    const deskUrl = `${running.url}/#token=${encodeURIComponent(running.sessionToken)}`;
    process.stderr.write(`StampBox desk URL: ${deskUrl}\n`);
    process.stderr.write(`WebSocket stream: ${running.wsUrl}\n`);
    if (demo) {
      process.stderr.write('Demo mode: ACTIVE\n');
    }
    if (shouldOpen) {
      openBrowser(deskUrl);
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
