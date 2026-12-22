import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIO_COUNT, DemoSimulator } from '../src/demo/simulator.js';
import { StampBoxDatabase } from '../src/server/db.js';
import { ApprovalEngine } from '../src/server/engine.js';
import { startStampBoxServer } from '../src/server/index.js';

describe('Demo Mode simulator & protected control endpoints', () => {
  it('cycles through all 5 realistic scenarios and stops cleanly', async () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });
    const sim = new DemoSimulator({
      engine,
      minIntervalMs: 15,
      maxIntervalMs: 15,
      emitImmediately: true,
    });

    try {
      expect(DEMO_SCENARIO_COUNT).toBe(5);
      sim.start();
      expect(sim.isRunning()).toBe(true);

      await new Promise((r) => setTimeout(r, 120));
      sim.stop();
      expect(sim.isRunning()).toBe(false);

      const countAfterStop = engine.listRequests().length;
      expect(countAfterStop).toBeGreaterThanOrEqual(5);

      const agents = new Set(engine.listRequests().map((r) => r.agent));
      expect(agents.has('Claude Code')).toBe(true);
      expect(agents.has('Mail Agent')).toBe(true);
      expect(agents.has('Stripe Agent')).toBe(true);
      expect(agents.has('Deploy Agent')).toBe(true);
      expect(agents.has('Repo Agent')).toBe(true);

      await new Promise((r) => setTimeout(r, 60));
      expect(engine.listRequests().length).toBe(countAfterStop);
    } finally {
      sim.stop();
      engine.close();
      db.close();
    }
  });

  it('requires sessionToken (rejecting agentToken) to start/stop demo mode and broadcasts demo.status', async () => {
    const agentToken = 'demo-agent-token-0123456789abcdef0123';
    const sessionToken = 'demo-human-token-fedcba9876543210fedc';
    const server = await startStampBoxServer({
      host: '127.0.0.1',
      port: 0,
      agentToken,
      sessionToken,
      demoMinIntervalMs: 60_000,
      demoMaxIntervalMs: 60_000,
    });

    try {
      const unauthStart = await fetch(`${server.url}/api/v1/demo/start`, { method: 'POST' });
      expect(unauthStart.status).toBe(401);

      const agentStart = await fetch(`${server.url}/api/v1/demo/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${agentToken}` },
      });
      expect(agentStart.status).toBe(403);

      const ws = new WebSocket(`${server.wsUrl}?token=${encodeURIComponent(sessionToken)}`, {
        origin: `http://127.0.0.1:${server.config.port}`,
      });
      const events: string[] = [];
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as { type: string };
        events.push(msg.type);
      });

      await new Promise((r) => ws.once('open', r));

      const startRes = await fetch(`${server.url}/api/v1/demo/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      expect(startRes.status).toBe(200);
      expect(await startRes.json()).toMatchObject({ running: true });

      const statusRes = await fetch(`${server.url}/api/v1/demo/status`);
      expect(await statusRes.json()).toEqual({ running: true });

      const stopRes = await fetch(`${server.url}/api/v1/demo/stop`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      expect(stopRes.status).toBe(200);
      expect(await stopRes.json()).toEqual({ running: false });

      await new Promise((r) => setTimeout(r, 40));
      expect(events).toContain('queue.snapshot');
      expect(events).toContain('request.created');
      expect(events).toContain('demo.status');

      ws.close();
    } finally {
      server.close();
    }
  });
});
