import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { RiskLevel } from '../server/types.js';
import { DEFAULT_STAMPBOX_URL, submitAndWaitForApproval } from '../mcp/server.js';

export type ClaudeHookEvent = 'PreToolUse' | 'PermissionRequest';

export interface ClaudeHookConfigOptions {
  host?: string;
  port?: number;
  hookEvent?: ClaudeHookEvent;
  command?: string;
  timeoutSec?: number;
}

export interface ClaudeHookInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  cwd?: string;
  session_id?: string;
}

export interface ClaudeHookOutput {
  hookSpecificOutput:
    | {
        hookEventName: 'PreToolUse';
        permissionDecision: 'allow' | 'deny';
        permissionDecisionReason: string;
      }
    | {
        hookEventName: 'PermissionRequest';
        decision: {
          behavior: 'allow' | 'deny';
          message?: string;
        };
      };
}

export function getDefaultClaudeSettingsPath(): string {
  return join(homedir(), '.claude', 'settings.json');
}

export function generateClaudeHookConfig(options: ClaudeHookConfigOptions = {}): {
  hooks: Record<string, Array<{ matcher: string; hooks: Array<{ type: 'command'; command: string; timeout: number }> }>>;
} {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4242;
  const hookEvent: ClaudeHookEvent = options.hookEvent ?? 'PreToolUse';
  const timeoutSec = options.timeoutSec ?? 190;
  const baseUrl = `http://${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${port}`;
  const command =
    options.command ??
    `STAMPBOX_URL=${baseUrl} npx --yes stampbox hook-bridge --event ${hookEvent}`;

  return {
    hooks: {
      [hookEvent]: [
        {
          matcher: 'Bash|mcp__.*',
          hooks: [
            {
              type: 'command',
              command,
              timeout: timeoutSec,
            },
          ],
        },
      ],
    },
  };
}

/**
 * Explicitly merge StampBox hook config into a Claude Code settings.json file.
 * ONLY called when user explicitly passes --write.
 * Always creates a timestamped .bak backup before overwriting an existing file.
 */
export function writeClaudeHookConfig(params: {
  settingsPath?: string;
  config: ReturnType<typeof generateClaudeHookConfig>;
  now?: () => Date;
}): { settingsPath: string; backupPath: string | null } {
  const settingsPath = params.settingsPath ?? getDefaultClaudeSettingsPath();
  const dir = dirname(settingsPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  let existing: Record<string, unknown> = {};
  let backupPath: string | null = null;

  if (existsSync(settingsPath)) {
    const timestamp = (params.now ? params.now() : new Date())
      .toISOString()
      .replace(/[:.]/g, '-');
    backupPath = `${settingsPath}.${timestamp}.bak`;
    copyFileSync(settingsPath, backupPath);

    const raw = readFileSync(settingsPath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`Refusing to mutate non-object JSON settings file: ${settingsPath}`);
    }
    existing = parsed as Record<string, unknown>;
  }

  const existingHooks =
    typeof existing.hooks === 'object' &&
    existing.hooks !== null &&
    !Array.isArray(existing.hooks)
      ? (existing.hooks as Record<string, unknown>)
      : {};

  const mergedHooks: Record<string, unknown> = { ...existingHooks };
  for (const [eventName, entries] of Object.entries(params.config.hooks)) {
    const currentList = Array.isArray(existingHooks[eventName])
      ? (existingHooks[eventName] as unknown[])
      : [];
    mergedHooks[eventName] = [...currentList, ...entries];
  }

  const next = { ...existing, hooks: mergedHooks };
  writeFileSync(settingsPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');

  return { settingsPath, backupPath };
}

const ROUTINE_READ_OR_EDIT_TOOLS = new Set([
  'Read',
  'Glob',
  'Grep',
  'LS',
  'Edit',
  'MultiEdit',
  'Write',
  'TodoRead',
  'TodoWrite',
]);

const CRITICAL_BASH_PATTERNS: ReadonlyArray<RegExp> = [
  /\bgit\s+push\b[^\n]*(--force\b|--force-with-lease\b|-f\b)/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\s+-[a-z]*f/i,
  /\brm\s+-[a-z]*r[a-z]*f\b|\brm\s+-[a-z]*f[a-z]*r\b/i,
  /\b(drop\s+table|drop\s+database|truncate\s+table)\b/i,
  /\b(kubectl\s+delete|terraform\s+destroy|terraform\s+apply)\b/i,
  /\bnpm\s+publish\b/i,
  /\bstripe\b[^\n]*\b(refund|charge|payout|transfer)\b/i,
  /\bgh\s+(pr\s+merge|release\s+create)\b/i,
];

const MEDIUM_BASH_PATTERNS: ReadonlyArray<RegExp> = [
  /\bgit\s+push\b/i,
  /\bgit\s+branch\s+-[dD]\b/i,
  /\bcurl\b[^\n]*(-X\s*(POST|PUT|PATCH|DELETE)|--data\b|-d\b)/i,
  /\bwget\b[^\n]*--post-/i,
  /\b(deploy|rsync|scp)\b/i,
  /\bsudo\b/i,
  /\bdelete\s+from\b/i,
];

const RISKY_TOOL_NAME_PATTERN =
  /(send|email|mail|delete|remove|drop|deploy|push|publish|refund|charge|spend|pay|merge|transfer|write_external)/i;

export function classifyClaudeToolCall(input: ClaudeHookInput): {
  gate: boolean;
  risk_level: RiskLevel;
  action: string;
  target: string;
  summary: string;
} {
  const toolName = (input.tool_name ?? '').trim();
  const toolInput = input.tool_input ?? {};

  if (!toolName || ROUTINE_READ_OR_EDIT_TOOLS.has(toolName)) {
    return {
      gate: false,
      risk_level: 'LOW',
      action: toolName || 'unknown',
      target: 'local',
      summary: 'Routine local operation',
    };
  }

  if (toolName === 'Bash') {
    const command = typeof toolInput.command === 'string' ? toolInput.command : '';
    if (CRITICAL_BASH_PATTERNS.some((re) => re.test(command))) {
      return {
        gate: true,
        risk_level: 'CRITICAL',
        action: 'bash.exec',
        target: input.cwd ?? 'local-shell',
        summary: `High-risk shell command: ${command.slice(0, 140)}`,
      };
    }
    if (MEDIUM_BASH_PATTERNS.some((re) => re.test(command))) {
      return {
        gate: true,
        risk_level: 'MEDIUM',
        action: 'bash.exec',
        target: input.cwd ?? 'local-shell',
        summary: `External/mutating shell command: ${command.slice(0, 140)}`,
      };
    }
    return {
      gate: false,
      risk_level: 'LOW',
      action: 'bash.exec',
      target: input.cwd ?? 'local-shell',
      summary: 'Routine local shell command',
    };
  }

  if (RISKY_TOOL_NAME_PATTERN.test(toolName)) {
    return {
      gate: true,
      risk_level: /(delete|drop|refund|charge|spend|pay|deploy|transfer)/i.test(toolName)
        ? 'CRITICAL'
        : 'MEDIUM',
      action: toolName,
      target:
        typeof toolInput.target === 'string'
          ? toolInput.target
          : typeof toolInput.to === 'string'
            ? toolInput.to
            : input.cwd ?? toolName,
      summary: `External/high-consequence tool call: ${toolName}`,
    };
  }

  return {
    gate: false,
    risk_level: 'LOW',
    action: toolName,
    target: 'local',
    summary: 'Routine tool call',
  };
}

function buildHookOutput(
  hookEvent: ClaudeHookEvent,
  decision: 'allow' | 'deny',
  reason: string
): ClaudeHookOutput {
  if (hookEvent === 'PermissionRequest') {
    return {
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision:
          decision === 'allow'
            ? { behavior: 'allow' }
            : { behavior: 'deny', message: reason },
      },
    };
  }
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  };
}

