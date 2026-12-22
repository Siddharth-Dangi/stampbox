import { randomUUID } from 'node:crypto';
import { computePayloadHash, timingSafeTokenEqual } from './crypto.js';
import type { StampBoxDatabase } from './db.js';
import type {
  ApprovalEvent,
  ApprovalRequest,
  ApprovalStatus,
  AuditChainVerification,
  AuditLogEntry,
  CreateApprovalInput,
  DecideApprovalInput,
  PayloadVerificationResult,
} from './types.js';

export class EngineError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
  }
}

export class NotFoundError extends EngineError {
  constructor(message: string) {
    super(message, 404);
  }
}

export class ConflictError extends EngineError {
  constructor(message: string) {
    super(message, 409);
  }
}

export class ValidationError extends EngineError {
  constructor(message: string) {
    super(message, 400);
  }
}

export interface ApprovalEngineOptions {
  db: StampBoxDatabase;
  defaultTimeoutSec?: number;
  now?: () => Date;
}

export type ApprovalEventListener = (event: ApprovalEvent) => void;

export const DEFAULT_TIMEOUT_SEC = 180;
export const MAX_TIMEOUT_SEC = 3600;

export class ApprovalEngine {
  private readonly db: StampBoxDatabase;
  private readonly defaultTimeoutSec: number;
  private readonly now: () => Date;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly listeners = new Set<ApprovalEventListener>();
  private closed = false;

  constructor(options: ApprovalEngineOptions) {
    this.db = options.db;
    this.defaultTimeoutSec = options.defaultTimeoutSec ?? DEFAULT_TIMEOUT_SEC;
    this.now = options.now ?? (() => new Date());

    this.recoverPendingRequests();
  }

