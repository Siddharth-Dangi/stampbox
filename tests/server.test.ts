import { describe, expect, it } from 'vitest';
import {
  createStampBoxApp,
  isAllowedOrigin,
  isLoopbackHost,
  startStampBoxServer,
} from '../src/server/index.js';

describe('StampBox HTTP server & security controls', () => {
  it('validates loopback hosts and rejects unsafe Origin values', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('0.0.0.0')).toBe(false);
    expect(isLoopbackHost('192.168.1.50')).toBe(false);

    expect(isAllowedOrigin(undefined)).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:4242')).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true);
    expect(isAllowedOrigin('http://[::1]:4242')).toBe(true);

    expect(isAllowedOrigin('null')).toBe(false);
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
    expect(isAllowedOrigin('http://127.0.0.1.evil.com:4242')).toBe(false);
    expect(isAllowedOrigin('http://localhost.attacker.io')).toBe(false);
    expect(isAllowedOrigin('http://user:pass@127.0.0.1:4242')).toBe(false);
    expect(isAllowedOrigin('file:///etc/passwd')).toBe(false);
  });

  it('refuses non-loopback bind without --lan and enforces token entropy and separation of duties', () => {
    expect(() => createStampBoxApp({ host: '0.0.0.0' })).toThrow(/--lan/);
    expect(() =>
      createStampBoxApp({ host: '0.0.0.0', lan: true, sessionToken: 'too-short' })
    ).toThrow(/high-entropy/);
    expect(() =>
      createStampBoxApp({
        sessionToken: 'same-token-value-1234567890',
        agentToken: 'same-token-value-1234567890',
      })
    ).toThrow(/Separation of duties/);
  });

  it('rejects cross-origin requests on all /api/* routes with 403 and sets security headers', async () => {
    const ctx = createStampBoxApp();
    try {
      const blocked = await ctx.app.request('/api/v1/requests', {
        method: 'GET',
        headers: { Origin: 'https://attacker.example' },
      });
      expect(blocked.status).toBe(403);
      expect(blocked.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(blocked.headers.get('X-Frame-Options')).toBe('DENY');

      const nullOrigin = await ctx.app.request('/api/v1/requests', {
        method: 'POST',
        headers: { Origin: 'null', 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(nullOrigin.status).toBe(403);

      const allowed = await ctx.app.request('/api/v1/health', {
        headers: { Origin: 'http://127.0.0.1:4242' },
      });
      expect(allowed.status).toBe(200);

      const rebind = await ctx.app.request('/api/v1/audit', {
        headers: { Host: 'rebind.attacker.example:4242' },
      });
      expect(rebind.status).toBe(403);
    } finally {
      ctx.close();
    }
  });

  it('enforces separation of duties between agent submission token and human decision token', async () => {
    const agentToken = 'agent-token-0123456789abcdef0123456789';
    const sessionToken = 'human-session-fedcba9876543210fedcba9876';
    const ctx = createStampBoxApp({ agentToken, sessionToken });

    try {
      // Missing token rejected on submission when agentToken is configured.
      const unauthCreate = await ctx.app.request('/api/v1/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent: 'codex',
          action: 'git.push',
          target: 'origin/main',
          risk_level: 'CRITICAL',
          payload: { force: true },
        }),
      });
      expect(unauthCreate.status).toBe(401);

      // Agent token succeeds on submission.
      const createdRes = await ctx.app.request('/api/v1/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${agentToken}`,
        },
        body: JSON.stringify({
          agent: 'codex',
          action: 'git.push',
          target: 'origin/main',
          risk_level: 'CRITICAL',
          payload: { force: true },
        }),
      });
      expect(createdRes.status).toBe(201);
      const { request } = (await createdRes.json()) as { request: { id: string } };

      // Missing token rejected on decide.
      const noTokenDecide = await ctx.app.request(`/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'APPROVED' }),
      });
      expect(noTokenDecide.status).toBe(401);

      // Agent token MUST be rejected with 403 on decide (separation of duties).
      const agentDecide = await ctx.app.request(`/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${agentToken}`,
        },
        body: JSON.stringify({ decision: 'APPROVED' }),
      });
      expect(agentDecide.status).toBe(403);

      // Wrong token rejected with 401 on decide.
      const wrongDecide = await ctx.app.request(`/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer totally-wrong-token',
        },
        body: JSON.stringify({ decision: 'APPROVED' }),
      });
      expect(wrongDecide.status).toBe(401);

      // Human UI session token succeeds.
      const humanDecide = await ctx.app.request(`/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ decision: 'APPROVED', reason: 'Verified branch' }),
      });
      expect(humanDecide.status).toBe(200);
    } finally {
      ctx.close();
    }
  });

  it('requires bearer token on all API routes (except /health) in explicit --lan mode', async () => {
    const ctx = createStampBoxApp({ host: '0.0.0.0', lan: true });
    try {
      const health = await ctx.app.request('/api/v1/health');
      expect(health.status).toBe(200);
      const body = (await health.json()) as { mode: string };
      expect(body.mode).toBe('lan');

      const unauthList = await ctx.app.request('/api/v1/requests');
      expect(unauthList.status).toBe(401);

      const authList = await ctx.app.request('/api/v1/requests', {
        headers: { Authorization: `Bearer ${ctx.sessionToken}` },
      });
      expect(authList.status).toBe(200);
    } finally {
      ctx.close();
    }
  });

  it('serves end-to-end REST flow over real 127.0.0.1 HTTP socket', async () => {
    const server = await startStampBoxServer({ host: '127.0.0.1', port: 0 });
    try {
      const createRes = await fetch(`${server.url}/api/v1/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent: 'mail-agent',
          source: 'REST',
          action: 'email.send',
          target: 'board@acme.dev',
          risk_level: 'MEDIUM',
          payload: { subject: 'Metrics', attach: ['q4.pdf'] },
        }),
      });
      expect(createRes.status).toBe(201);
      const { request } = (await createRes.json()) as {
        request: { id: string; payload_hash: string };
      };

      const decideRes = await fetch(`${server.url}/api/v1/requests/${request.id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${server.sessionToken}`,
        },
        body: JSON.stringify({ decision: 'APPROVED', reason: 'Looks good' }),
      });
      expect(decideRes.status).toBe(200);

      // Matching payload verifies cleanly.
      const verifyOk = await fetch(`${server.url}/api/v1/requests/${request.id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'email.send',
          target: 'board@acme.dev',
          payload: { attach: ['q4.pdf'], subject: 'Metrics' },
        }),
      });
      expect(verifyOk.status).toBe(200);
      expect(await verifyOk.json()).toMatchObject({
        valid: true,
        effective_decision: 'APPROVED',
        expected_hash: request.payload_hash,
      });

      // Audit chain + CSV export.
      const chainRes = await fetch(`${server.url}/api/v1/audit/verify`);
      expect(chainRes.status).toBe(200);
      expect(await chainRes.json()).toMatchObject({ valid: true, count: 2 });

      const csvRes = await fetch(`${server.url}/api/v1/audit?format=csv`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('Content-Type')).toContain('text/csv');
      expect(await csvRes.text()).toContain(request.id);

      // Malformed JSON returns 400 without stack trace.
      const badJson = await fetch(`${server.url}/api/v1/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-json',
      });
      expect(badJson.status).toBe(400);
      const errBody = await badJson.text();
      expect(errBody).not.toContain('at ');
    } finally {
      server.close();
    }
  });
});
