import { request as httpRequest } from 'node:http';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createStampBoxApp, startStampBoxServer } from '../src/server/index.js';

function rawUpgradeStatus(params: {
  port: number;
  path: string;
  headers?: Record<string, string>;
}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1',
      port: params.port,
      path: params.path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
        ...params.headers,
      },
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('upgrade', (_res, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on('error', reject);
    req.end();
  });
}

function nextWsMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const onMessage = (data: WebSocket.RawData) => {
      ws.off('error', onError);
      resolve(JSON.parse(data.toString()) as Record<string, unknown>);
    };
    const onError = (err: Error) => {
      ws.off('message', onMessage);
      reject(err);
    };
    ws.once('message', onMessage);
    ws.once('error', onError);
  });
}

describe('Long-poll /wait endpoint & authenticated WebSocket /api/v1/ws', () => {
  it('blocks on /wait until decided and returns edited_payload + bound approval_hash', async () => {
    const server = await startStampBoxServer({ host: '127.0.0.1', port: 0 });
    try {
      const createdRes = await fetch(`${server.url}/api/v1/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent: 'mail-agent',
          action: 'email.send',
          target: 'team@acme.dev',
          risk_level: 'MEDIUM',
          payload: { subject: 'Old' },
        }),
      });
      const { request } = (await createdRes.json()) as { request: { id: string } };

      const waitPromise = fetch(`${server.url}/api/v1/requests/${request.id}/wait`).then(
        async (r) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> })
      );

      // Give wait handler a moment to attach its listener before stamping.
      await new Promise((r) => setTimeout(r, 40));

      const decideRes = await fetch(`${server.url}/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${server.sessionToken}`,
        },
        body: JSON.stringify({
          decision: 'APPROVED',
          reason: 'Tweaked subject',
          edited_payload: { subject: 'Q4 Summary' },
        }),
      });
      const decided = (await decideRes.json()) as {
        request: { edited_payload_hash: string };
      };

      const waited = await waitPromise;
      expect(waited.status).toBe(200);
      expect(waited.body).toMatchObject({
        id: request.id,
        status: 'APPROVED',
        decision: 'APPROVED',
        reason: 'Tweaked subject',
        edited_payload: { subject: 'Q4 Summary' },
        approval_hash: decided.request.edited_payload_hash,
      });
    } finally {
      server.close();
    }
  });

  it('cleans up engine listeners immediately on client abort with zero leaks', async () => {
    const ctx = createStampBoxApp();
    try {
      expect(ctx.engine.listenerCount).toBe(0);
      const { request } = ctx.engine.createRequest({
        agent: 'agent-x',
        action: 'deploy',
        target: 'prod',
        risk_level: 'CRITICAL',
        payload: { version: 1 },
        timeout_sec: 60,
      });

      const controller = new AbortController();
      const waitPromise = ctx.engine.waitForDecision(request.id, {
        signal: controller.signal,
      });

      expect(ctx.engine.listenerCount).toBe(1);
      controller.abort();

      const result = await waitPromise;
      expect(result.aborted).toBe(true);
      expect(ctx.engine.listenerCount).toBe(0);

      // Also verify HTTP /wait abort cleanup.
      const httpAbort = new AbortController();
      const resPromise = Promise.resolve(
        ctx.app.request(
          new Request(`http://127.0.0.1:4242/api/v1/requests/${request.id}/wait`, {
            signal: httpAbort.signal,
          })
        )
      );
      await new Promise((r) => setTimeout(r, 20));
      expect(ctx.engine.listenerCount).toBe(1);
      httpAbort.abort();
      await resPromise;
      expect(ctx.engine.listenerCount).toBe(0);
    } finally {
      ctx.close();
    }
  });

  it('fails closed (408 DENIED) when /wait timeout_sec elapses before human stamps', async () => {
    const server = await startStampBoxServer({ host: '127.0.0.1', port: 0 });
    try {
      const { request } = server.engine.createRequest({
        agent: 'agent-timeout',
        action: 'stripe.refund',
        target: 'ch_1',
        risk_level: 'CRITICAL',
        payload: { amount_cents: 5000 },
        timeout_sec: 30,
      });

      const res = await fetch(
        `${server.url}/api/v1/requests/${request.id}/wait?timeout_sec=0.08`
      );
      expect(res.status).toBe(408);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body).toMatchObject({
        decision: 'DENIED',
        approval_hash: request.payload_hash,
        timed_out: true,
      });
    } finally {
      server.close();
    }
  });

  it('enforces Host, Origin, and sessionToken separation of duties on raw WS upgrade', async () => {
    const agentToken = 'agent-ws-token-0123456789abcdef012345';
    const sessionToken = 'human-ws-token-fedcba9876543210fedcba';
    const server = await startStampBoxServer({
      host: '127.0.0.1',
      port: 0,
      agentToken,
      sessionToken,
    });
    const port = server.config.port;

    try {
      // Unknown WS path -> 404
      expect(
        await rawUpgradeStatus({
          port,
          path: `/other?token=${encodeURIComponent(sessionToken)}`,
        })
      ).toBe(404);

      // Missing token -> 401
      expect(await rawUpgradeStatus({ port, path: '/api/v1/ws' })).toBe(401);

      // Wrong token -> 401
      expect(
        await rawUpgradeStatus({ port, path: '/api/v1/ws?token=wrong-token' })
      ).toBe(401);

      // Agent token -> 403 (separation of duties)
      expect(
        await rawUpgradeStatus({
          port,
          path: `/api/v1/ws?token=${encodeURIComponent(agentToken)}`,
        })
      ).toBe(403);

      // Cross-origin Origin -> 403
      expect(
        await rawUpgradeStatus({
          port,
          path: `/api/v1/ws?token=${encodeURIComponent(sessionToken)}`,
          headers: { Origin: 'https://attacker.example' },
        })
      ).toBe(403);

      // Null Origin -> 403
      expect(
        await rawUpgradeStatus({
          port,
          path: `/api/v1/ws?token=${encodeURIComponent(sessionToken)}`,
          headers: { Origin: 'null' },
        })
      ).toBe(403);

      // DNS-rebinding Host -> 403
      expect(
        await rawUpgradeStatus({
          port,
          path: `/api/v1/ws?token=${encodeURIComponent(sessionToken)}`,
          headers: { Host: 'rebind.attacker.example:4242' },
        })
      ).toBe(403);

      // Valid sessionToken via query param succeeds and broadcasts lifecycle events.
      const ws = new WebSocket(`${server.wsUrl}?token=${encodeURIComponent(sessionToken)}`, {
        origin: `http://127.0.0.1:${port}`,
      });

      const snapshot = await nextWsMessage(ws);
      expect(snapshot.type).toBe('queue.snapshot');
      expect(Array.isArray(snapshot.requests)).toBe(true);

      const createdMsgPromise = nextWsMessage(ws);
      const { request } = server.engine.createRequest({
        agent: 'ws-tester',
        action: 'git.push',
        target: 'origin/main',
        risk_level: 'CRITICAL',
        payload: { force: true },
        timeout_sec: 1,
      });
      const createdMsg = await createdMsgPromise;
      expect(createdMsg.type).toBe('request.created');
      expect((createdMsg.request as { id: string }).id).toBe(request.id);

      const decidedMsgPromise = nextWsMessage(ws);
      server.engine.decideRequest(request.id, { decision: 'DENIED', reason: 'Hold off' });
      const decidedMsg = await decidedMsgPromise;
      expect(decidedMsg.type).toBe('request.decided');
      expect((decidedMsg.request as { status: string }).status).toBe('DENIED');

      // Also verify request.expired broadcast.
      const expCreatedPromise = nextWsMessage(ws);
      const expReq = server.engine.createRequest({
        agent: 'ws-expire',
        action: 'db.migrate',
        target: 'prod',
        risk_level: 'CRITICAL',
        payload: { sql: 'DROP TABLE old;' },
        timeout_sec: 60,
      }).request;
      await expCreatedPromise;

      const expiredMsgPromise = nextWsMessage(ws);
      server.engine.expireRequest(expReq.id);
      const expiredMsg = await expiredMsgPromise;
      expect(expiredMsg.type).toBe('request.expired');
      expect((expiredMsg.request as { effective_decision: string }).effective_decision).toBe(
        'DENIED'
      );

      ws.close();
    } finally {
      server.close();
    }
  });
});
