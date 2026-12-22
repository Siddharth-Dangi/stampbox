import { DatabaseSync } from 'node:sqlite';
import {
  GENESIS_HASH,
  canonicalJson,
  computeAuditRowHash,
} from './crypto.js';
import type {
  ApprovalRequest,
  ApprovalStatus,
  AuditChainVerification,
  AuditEventDecision,
  AuditLogEntry,
  EffectiveDecision,
  IntegrationSource,
  RiskLevel,
} from './types.js';

interface ApprovalRequestRow {
  id: string;
  agent: string;
  source: IntegrationSource;
  action: string;
  target: string;
  summary: string;
  risk_level: RiskLevel;
  payload_json: string;
  payload_hash: string;
  edited_payload_json: string | null;
  edited_payload_hash: string | null;
  status: ApprovalStatus;
  effective_decision: EffectiveDecision | null;
  reason: string | null;
  timeout_sec: number;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

interface AuditLogRow {
  id: number;
  prev_hash: string;
  row_hash: string;
  timestamp: string;
  request_id: string;
  decision: AuditEventDecision;
  payload_hash: string;
  reason: string | null;
  actor: string | null;
}

function rowToApprovalRequest(row: ApprovalRequestRow): ApprovalRequest {
  return {
    id: row.id,
    agent: row.agent,
    source: row.source,
    action: row.action,
    target: row.target,
    summary: row.summary,
    risk_level: row.risk_level,
    payload: JSON.parse(row.payload_json) as unknown,
    payload_hash: row.payload_hash,
    edited_payload:
      row.edited_payload_json !== null
        ? (JSON.parse(row.edited_payload_json) as unknown)
        : null,
    edited_payload_hash: row.edited_payload_hash,
    status: row.status,
    effective_decision: row.effective_decision,
    reason: row.reason,
    timeout_sec: row.timeout_sec,
    created_at: row.created_at,
    expires_at: row.expires_at,
    decided_at: row.decided_at,
    decided_by: row.decided_by,
  };
}

function rowToAuditLogEntry(row: AuditLogRow): AuditLogEntry {
  return {
    id: row.id,
    prev_hash: row.prev_hash,
    row_hash: row.row_hash,
    timestamp: row.timestamp,
    request_id: row.request_id,
    decision: row.decision,
    payload_hash: row.payload_hash,
    reason: row.reason,
    actor: row.actor,
  };
}

/**
 * Neutralize spreadsheet formula injection when exporting CSV.
 */
function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export class StampBoxDatabase {
  public readonly sqlite: DatabaseSync;

  constructor(dbPath = ':memory:') {
    this.sqlite = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.sqlite.exec('PRAGMA journal_mode = WAL;');
    }
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private runInTransaction<T>(fn: () => T): T {
    this.sqlite.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.sqlite.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        this.sqlite.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if transaction is already closed.
      }
      throw error;
    }
  }

  private initSchema(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS approval_requests (
        id TEXT PRIMARY KEY,
        agent TEXT NOT NULL,
        source TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        summary TEXT NOT NULL,
        risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW', 'MEDIUM', 'CRITICAL')),
        payload_json TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        edited_payload_json TEXT,
        edited_payload_hash TEXT,
        status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED')),
        effective_decision TEXT CHECK (effective_decision IN ('APPROVED', 'DENIED') OR effective_decision IS NULL),
        reason TEXT,
        timeout_sec INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        decided_at TEXT,
        decided_by TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_approval_requests_status_created
        ON approval_requests(status, created_at);

      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prev_hash TEXT NOT NULL,
        row_hash TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        request_id TEXT NOT NULL,
        decision TEXT NOT NULL CHECK (decision IN ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED')),
        payload_hash TEXT NOT NULL,
        reason TEXT,
        actor TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_audit_log_request_id
        ON audit_log(request_id);

      CREATE TRIGGER IF NOT EXISTS audit_log_no_update
      BEFORE UPDATE ON audit_log
      BEGIN
        SELECT RAISE(ABORT, 'audit_log is append-only and cannot be updated');
      END;

      CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
      BEFORE DELETE ON audit_log
      BEGIN
        SELECT RAISE(ABORT, 'audit_log is append-only and cannot be deleted');
      END;
    `);
  }

  private appendAuditEntryUnsafe(params: {
    timestamp: string;
    requestId: string;
    decision: AuditEventDecision;
    payloadHash: string;
    reason: string | null;
    actor: string | null;
  }): AuditLogEntry {
    const latest = this.sqlite
      .prepare('SELECT row_hash FROM audit_log ORDER BY id DESC LIMIT 1')
      .get() as { row_hash: string } | undefined;

    const prevHash = latest?.row_hash ?? GENESIS_HASH;
    const rowHash = computeAuditRowHash({
      prevHash,
      timestamp: params.timestamp,
      requestId: params.requestId,
      decision: params.decision,
      payloadHash: params.payloadHash,
    });

    const result = this.sqlite
      .prepare(
        `INSERT INTO audit_log (prev_hash, row_hash, timestamp, request_id, decision, payload_hash, reason, actor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        prevHash,
        rowHash,
        params.timestamp,
        params.requestId,
        params.decision,
        params.payloadHash,
        params.reason,
        params.actor
      );

    return {
      id: Number(result.lastInsertRowid),
      prev_hash: prevHash,
      row_hash: rowHash,
      timestamp: params.timestamp,
      request_id: params.requestId,
      decision: params.decision,
      payload_hash: params.payloadHash,
      reason: params.reason,
      actor: params.actor,
    };
  }

  public insertRequestWithAudit(request: ApprovalRequest): AuditLogEntry {
    return this.runInTransaction((): AuditLogEntry => {
      this.sqlite
        .prepare(
          `INSERT INTO approval_requests (
            id, agent, source, action, target, summary, risk_level,
            payload_json, payload_hash, edited_payload_json, edited_payload_hash,
            status, effective_decision, reason, timeout_sec,
            created_at, expires_at, decided_at, decided_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          request.id,
          request.agent,
          request.source,
          request.action,
          request.target,
          request.summary,
          request.risk_level,
          canonicalJson(request.payload),
          request.payload_hash,
          request.edited_payload !== null ? canonicalJson(request.edited_payload) : null,
          request.edited_payload_hash,
          request.status,
          request.effective_decision,
          request.reason,
          request.timeout_sec,
          request.created_at,
          request.expires_at,
          request.decided_at,
          request.decided_by
        );

      return this.appendAuditEntryUnsafe({
        timestamp: request.created_at,
        requestId: request.id,
        decision: 'PENDING',
        payloadHash: request.payload_hash,
        reason: null,
        actor: request.agent,
      });
    });
  }

  public transitionPendingWithAudit(params: {
    id: string;
    status: Exclude<ApprovalStatus, 'PENDING'>;
    effectiveDecision: EffectiveDecision;
    reason: string | null;
    editedPayload?: unknown;
    editedPayloadHash?: string | null;
    decidedAt: string;
    decidedBy: string | null;
  }): { request: ApprovalRequest; auditEntry: AuditLogEntry } | null {
    return this.runInTransaction(
      (): { request: ApprovalRequest; auditEntry: AuditLogEntry } | null => {
        const hasEditedPayload = params.editedPayload !== undefined;
        const editedJson = hasEditedPayload ? canonicalJson(params.editedPayload) : null;
        const editedHash = hasEditedPayload ? (params.editedPayloadHash ?? null) : null;

        const updateResult = this.sqlite
          .prepare(
            `UPDATE approval_requests
             SET status = ?,
                 effective_decision = ?,
                 reason = ?,
                 edited_payload_json = COALESCE(?, edited_payload_json),
                 edited_payload_hash = COALESCE(?, edited_payload_hash),
                 decided_at = ?,
                 decided_by = ?
             WHERE id = ? AND status = 'PENDING'`
          )
          .run(
            params.status,
            params.effectiveDecision,
            params.reason,
            editedJson,
            editedHash,
            params.decidedAt,
            params.decidedBy,
            params.id
          );

        if (Number(updateResult.changes) !== 1) {
          return null;
        }

        const updatedRow = this.sqlite
          .prepare('SELECT * FROM approval_requests WHERE id = ?')
          .get(params.id) as ApprovalRequestRow | undefined;

        if (!updatedRow) {
          throw new Error(`Failed to reload request ${params.id} after update`);
        }

        const request = rowToApprovalRequest(updatedRow);
        const auditEntry = this.appendAuditEntryUnsafe({
          timestamp: params.decidedAt,
          requestId: request.id,
          decision: params.status,
          payloadHash: request.edited_payload_hash ?? request.payload_hash,
          reason: params.reason,
          actor: params.decidedBy,
        });

        return { request, auditEntry };
      }
    );
  }

  public getRequestById(id: string): ApprovalRequest | null {
    const row = this.sqlite
      .prepare('SELECT * FROM approval_requests WHERE id = ?')
      .get(id) as unknown as ApprovalRequestRow | undefined;
    return row ? rowToApprovalRequest(row) : null;
  }

  public listRequests(status?: ApprovalStatus): ApprovalRequest[] {
    const rows = status
      ? (this.sqlite
          .prepare(
            'SELECT * FROM approval_requests WHERE status = ? ORDER BY created_at ASC, id ASC'
          )
          .all(status) as unknown as ApprovalRequestRow[])
      : (this.sqlite
          .prepare('SELECT * FROM approval_requests ORDER BY created_at DESC, id ASC')
          .all() as unknown as ApprovalRequestRow[]);
    return rows.map(rowToApprovalRequest);
  }

  public listAuditLog(): AuditLogEntry[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM audit_log ORDER BY id ASC')
      .all() as unknown as AuditLogRow[];
    return rows.map(rowToAuditLogEntry);
  }

  public verifyAuditChain(): AuditChainVerification {
    const rows = this.sqlite
      .prepare('SELECT * FROM audit_log ORDER BY id ASC')
      .all() as unknown as AuditLogRow[];

    let expectedPrevHash = GENESIS_HASH;
    for (const row of rows) {
      if (row.prev_hash !== expectedPrevHash) {
        return {
          valid: false,
          count: rows.length,
          head_hash: rows.length > 0 ? rows[rows.length - 1]!.row_hash : null,
          broken_at_id: row.id,
          error: `prev_hash mismatch at audit_log row ${row.id}`,
        };
      }

      const recomputed = computeAuditRowHash({
        prevHash: row.prev_hash,
        timestamp: row.timestamp,
        requestId: row.request_id,
        decision: row.decision,
        payloadHash: row.payload_hash,
      });

      if (row.row_hash !== recomputed) {
        return {
          valid: false,
          count: rows.length,
          head_hash: rows.length > 0 ? rows[rows.length - 1]!.row_hash : null,
          broken_at_id: row.id,
          error: `row_hash mismatch at audit_log row ${row.id}`,
        };
      }

      expectedPrevHash = row.row_hash;
    }

    return {
      valid: true,
      count: rows.length,
      head_hash: rows.length > 0 ? expectedPrevHash : null,
      broken_at_id: null,
      error: null,
    };
  }

  public exportAuditCsv(): string {
    const header = [
      'id',
      'timestamp',
      'request_id',
      'decision',
      'actor',
      'reason',
      'payload_hash',
      'prev_hash',
      'row_hash',
    ].join(',');

    const entries = this.listAuditLog();
    const lines = entries.map((entry) =>
      [
        entry.id,
        entry.timestamp,
        entry.request_id,
        entry.decision,
        entry.actor,
        entry.reason,
        entry.payload_hash,
        entry.prev_hash,
        entry.row_hash,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    return [header, ...lines].join('\n');
  }

  public close(): void {
    this.sqlite.close();
  }
}