export interface HookBridgeOptions {
  baseUrl?: string;
  agentToken?: string;
  hookEvent?: ClaudeHookEvent;
  timeoutSec?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Evaluate a single Claude Code hook JSON payload.
 * Routine calls are allowed immediately.
 * High-consequence calls block on StampBox and FAIL CLOSED (deny) on any error/timeout.
 */
export async function evaluateClaudeHookPayload(
  rawStdin: string,
  options: HookBridgeOptions = {}
): Promise<ClaudeHookOutput> {
  const defaultEvent: ClaudeHookEvent = options.hookEvent ?? 'PreToolUse';

  let parsed: ClaudeHookInput;
  try {
    const value: unknown = JSON.parse(rawStdin);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return buildHookOutput(defaultEvent, 'deny', 'Invalid hook JSON payload (fail-closed)');
    }
    parsed = value as ClaudeHookInput;
  } catch {
    return buildHookOutput(defaultEvent, 'deny', 'Malformed hook JSON on stdin (fail-closed)');
  }

  const hookEvent: ClaudeHookEvent =
    parsed.hook_event_name === 'PermissionRequest'
      ? 'PermissionRequest'
      : parsed.hook_event_name === 'PreToolUse'
        ? 'PreToolUse'
        : defaultEvent;

  const classification = classifyClaudeToolCall(parsed);
  if (!classification.gate) {
    return buildHookOutput(hookEvent, 'allow', 'Routine local action allowed by StampBox');
  }

  const verdict = await submitAndWaitForApproval(
    {
      agent: 'Claude Code',
      action: classification.action,
      target: classification.target,
      summary: classification.summary,
      risk_level: classification.risk_level,
      payload: {
        tool_name: parsed.tool_name,
        tool_input: parsed.tool_input ?? {},
        cwd: parsed.cwd ?? null,
      },
      timeout_sec: options.timeoutSec ?? 180,
    },
    {
      baseUrl: options.baseUrl ?? process.env.STAMPBOX_URL ?? DEFAULT_STAMPBOX_URL,
      agentToken: options.agentToken ?? process.env.STAMPBOX_AGENT_TOKEN,
      source: 'HOOK',
      fetchImpl: options.fetchImpl,
    }
  );

  if (verdict.decision === 'APPROVED') {
    const reasonParts = [
      verdict.reason ?? 'Approved via StampBox',
      verdict.approval_hash ? `hash=${verdict.approval_hash.slice(0, 12)}` : null,
    ].filter(Boolean);
    return buildHookOutput(hookEvent, 'allow', reasonParts.join(' · '));
  }

  return buildHookOutput(
    hookEvent,
    'deny',
    verdict.reason ?? 'Denied via StampBox (fail-closed)'
  );
}
