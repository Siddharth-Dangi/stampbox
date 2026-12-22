import { serve, type ServerType } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { DemoSimulator } from '../demo/simulator.js';
import { generateToken, timingSafeTokenEqual } from './crypto.js';
import { StampBoxDatabase } from './db.js';
import { ApprovalEngine, DEFAULT_TIMEOUT_SEC, EngineError, MAX_TIMEOUT_SEC } from './engine.js';
import type { ApprovalStatus, StampBoxServerOptions } from './types.js';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
function resolveDefaultWebDir(): string {
  const siblingWeb = resolve(MODULE_DIR, '..', 'web');
  const builtWeb = resolve(MODULE_DIR, '..', '..', 'dist', 'web');
  // Compiled runtime: dist/server/index.js -> dist/web
  if (existsSync(join(siblingWeb, 'assets')) && existsSync(join(siblingWeb, 'index.html'))) {
    return siblingWeb;
  }
  // Source runtime (e.g. Vitest importing src/server/index.ts): serve built dist/web
  if (existsSync(join(builtWeb, 'index.html'))) {
    return builtWeb;
  }
  return siblingWeb;
}
const DEFAULT_WEB_DIR = resolveDefaultWebDir();

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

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
  demo: DemoSimulator;
  sessionToken: string;
  agentToken: string | null;
  allowedOrigins: ReadonlySet<string>;
  onDemoStatus: (listener: (running: boolean) => void) => () => void;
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
  const demo = new DemoSimulator({
    engine,
    minIntervalMs: options.demoMinIntervalMs,
    maxIntervalMs: options.demoMaxIntervalMs,
  });
  const demoListeners = new Set<(running: boolean) => void>();
  const notifyDemoStatus = (running: boolean) => {
    for (const listener of demoListeners) {
      try {
        listener(running);
      } catch {
        // Never allow UI notification errors to interrupt control endpoints.
      }
    }
  };
  const onDemoStatus = (listener: (running: boolean) => void) => {
    demoListeners.add(listener);
    return () => {
      demoListeners.delete(listener);
    };
  };

  if (options.demo) {
    demo.start();
  }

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

  const requireHumanSession = (c: Context): Response | null => {
    const provided = extractBearerToken(c.req.header('authorization'));
    if (!provided) {
      return c.json(
        { error: 'Unauthorized: human UI session bearer token required' },
        401
      );
    }

    // Explicit separation of duties: agent tokens may NEVER perform human UI actions.
    if (agentToken !== null && timingSafeTokenEqual(provided, agentToken)) {
      return c.json(
        { error: 'Forbidden: agent submission token cannot perform human UI actions' },
        403
      );
    }

    if (!timingSafeTokenEqual(provided, sessionToken)) {
      return c.json({ error: 'Unauthorized: invalid session bearer token' }, 401);
    }

    return null;
  };

  app.get('/api/v1/requests/:id/wait', async (c) => {
    const rawTimeout = c.req.query('timeout_sec');
    let maxWaitMs: number | undefined;
    if (rawTimeout !== undefined) {
      const parsedSec = Number(rawTimeout);
      if (!Number.isFinite(parsedSec) || parsedSec <= 0 || parsedSec > MAX_TIMEOUT_SEC) {
        return c.json(
          { error: `Invalid timeout_sec: must be between 0 and ${MAX_TIMEOUT_SEC}` },
          400
        );
      }
      maxWaitMs = parsedSec * 1000;
    }

    const result = await engine.waitForDecision(c.req.param('id'), {
      signal: c.req.raw.signal,
      maxWaitMs,
    });

    if (result.aborted) {
      return c.json({ error: 'Client disconnected while waiting' }, 499 as 408);
    }

    const req = result.request;
    const approvalHash = req.edited_payload_hash ?? req.payload_hash;

    if (result.timed_out || req.status === 'PENDING') {
      return c.json(
        {
          id: req.id,
          status: req.status,
          decision: 'DENIED' as const,
          reason: 'Wait timeout elapsed (fail-closed)',
          edited_payload: null,
          approval_hash: approvalHash,
          timed_out: true,
        },
        408
      );
    }

    return c.json({
      id: req.id,
      status: req.status,
      decision: req.effective_decision ?? 'DENIED',
      reason: req.reason,
      edited_payload: req.edited_payload,
      approval_hash: approvalHash,
    });
  });

  app.post('/api/v1/requests/:id/decide', async (c) => {
    const authError = requireHumanSession(c);
    if (authError) {
      return authError;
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

  app.get('/api/v1/demo/status', (c) => {
    return c.json({ running: demo.isRunning() });
  });

  app.post('/api/v1/demo/start', (c) => {
    const authError = requireHumanSession(c);
    if (authError) {
      return authError;
    }
    const result = demo.start();
    notifyDemoStatus(result.running);
    return c.json(result);
  });

  app.post('/api/v1/demo/stop', (c) => {
    const authError = requireHumanSession(c);
    if (authError) {
      return authError;
    }
    const result = demo.stop();
    notifyDemoStatus(result.running);
    return c.json(result);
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

  // Serve bundled Vite UI (dist/web/) safely when built — never intercepts /api/*
  app.get('*', (c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Not found' }, 404);
    }
    if (isLoopback && !isAllowedHostHeader(c.req.header('host'))) {
      return c.json({ error: 'Forbidden: non-loopback Host header rejected' }, 403);
    }
    if (!existsSync(DEFAULT_WEB_DIR)) {
      return c.text('StampBox UI not built yet. Run npm run build:web.', 404);
    }

    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(c.req.path);
    } catch {
      return c.text('Bad Request', 400);
    }
    if (decodedPath.includes('\0')) {
      return c.text('Bad Request', 400);
    }

    const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const candidate = resolve(DEFAULT_WEB_DIR, relative);
    if (candidate !== DEFAULT_WEB_DIR && !candidate.startsWith(`${DEFAULT_WEB_DIR}/`)) {
      return c.text('Forbidden', 403);
    }

    let targetFile = candidate;
    if (!existsSync(targetFile) || !statSync(targetFile).isFile()) {
      const indexFile = join(DEFAULT_WEB_DIR, 'index.html');
      if (!existsSync(indexFile)) {
        return c.text('Not Found', 404);
      }
      targetFile = indexFile;
    }

    const ext = extname(targetFile).toLowerCase();
    const contentType = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
    const body = readFileSync(targetFile);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
      },
    });
  });

  const close = () => {
    demo.stop();
    demoListeners.clear();
    engine.close();
    db.close();
  };

  return {
    app,
    db,
    engine,
    demo,
    sessionToken,
    agentToken,
    allowedOrigins,
    onDemoStatus,
    config: { host, port, lan, defaultTimeoutSec },
    close,
  };
}

