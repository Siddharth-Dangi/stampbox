export type RiskLevel = 'LOW' | 'MEDIUM' | 'CRITICAL';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED';
export type HumanDecision = 'APPROVED' | 'DENIED';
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
  effective_decision: HumanDecision | null;
  reason: string | null;
  timeout_sec: number;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

export interface AuditLogEntry {
  id: number;
  prev_hash: string;
  row_hash: string;
  timestamp: string;
  request_id: string;
  decision: ApprovalStatus;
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

export type ServerWsMessage =
  | {
      type: 'queue.snapshot';
      requests: ApprovalRequest[];
      demo_running: boolean;
      timestamp: string;
    }
  | {
      type: 'request.created' | 'request.decided' | 'request.expired';
      request: ApprovalRequest;
      audit_entry: AuditLogEntry;
      timestamp: string;
    }
  | {
      type: 'demo.status';
      running: boolean;
      timestamp: string;
    };
