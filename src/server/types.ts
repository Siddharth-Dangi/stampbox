export type RiskLevel = 'LOW' | 'MEDIUM' | 'CRITICAL';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED';

export type HumanDecision = 'APPROVED' | 'DENIED';

/**
 * Effective decision exposed to downstream agents and tools.
 * Fail-closed guarantee: EXPIRED is strictly treated as DENIED.
 */
export type EffectiveDecision = 'APPROVED' | 'DENIED';

export type AuditEventDecision = 'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED';

export type IntegrationSource = 'MCP' | 'HOOK' | 'REST' | 'DEMO';

export interface ApprovalRequest {
  id: string;
  agent: string;
  source: IntegrationSource;
  action: string;
  target: string;
  summary: string;
  risk_level: RiskLevel;
  payload: unknown;
  payload_hash: string;
  edited_payload: unknown | null;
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

export interface CreateApprovalInput {
  agent: string;
  source?: IntegrationSource;
  action: string;
  target: string;
  summary?: string;
  risk_level: RiskLevel;
  payload: unknown;
  timeout_sec?: number;
}

export interface DecideApprovalInput {
  decision: HumanDecision;
  reason?: string;
  edited_payload?: unknown;
  decided_by?: string;
}

export interface AuditLogEntry {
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

export interface AuditChainVerification {
  valid: boolean;
  count: number;
  head_hash: string | null;
  broken_at_id: number | null;
  error: string | null;
}

export interface PayloadVerificationResult {
  valid: boolean;
  status: ApprovalStatus;
  effective_decision: EffectiveDecision;
  expected_hash: string;
  actual_hash: string;
  edited: boolean;
  reason: string | null;
}

export type ApprovalEventType = 'created' | 'decided' | 'expired';

export interface ApprovalEvent {
  type: ApprovalEventType;
  request: ApprovalRequest;
  audit_entry: AuditLogEntry;
}

export interface StampBoxServerOptions {
  /** Bind host. Defaults strictly to 127.0.0.1. Non-loopback requires lan: true. */
  host?: string;
  /** Port to listen on. Defaults to 4242. Pass 0 for ephemeral port in tests. */
  port?: number;
  /** Explicit opt-in to bind non-loopback interfaces (e.g. 0.0.0.0). */
  lan?: boolean;
  /** Path to SQLite database file, or ':memory:'. */
  dbPath?: string;
  /** Default fail-closed timeout in seconds for pending requests (default 180). */
  defaultTimeoutSec?: number;
  /**
   * High-entropy human UI session bearer token required for decision endpoints.
   * Auto-generated with 256 bits of CSPRNG entropy if omitted.
   */
  sessionToken?: string;
  /**
   * Optional separate agent submission token.
   * Separation of duties: this token is explicitly REJECTED on decision endpoints.
   */
  agentToken?: string;
  /** Additional explicitly trusted Origin values (exact origin match). */
  allowedOrigins?: string[];
  /** Auto-start the zero-config demo simulator on boot. */
  demo?: boolean;
  /** Optional override for demo simulator min spacing in ms (default 6000). */
  demoMinIntervalMs?: number;
  /** Optional override for demo simulator max spacing in ms (default 12000). */
  demoMaxIntervalMs?: number;
  /** Custom clock for deterministic testing. */
  now?: () => Date;
}
