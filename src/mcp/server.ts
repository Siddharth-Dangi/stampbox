import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import type { IntegrationSource } from '../server/types.js';

export const DEFAULT_STAMPBOX_URL = 'http://127.0.0.1:4242';

const requestApprovalArgsSchema = z.object({
  agent: z.string().trim().min(1).max(120),
  action: z.string().trim().min(1).max(120),
  target: z.string().trim().max(500).min(1),
  summary: z.string().trim().max(500).optional(),
  risk_level: z.enum(['LOW', 'MEDIUM', 'CRITICAL']),
  payload: z.unknown().refine((val) => val !== undefined, {
    message: 'payload is required',
  }),
  timeout_sec: z.number().int().positive().max(3600).optional(),
});

export interface RequestApprovalResult {
  decision: 'APPROVED' | 'DENIED';
  reason: string | null;
  edited_payload: unknown | null;
  approval_hash: string | null;
}

export interface StampBoxMcpClientOptions {
  baseUrl?: string;
  agentToken?: string;
  source?: IntegrationSource;
  defaultTimeoutSec?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Submit a risky tool call to the local StampBox server and block on /wait.
 * Strictly fails closed to DENIED on unreachable server, HTTP error, or timeout.
 */
export async function submitAndWaitForApproval(
  rawArgs: unknown,
  options: StampBoxMcpClientOptions = {}
): Promise<RequestApprovalResult> {
  const parsed = requestApprovalArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      decision: 'DENIED',
      reason: `Invalid request_approval arguments: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      edited_payload: null,
      approval_hash: null,
    };
  }

  const baseUrl = (options.baseUrl ?? process.env.STAMPBOX_URL ?? DEFAULT_STAMPBOX_URL).replace(
    /\/+$/,
    ''
  );
  const agentToken = options.agentToken ?? process.env.STAMPBOX_AGENT_TOKEN;
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutSec = parsed.data.timeout_sec ?? options.defaultTimeoutSec ?? 180;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (agentToken) {
    headers.Authorization = `Bearer ${agentToken}`;
  }

  let requestId: string;
  let fallbackHash: string | null = null;
  try {
    const createRes = await fetchFn(`${baseUrl}/api/v1/requests`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        agent: parsed.data.agent,
        source: options.source ?? 'MCP',
        action: parsed.data.action,
        target: parsed.data.target,
        summary: parsed.data.summary,
        risk_level: parsed.data.risk_level,
        payload: parsed.data.payload,
        timeout_sec: timeoutSec,
      }),
    });

    if (!createRes.ok) {
      return {
        decision: 'DENIED',
        reason: `StampBox rejected request submission (HTTP ${createRes.status}); fail-closed`,
        edited_payload: null,
        approval_hash: null,
      };
    }

    const createBody = (await createRes.json()) as {
      request?: { id?: string; payload_hash?: string };
    };
    if (!createBody.request?.id) {
      return {
        decision: 'DENIED',
        reason: 'StampBox returned malformed submission response; fail-closed',
        edited_payload: null,
        approval_hash: null,
      };
    }
    requestId = createBody.request.id;
    fallbackHash = createBody.request.payload_hash ?? null;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'connection failed';
    return {
      decision: 'DENIED',
      reason: `StampBox server unreachable (${message}); fail-closed`,
      edited_payload: null,
      approval_hash: null,
    };
  }

  try {
    const waitHeaders: Record<string, string> = {};
    if (agentToken) {
      waitHeaders.Authorization = `Bearer ${agentToken}`;
    }

    const waitRes = await fetchFn(
      `${baseUrl}/api/v1/requests/${encodeURIComponent(requestId)}/wait?timeout_sec=${encodeURIComponent(String(timeoutSec))}`,
      {
        method: 'GET',
        headers: waitHeaders,
      }
    );

    if (waitRes.status === 408) {
      const timeoutBody = (await waitRes.json().catch(() => ({}))) as Partial<RequestApprovalResult>;
      return {
        decision: 'DENIED',
        reason: timeoutBody.reason ?? 'Approval timeout elapsed (fail-closed)',
        edited_payload: null,
        approval_hash: timeoutBody.approval_hash ?? fallbackHash,
      };
    }

    if (!waitRes.ok) {
      return {
        decision: 'DENIED',
        reason: `StampBox wait endpoint failed (HTTP ${waitRes.status}); fail-closed`,
        edited_payload: null,
        approval_hash: fallbackHash,
      };
    }

    const waitBody = (await waitRes.json()) as Partial<RequestApprovalResult>;
    const decision = waitBody.decision === 'APPROVED' ? 'APPROVED' : 'DENIED';
    return {
      decision,
      reason: typeof waitBody.reason === 'string' ? waitBody.reason : null,
      edited_payload: waitBody.edited_payload ?? null,
      approval_hash:
        typeof waitBody.approval_hash === 'string' ? waitBody.approval_hash : fallbackHash,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'wait failed';
    return {
      decision: 'DENIED',
      reason: `StampBox wait interrupted (${message}); fail-closed`,
      edited_payload: null,
      approval_hash: fallbackHash,
    };
  }
}

export function createStampBoxMcpServer(options: StampBoxMcpClientOptions = {}): Server {
  const server = new Server(
    {
      name: 'stampbox',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: 'request_approval',
          description:
            'Submit a high-consequence action (send, delete, deploy, push, spend, external API write) to the local StampBox HITL desk and block until a human stamps APPROVED, DENIED, or the fail-closed timeout expires.',
          inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['agent', 'action', 'target', 'risk_level', 'payload'],
            properties: {
              agent: {
                type: 'string',
                description: 'Name of the calling AI agent (e.g. claude-code, mail-agent).',
              },
              action: {
                type: 'string',
                description: 'Short action identifier (e.g. git.push, email.send, stripe.refund).',
              },
              target: {
                type: 'string',
                description: 'Target resource (branch, recipient, charge ID, database, etc.).',
              },
              summary: {
                type: 'string',
                description: 'Optional plain-English summary shown on the StampBox dispatch card.',
              },
              risk_level: {
                type: 'string',
                enum: ['LOW', 'MEDIUM', 'CRITICAL'],
                description: 'Risk classification displayed on the dispatch card.',
              },
              payload: {
                description: 'Exact command, diff, or structured JSON arguments bound by SHA-256 digest.',
              },
              timeout_sec: {
                type: 'integer',
                minimum: 1,
                maximum: 3600,
                description: 'Fail-closed timeout in seconds (defaults to 180).',
              },
            },
          },
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (request.params.name !== 'request_approval') {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: `Unknown tool: ${request.params.name}`,
            }),
          },
        ],
      };
    }

    const result = await submitAndWaitForApproval(request.params.arguments, options);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result),
        },
      ],
      structuredContent: result as unknown as Record<string, unknown>,
    };
  });

  return server;
}

/**
 * Run StampBox MCP server over stdio.
 * STRICT STDOUT HYGIENE: stdout carries ONLY MCP JSON-RPC frames.
 * Diagnostics are written exclusively to stderr.
 */
export async function runStampBoxMcpStdio(
  options: StampBoxMcpClientOptions = {}
): Promise<void> {
  const server = createStampBoxMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write('[stampbox mcp] connected over stdio\n');
}