export interface RunningStampBoxServer extends StampBoxAppContext {
  server: ServerType;
  wss: WebSocketServer;
  url: string;
  wsUrl: string;
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  if (!socket.destroyed) {
    socket.write(
      `HTTP/1.1 ${status} ${message}\r\n` +
        'Connection: close\r\n' +
        'Content-Type: text/plain; charset=utf-8\r\n' +
        `Content-Length: ${Buffer.byteLength(message)}\r\n\r\n` +
        message
    );
    socket.destroy();
  }
}

export async function startStampBoxServer(
  options: StampBoxServerOptions = {}
): Promise<RunningStampBoxServer> {
  const ctx = createStampBoxApp(options);
  const isLoopback = isLoopbackHost(ctx.config.host);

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

  const wss = new WebSocketServer({ noServer: true });

  const broadcast = (message: unknown) => {
    const serialized = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  };

  const unsubscribeEngine = ctx.engine.subscribe((event) => {
    broadcast({
      type: `request.${event.type}`,
      request: event.request,
      audit_entry: event.audit_entry,
      timestamp: new Date().toISOString(),
    });
  });

  const unsubscribeDemo = ctx.onDemoStatus((running) => {
    broadcast({
      type: 'demo.status',
      running,
      timestamp: new Date().toISOString(),
    });
  });

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'queue.snapshot',
        requests: ctx.engine.listRequests(),
        demo_running: ctx.demo.isRunning(),
        timestamp: new Date().toISOString(),
      })
    );
  });

  // Explicitly enforce Host, Origin, and sessionToken checks on raw HTTP upgrade requests.
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (parsedUrl.pathname !== '/api/v1/ws') {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    if (isLoopback && !isAllowedHostHeader(req.headers.host)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    if (!isAllowedOrigin(req.headers.origin, ctx.allowedOrigins)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    const headerToken = extractBearerToken(req.headers.authorization);
    const queryToken = parsedUrl.searchParams.get('token');
    const providedToken = headerToken ?? queryToken;

    if (!providedToken) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    if (ctx.agentToken !== null && timingSafeTokenEqual(providedToken, ctx.agentToken)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    if (!timingSafeTokenEqual(providedToken, ctx.sessionToken)) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr !== null ? addr.port : ctx.config.port;
  const hostForUrl = ctx.config.host.includes(':') && !ctx.config.host.startsWith('[')
    ? `[${ctx.config.host}]`
    : ctx.config.host;
  const url = `http://${hostForUrl}:${actualPort}`;
  const wsUrl = `ws://${hostForUrl}:${actualPort}/api/v1/ws`;

  const close = () => {
    unsubscribeEngine();
    unsubscribeDemo();
    for (const client of wss.clients) {
      client.terminate();
    }
    wss.close();
    server.close();
    ctx.close();
  };

  return {
    ...ctx,
    config: { ...ctx.config, port: actualPort },
    server,
    wss,
    url,
    wsUrl,
    close,
  };
}