  public subscribe(listener: ApprovalEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public get listenerCount(): number {
    return this.listeners.size;
  }

  private emit(event: ApprovalEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Listener errors must never disrupt state transitions or fail-closed timers.
      }
    }
  }

  private recoverPendingRequests(): void {
    const pending = this.db.listRequests('PENDING');
    const nowMs = this.now().getTime();

    for (const request of pending) {
      const expiresMs = Date.parse(request.expires_at);
      if (Number.isNaN(expiresMs) || expiresMs <= nowMs) {
        this.expireRequest(request.id, 'Expired on server recovery (fail-closed)');
      } else {
        this.scheduleExpiryTimer(request.id, expiresMs - nowMs);
      }
    }
  }

  private scheduleExpiryTimer(requestId: string, delayMs: number): void {
    this.clearTimer(requestId);
    if (this.closed) {
      return;
    }

    const boundedDelay = Math.max(0, Math.min(delayMs, 2_147_483_647));
    const timer = setTimeout(() => {
      this.timers.delete(requestId);
      if (!this.closed) {
        this.expireRequest(requestId, 'Approval timeout elapsed (fail-closed)');
      }
    }, boundedDelay);

    timer.unref?.();
    this.timers.set(requestId, timer);
  }

  private clearTimer(requestId: string): void {
    const timer = this.timers.get(requestId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(requestId);
    }
  }

  public createRequest(input: CreateApprovalInput): {
    request: ApprovalRequest;
    audit_entry: AuditLogEntry;
  } {
    const timeoutSec = input.timeout_sec ?? this.defaultTimeoutSec;
    if (!Number.isFinite(timeoutSec) || timeoutSec <= 0 || timeoutSec > MAX_TIMEOUT_SEC) {
      throw new ValidationError(`timeout_sec must be between 1 and ${MAX_TIMEOUT_SEC}`);
    }

    const createdAtDate = this.now();
    const expiresAtDate = new Date(createdAtDate.getTime() + timeoutSec * 1000);
    const payloadHash = computePayloadHash(input.action, input.target, input.payload);

    const request: ApprovalRequest = {
      id: `req_${randomUUID()}`,
      agent: input.agent.trim(),
      source: input.source ?? 'REST',
      action: input.action.trim(),
      target: input.target.trim(),
      summary: (input.summary?.trim() || `${input.action.trim()} on ${input.target.trim()}`),
      risk_level: input.risk_level,
      payload: input.payload,
      payload_hash: payloadHash,
      edited_payload: null,
      edited_payload_hash: null,
      status: 'PENDING',
      effective_decision: null,
      reason: null,
      timeout_sec: timeoutSec,
      created_at: createdAtDate.toISOString(),
      expires_at: expiresAtDate.toISOString(),
      decided_at: null,
      decided_by: null,
    };

    const auditEntry = this.db.insertRequestWithAudit(request);
    this.scheduleExpiryTimer(request.id, timeoutSec * 1000);
    this.emit({ type: 'created', request, audit_entry: auditEntry });

    return { request, audit_entry: auditEntry };
  }

  public decideRequest(
    id: string,
    input: DecideApprovalInput
  ): { request: ApprovalRequest; audit_entry: AuditLogEntry } {
    const existing = this.db.getRequestById(id);
    if (!existing) {
      throw new NotFoundError(`Approval request not found: ${id}`);
    }

    if (existing.status !== 'PENDING') {
      throw new ConflictError(
        `Approval request ${id} is already finalized with status ${existing.status}`
      );
    }

    const nowDate = this.now();
    const expiresMs = Date.parse(existing.expires_at);
    if (Number.isNaN(expiresMs) || nowDate.getTime() >= expiresMs) {
      this.expireRequest(id, 'Approval timeout elapsed (fail-closed)');
      throw new ConflictError(
        `Approval request ${id} has expired and was fail-closed to DENIED`
      );
    }

    const hasEditedPayload = input.edited_payload !== undefined;
    const editedPayloadHash = hasEditedPayload
      ? computePayloadHash(existing.action, existing.target, input.edited_payload)
      : null;

    this.clearTimer(id);
    const transitioned = this.db.transitionPendingWithAudit({
      id,
      status: input.decision,
      effectiveDecision: input.decision,
      reason: input.reason?.trim() || null,
      editedPayload: hasEditedPayload ? input.edited_payload : undefined,
      editedPayloadHash,
      decidedAt: nowDate.toISOString(),
      decidedBy: input.decided_by?.trim() || 'human-desk',
    });

    if (!transitioned) {
      const current = this.db.getRequestById(id);
      throw new ConflictError(
        `Approval request ${id} is already finalized with status ${current?.status ?? 'UNKNOWN'}`
      );
    }

    this.emit({
      type: 'decided',
      request: transitioned.request,
      audit_entry: transitioned.auditEntry,
    });

    return { request: transitioned.request, audit_entry: transitioned.auditEntry };
  }

  public expireRequest(
    id: string,
    reason = 'Approval timeout elapsed (fail-closed)'
  ): { request: ApprovalRequest; audit_entry: AuditLogEntry } | null {
    this.clearTimer(id);
    const transitioned = this.db.transitionPendingWithAudit({
      id,
      status: 'EXPIRED',
      effectiveDecision: 'DENIED',
      reason,
      decidedAt: this.now().toISOString(),
      decidedBy: 'system-timeout',
    });

    if (!transitioned) {
      return null;
    }

    this.emit({
      type: 'expired',
      request: transitioned.request,
      audit_entry: transitioned.auditEntry,
    });

    return { request: transitioned.request, audit_entry: transitioned.auditEntry };
  }

  /**
   * Sweep all pending requests that have passed expires_at.
   * Useful for deterministic clock-based tests and periodic hygiene.
   */
  public sweepExpired(): number {
    const nowMs = this.now().getTime();
    let expiredCount = 0;

    for (const request of this.db.listRequests('PENDING')) {
      const expiresMs = Date.parse(request.expires_at);
      if (Number.isNaN(expiresMs) || nowMs >= expiresMs) {
        if (this.expireRequest(request.id)) {
          expiredCount += 1;
        }
      }
    }

    return expiredCount;
  }

  public getRequest(id: string): ApprovalRequest {
    const request = this.db.getRequestById(id);
    if (!request) {
      throw new NotFoundError(`Approval request not found: ${id}`);
    }
    return request;
  }

  /**
   * Wait until the specified approval request transitions out of PENDING,
   * the optional signal aborts, or maxWaitMs elapses.
   * Always cleans up event listeners and timers immediately on completion/abort.
   */
  public async waitForDecision(
    id: string,
    options: { signal?: AbortSignal; maxWaitMs?: number } = {}
  ): Promise<{ request: ApprovalRequest; aborted: boolean; timed_out: boolean }> {
    const initial = this.getRequest(id);
    if (initial.status !== 'PENDING') {
      return { request: initial, aborted: false, timed_out: false };
    }

    const expiresMs = Date.parse(initial.expires_at);
    if (Number.isNaN(expiresMs) || this.now().getTime() >= expiresMs) {
      const expired = this.expireRequest(id);
      return {
        request: expired?.request ?? this.getRequest(id),
        aborted: false,
        timed_out: false,
      };
    }

    if (options.signal?.aborted) {
      return { request: initial, aborted: true, timed_out: false };
    }

    return new Promise((resolve) => {
      let settled = false;
      let timer: NodeJS.Timeout | undefined;

      const unsubscribe = this.subscribe((event) => {
        if (event.request.id === id && event.request.status !== 'PENDING') {
          finish(event.request, false, false);
        }
      });

      const onAbort = () => {
        const current = this.db.getRequestById(id) ?? initial;
        finish(current, true, false);
      };

      const finish = (request: ApprovalRequest, aborted: boolean, timedOut: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        unsubscribe();
        if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }
        if (options.signal) {
          options.signal.removeEventListener('abort', onAbort);
        }
        resolve({ request, aborted, timed_out: timedOut });
      };

      if (options.signal) {
        options.signal.addEventListener('abort', onAbort, { once: true });
      }

      if (options.maxWaitMs !== undefined && Number.isFinite(options.maxWaitMs)) {
        const bounded = Math.max(0, Math.min(options.maxWaitMs, 2_147_483_647));
        timer = setTimeout(() => {
          const current = this.db.getRequestById(id) ?? initial;
          finish(current, false, true);
        }, bounded);
        timer.unref?.();
      }
    });
  }

  public listRequests(status?: ApprovalStatus): ApprovalRequest[] {
    return this.db.listRequests(status);
  }

  /**
   * Argument-bound approval digest verification for downstream tools.
   * Strictly fails closed unless status === APPROVED AND SHA-256 digest matches.
   */
  public verifyApprovedPayload(
    id: string,
    args: { action: string; target: string; payload: unknown }
  ): PayloadVerificationResult {
    const request = this.getRequest(id);
    const expectedHash = request.edited_payload_hash ?? request.payload_hash;
    const actualHash = computePayloadHash(args.action, args.target, args.payload);
    const edited = request.edited_payload_hash !== null;

    if (request.status !== 'APPROVED') {
      return {
        valid: false,
        status: request.status,
        effective_decision: 'DENIED',
        expected_hash: expectedHash,
        actual_hash: actualHash,
        edited,
        reason: `Request status is ${request.status} (treated as DENIED)`,
      };
    }

    const digestMatches = timingSafeTokenEqual(actualHash, expectedHash);
    if (!digestMatches) {
      return {
        valid: false,
        status: request.status,
        effective_decision: 'DENIED',
        expected_hash: expectedHash,
        actual_hash: actualHash,
        edited,
        reason: 'Argument-bound payload hash mismatch: payload was mutated post-approval',
      };
    }

    return {
      valid: true,
      status: request.status,
      effective_decision: 'APPROVED',
      expected_hash: expectedHash,
      actual_hash: actualHash,
      edited,
      reason: request.reason,
    };
  }

  public listAuditLog(): AuditLogEntry[] {
    return this.db.listAuditLog();
  }

  public verifyAuditChain(): AuditChainVerification {
    return this.db.verifyAuditChain();
  }

  public exportAuditCsv(): string {
    return this.db.exportAuditCsv();
  }

  public close(): void {
    this.closed = true;
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.listeners.clear();
  }
}
