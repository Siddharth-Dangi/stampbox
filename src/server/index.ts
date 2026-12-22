import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { z } from 'zod';
import { generateToken, timingSafeTokenEqual } from './crypto.js';
import { StampBoxDatabase } from './db.js';
import { ApprovalEngine, DEFAULT_TIMEOUT_SEC, EngineError, MAX_TIMEOUT_SEC } from './engine.js';
import type { ApprovalStatus, StampBoxServerOptions } from './types.js';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const MIN_LAN_TOKEN_LENGTH = 24;

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

/**
 * Validates the HTTP Host header in loopback mode to prevent DNS rebinding
 * attacks against local GET endpoints (e.g. /api/v1/requests, /api/v1/audit).
 */
export function isAllowedHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) {
    return true;
  }
  const trimmed = hostHeader.trim();
  if (!trimmed) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(`http://${trimmed}`);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || parsed.pathname !== '/') {
    return false;
  }
  return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
}

/**
 * Strictly validates an Origin header value.
 * Only exact loopback origins (http/https on 127.0.0.1, localhost, [::1])
 * or explicitly configured allowedOrigins are permitted.
 * Rejects "null", subdomains like 127.0.0.1.evil.com, and credentialed URLs.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigins: ReadonlySet<string> = new Set()
): boolean {
  if (!origin) {
    return true;
  }

  const trimmed = origin.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'null') {
    return false;
  }

  if (allowedOrigins.has(trimmed)) {
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match || !match[1]) {
    return null;
  }
  return match[1].trim();
}

const riskLevelSchema = z.enum(['LOW', 'MEDIUM', 'CRITICAL']);
const integrationSourceSchema = z.enum(['MCP', 'HOOK', 'REST', 'DEMO']);
const statusSchema = z.enum(['PENDING', 'APPROVED', 'DENIED', 'EXPIRED']);

const createRequestSchema = z.object({
  agent: z.string().trim().min(1).max(120),
  source: integrationSourceSchema.optional().default('REST'),
  action: z.string().trim().min(1).max(120),
  target: z.string().trim().min(1).max(500),
  summary: z.string().trim().max(500).optional(),
  risk_level: riskLevelSchema,
  payload: z.unknown().refine((val) => val !== undefined, {
    message: 'payload is required',
  }),
  timeout_sec: z.number().int().positive().max(MAX_TIMEOUT_SEC).optional(),
});

const decideRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'DENIED']),
  reason: z.string().max(1000).optional(),
  edited_payload: z.unknown().optional(),
  decided_by: z.string().trim().min(1).max(120).optional(),
});

const verifyPayloadSchema = z.object({
  action: z.string().trim().min(1).max(120),
  target: z.string().trim().min(1).max(500),
  payload: z.unknown().refine((val) => val !== undefined, {
    message: 'payload is required',
  }),
});

export interface StampBoxAppContext {
  app: Hono;
  db: StampBoxDatabase;
  engine: ApprovalEngine;
  sessionToken: string;
  agentToken: string | null;
  config: {
    host: string;
    port: number;
    lan: boolean;
    defaultTimeoutSec: number;
  };
  close: () => void;
}

export function createStampBoxApp(options: StampBoxServerOptions = {}): StampBoxAppContext {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4242;
  const lan = options.lan ?? false;
  const isLoopback = isLoopbackHost(host);

  if (!isLoopback && !lan) {
    throw new Error(
      `Refusing to bind non-loopback host "${host}" without explicit --lan opt-in.`
    );
  }

  const sessionToken = options.sessionToken ?? generateToken(32);
  if (lan && sessionToken.length < MIN_LAN_TOKEN_LENGTH) {
    throw new Error(
      `LAN mode requires a high-entropy bearer token (>= ${MIN_LAN_TOKEN_LENGTH} characters).`
    );
  }

  const agentToken = options.agentToken ?? null;
  if (agentToken !== null && timingSafeTokenEqual(agentToken, sessionToken)) {
    throw new Error(
      'Separation of duties violation: agentToken and sessionToken must be distinct.'
    );
  }

  const defaultTimeoutSec = options.defaultTimeoutSec ?? DEFAULT_TIMEOUT_SEC;
  const allowedOrigins = new Set(options.allowedOrigins ?? []);

  const db = new StampBoxDatabase(options.dbPath ?? ':memory:');
  const engine = new ApprovalEngine({
    db,
    defaultTimeoutSec,
    now: options.now,
  });

  const app = new Hono();

  // Baseline security headers on all responses.
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
  });

  // Strict CSRF, Origin, and DNS-rebinding Host checks for all API routes.
  app.use('/api/*', async (c, next) => {
    if (isLoopback && !isAllowedHostHeader(c.req.header('host'))) {
      return c.json(
        { error: 'Forbidden: non-loopback Host header rejected' },
        403
      );
    }

    const origin = c.req.header('origin');
    if (!isAllowedOrigin(origin, allowedOrigins)) {
      return c.json(
        { error: 'Forbidden: non-loopback or untrusted Origin rejected' },
        403
      );
    }

    // In explicit LAN mode, require a bearer token on all API routes except /health.
    if (!isLoopback && c.req.path !== '/api/v1/health') {
      const provided = extractBearerToken(c.req.header('authorization'));
      const isSession = provided ? timingSafeTokenEqual(provided, sessionToken) : false;
      const isAgent =
        provided && agentToken ? timingSafeTokenEqual(provided, agentToken) : false;

      if (!isSession && !isAgent) {
        return c.json({ error: 'Unauthorized: valid bearer token required in LAN mode' }, 401);
      }
    }

    await next();
  });

  app.onError((err, c) => {
    if (err instanceof EngineError) {
      return c.json({ error: err.message }, err.statusCode as 400 | 404 | 409);
    }
    return c.json({ error: 'Internal server error' }, 500);
  });

  app.get('/api/v1/health', (c) => {
    return c.json({
      ok: true,
      service: 'stampbox',
      version: '0.1.0',
      mode: isLoopback ? 'loopback' : 'lan',
    });
  });

  app.post('/api/v1/requests', async (c) => {
    // If an agent token is configured, enforce authentication on submission.
    if (agentToken !== null) {
      const provided = extractBearerToken(c.req.header('authorization'));
      const validAgent = provided ? timingSafeTokenEqual(provided, agentToken) : false;
      const validSession = provided ? timingSafeTokenEqual(provided, sessionToken) : false;
      if (!validAgent && !validSession) {
        return c.json({ error: 'Unauthorized: valid submission token required' }, 401);
      }
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = createRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: 'Validation failed', details: parsed.error.issues },
        400
      );
    }

    const { request, audit_entry } = engine.createRequest(parsed.data);
    return c.json({ request, audit_entry }, 201);
  });

  app.get('/api/v1/requests', (c) => {
    const rawStatus = c.req.query('status');
    let status: ApprovalStatus | undefined;

    if (rawStatus !== undefined) {
      const parsed = statusSchema.safeParse(rawStatus);
      if (!parsed.success) {
        return c.json({ error: `Invalid status filter: ${rawStatus}` }, 400);
      }
      status = parsed.data;
    }

    const requests = engine.listRequests(status);
    return c.json({ requests, count: requests.length });
  });

  app.get('/api/v1/requests/:id', (c) => {
    const request = engine.getRequest(c.req.param('id'));
    return c.json({ request });
  });

  app.post('/api/v1/requests/:id/decide', async (c) => {
    const provided = extractBearerToken(c.req.header('authorization'));
    if (!provided) {
      return c.json(
        { error: 'Unauthorized: human UI session bearer token required' },
        401
      );
    }

    // Explicit separation of duties: agent tokens may NEVER approve or deny requests.
    if (agentToken !== null && timingSafeTokenEqual(provided, agentToken)) {
      return c.json(
        { error: 'Forbidden: agent submission token cannot decide requests' },
        403
      );
    }

    if (!timingSafeTokenEqual(provided, sessionToken)) {
      return c.json({ error: 'Unauthorized: invalid session bearer token' }, 401);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = decideRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: 'Validation failed', details: parsed.error.issues },
        400
      );
    }

    const result = engine.decideRequest(c.req.param('id'), parsed.data);
    return c.json(result);
  });

  app.post('/api/v1/requests/:id/verify', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = verifyPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: 'Validation failed', details: parsed.error.issues },
        400
      );
    }

    const verdict = engine.verifyApprovedPayload(c.req.param('id'), parsed.data);
    return c.json(verdict);
  });

  app.get('/api/v1/audit', (c) => {
    const format = c.req.query('format') ?? 'json';
    if (format === 'csv') {
      const csv = engine.exportAuditCsv();
      return c.text(csv, 200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="stampbox-audit.csv"',
      });
    }
    if (format !== 'json') {
      return c.json({ error: `Unsupported audit format: ${format}` }, 400);
    }
    const entries = engine.listAuditLog();
    return c.json({ entries, count: entries.length });
  });

  app.get('/api/v1/audit/verify', (c) => {
    const result = engine.verifyAuditChain();
    return c.json(result);
  });

  const close = () => {
    engine.close();
    db.close();
  };

  return {
    app,
    db,
    engine,
    sessionToken,
    agentToken,
    config: { host, port, lan, defaultTimeoutSec },
    close,
  };
}

export interface RunningStampBoxServer extends StampBoxAppContext {
  server: ServerType;
  url: string;
}

export async function startStampBoxServer(
  options: StampBoxServerOptions = {}
): Promise<RunningStampBoxServer> {
  const ctx = createStampBoxApp(options);

  const server = await new Promise<ServerType>((resolve, reject) => {
    const srv = serve(
      {
        fetch: ctx.app.fetch,
        hostname: ctx.config.host,
        port: ctx.config.port,
      },
      () => resolve(srv)
    );
    srv.once('error', reject);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr !== null ? addr.port : ctx.config.port;
  const hostForUrl = ctx.config.host.includes(':') && !ctx.config.host.startsWith('[')
    ? `[${ctx.config.host}]`
    : ctx.config.host;
  const url = `http://${hostForUrl}:${actualPort}`;

  const close = () => {
    server.close();
    ctx.close();
  };

  return {
    ...ctx,
    config: { ...ctx.config, port: actualPort },
    server,
    url,
    close,
  };
}
