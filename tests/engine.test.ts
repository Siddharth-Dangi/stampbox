import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GENESIS_HASH } from '../src/server/crypto.js';
import { StampBoxDatabase } from '../src/server/db.js';
import { ApprovalEngine, ConflictError, NotFoundError } from '../src/server/engine.js';

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stampbox-test-'));
  tempDirs.push(dir);
  return join(dir, 'stampbox.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('ApprovalEngine & tamper-evident SQLite ledger', () => {
  it('handles approve lifecycle and prevents double-stamping', () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });
    const events: string[] = [];
    engine.subscribe((e) => events.push(`${e.type}:${e.request.status}`));

    try {
      const created = engine.createRequest({
        agent: 'claude-code',
        source: 'HOOK',
        action: 'bash.exec',
        target: 'repo/main',
        risk_level: 'CRITICAL',
        payload: { cmd: 'git push --force origin main' },
      });

      expect(created.request.status).toBe('PENDING');
      expect(created.request.effective_decision).toBeNull();
      expect(created.audit_entry.prev_hash).toBe(GENESIS_HASH);

      const decided = engine.decideRequest(created.request.id, {
        decision: 'APPROVED',
        reason: 'Reviewed rebase diff',
        decided_by: 'alice',
      });

      expect(decided.request.status).toBe('APPROVED');
      expect(decided.request.effective_decision).toBe('APPROVED');
      expect(decided.audit_entry.prev_hash).toBe(created.audit_entry.row_hash);
      expect(events).toEqual(['created:PENDING', 'decided:APPROVED']);

      // Double-stamping must fail with ConflictError.
      expect(() =>
        engine.decideRequest(created.request.id, { decision: 'DENIED' })
      ).toThrow(ConflictError);

      expect(engine.verifyAuditChain()).toMatchObject({
        valid: true,
        count: 2,
        head_hash: decided.audit_entry.row_hash,
        broken_at_id: null,
      });
    } finally {
      engine.close();
      db.close();
    }
  });

  it('rejects post-stamp argument tampering and fails closed for non-approved states', () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });

    try {
      const { request } = engine.createRequest({
        agent: 'stripe-agent',
        action: 'refund.create',
        target: 'ch_123',
        risk_level: 'CRITICAL',
        payload: { amount_cents: 2500, currency: 'usd' },
      });

      // Pending request must fail closed on verify.
      const pendingCheck = engine.verifyApprovedPayload(request.id, {
        action: 'refund.create',
        target: 'ch_123',
        payload: { amount_cents: 2500, currency: 'usd' },
      });
      expect(pendingCheck.valid).toBe(false);
      expect(pendingCheck.effective_decision).toBe('DENIED');

      engine.decideRequest(request.id, { decision: 'APPROVED' });

      // Key reordering must still verify cleanly.
      const validCheck = engine.verifyApprovedPayload(request.id, {
        action: 'refund.create',
        target: 'ch_123',
        payload: { currency: 'usd', amount_cents: 2500 },
      });
      expect(validCheck.valid).toBe(true);
      expect(validCheck.effective_decision).toBe('APPROVED');

      // Any mutation to payload, target, or action MUST be rejected.
      const tamperedPayload = engine.verifyApprovedPayload(request.id, {
        action: 'refund.create',
        target: 'ch_123',
        payload: { amount_cents: 250000, currency: 'usd' },
      });
      expect(tamperedPayload.valid).toBe(false);
      expect(tamperedPayload.effective_decision).toBe('DENIED');

      const tamperedTarget = engine.verifyApprovedPayload(request.id, {
        action: 'refund.create',
        target: 'ch_999',
        payload: { amount_cents: 2500, currency: 'usd' },
      });
      expect(tamperedTarget.valid).toBe(false);
      expect(tamperedTarget.effective_decision).toBe('DENIED');

      const tamperedAction = engine.verifyApprovedPayload(request.id, {
        action: 'charge.create',
        target: 'ch_123',
        payload: { amount_cents: 2500, currency: 'usd' },
      });
      expect(tamperedAction.valid).toBe(false);
      expect(tamperedAction.effective_decision).toBe('DENIED');
    } finally {
      engine.close();
      db.close();
    }
  });

  it('binds edited_payload hash when human edits arguments before approving', () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });

    try {
      const { request } = engine.createRequest({
        agent: 'mail-agent',
        action: 'email.send',
        target: 'investors@example.com',
        risk_level: 'MEDIUM',
        payload: { subject: 'Draft', body: 'Ship ASAP' },
      });

      const decided = engine.decideRequest(request.id, {
        decision: 'APPROVED',
        edited_payload: { subject: 'Q4 Update', body: 'On track' },
      });

      expect(decided.request.edited_payload_hash).not.toBeNull();
      expect(decided.request.edited_payload_hash).not.toBe(request.payload_hash);

      // Original unedited payload is now rejected; edited payload is accepted.
      expect(
        engine.verifyApprovedPayload(request.id, {
          action: 'email.send',
          target: 'investors@example.com',
          payload: { subject: 'Draft', body: 'Ship ASAP' },
        }).valid
      ).toBe(false);

      const ok = engine.verifyApprovedPayload(request.id, {
        action: 'email.send',
        target: 'investors@example.com',
        payload: { body: 'On track', subject: 'Q4 Update' },
      });
      expect(ok.valid).toBe(true);
      expect(ok.edited).toBe(true);
      expect(engine.verifyAuditChain().valid).toBe(true);
    } finally {
      engine.close();
      db.close();
    }
  });

  it('fails closed on timeout expiry and refuses late approval', () => {
    let clockMs = Date.parse('2026-12-22T14:00:00.000Z');
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({
      db,
      now: () => new Date(clockMs),
    });

    try {
      const { request } = engine.createRequest({
        agent: 'deploy-bot',
        action: 'prod.deploy',
        target: 'api-prod',
        risk_level: 'CRITICAL',
        payload: { version: 'v2.4.0' },
        timeout_sec: 30,
      });

      // Advance past deadline without timer firing.
      clockMs += 31_000;

      expect(() =>
        engine.decideRequest(request.id, { decision: 'APPROVED' })
      ).toThrow(ConflictError);

      const expired = engine.getRequest(request.id);
      expect(expired.status).toBe('EXPIRED');
      expect(expired.effective_decision).toBe('DENIED');

      const verify = engine.verifyApprovedPayload(request.id, {
        action: 'prod.deploy',
        target: 'api-prod',
        payload: { version: 'v2.4.0' },
      });
      expect(verify.valid).toBe(false);
      expect(verify.effective_decision).toBe('DENIED');
      expect(engine.verifyAuditChain().valid).toBe(true);
    } finally {
      engine.close();
      db.close();
    }
  });

  it('recovers stale PENDING requests as EXPIRED -> DENIED across server restarts', () => {
    const dbPath = createTempDbPath();
    let clockMs = Date.parse('2026-12-22T14:00:00.000Z');

    const db1 = new StampBoxDatabase(dbPath);
    const engine1 = new ApprovalEngine({ db: db1, now: () => new Date(clockMs) });
    const { request } = engine1.createRequest({
      agent: 'db-migrator',
      action: 'sql.drop_table',
      target: 'prod.legacy_logs',
      risk_level: 'CRITICAL',
      payload: { sql: 'DROP TABLE legacy_logs;' },
      timeout_sec: 15,
    });
    engine1.close();
    db1.close();

    // Simulate process restart after timeout elapsed.
    clockMs += 20_000;
    const db2 = new StampBoxDatabase(dbPath);
    const engine2 = new ApprovalEngine({ db: db2, now: () => new Date(clockMs) });
    try {
      const recovered = engine2.getRequest(request.id);
      expect(recovered.status).toBe('EXPIRED');
      expect(recovered.effective_decision).toBe('DENIED');
      expect(engine2.verifyAuditChain().valid).toBe(true);
    } finally {
      engine2.close();
      db2.close();
    }
  });

  it('enforces append-only SQLite triggers and detects direct tampering in verifyAuditChain', () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });

    try {
      const { request } = engine.createRequest({
        agent: 'agent-a',
        action: 'file.delete',
        target: '/tmp/important',
        risk_level: 'CRITICAL',
        payload: { recursive: true },
      });
      engine.decideRequest(request.id, { decision: 'DENIED', reason: 'Nope' });

      // SQLite triggers must block direct UPDATE and DELETE.
      expect(() =>
        db.sqlite.exec("UPDATE audit_log SET decision = 'APPROVED' WHERE id = 2;")
      ).toThrow(/append-only/i);
      expect(() => db.sqlite.exec('DELETE FROM audit_log WHERE id = 1;')).toThrow(
        /append-only/i
      );

      // Even if an attacker drops the trigger and rewrites history, hash chain catches it.
      db.sqlite.exec('DROP TRIGGER audit_log_no_update;');
      db.sqlite.exec("UPDATE audit_log SET decision = 'APPROVED' WHERE id = 2;");

      const check = engine.verifyAuditChain();
      expect(check.valid).toBe(false);
      expect(check.broken_at_id).toBe(2);
    } finally {
      engine.close();
      db.close();
    }
  });

  it('neutralizes CSV formula injection in audit exports and throws NotFoundError for unknown IDs', () => {
    const db = new StampBoxDatabase(':memory:');
    const engine = new ApprovalEngine({ db });

    try {
      const { request } = engine.createRequest({
        agent: '=SUM(1,2)',
        action: 'shell.run',
        target: 'local',
        risk_level: 'LOW',
        payload: { cmd: 'echo ok' },
      });
      engine.decideRequest(request.id, { decision: 'DENIED', reason: '+cmd|calc' });

      const csv = engine.exportAuditCsv();
      expect(csv).toContain("'=SUM(1,2)");
      expect(csv).toContain("'+cmd|calc");
      expect(() => engine.getRequest('req_missing')).toThrow(NotFoundError);
    } finally {
      engine.close();
      db.close();
    }
  });
});
