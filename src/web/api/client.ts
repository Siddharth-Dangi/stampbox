import type {
  ApprovalRequest,
  AuditChainVerification,
  AuditLogEntry,
  HumanDecision,
  ServerWsMessage,
} from './types';

const SESSION_TOKEN_KEY = 'stampbox.session_token';

/**
 * Security bootstrap:
 * Reads sessionToken strictly from URL fragment (`/#token=<token>`), never query string.
 * Persists into sessionStorage and immediately strips the fragment via history.replaceState.
 */
export function bootstrapSessionToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const rawHash = window.location.hash;
  if (rawHash && rawHash.length > 1) {
    const params = new URLSearchParams(rawHash.slice(1));
    const fragmentToken = params.get('token')?.trim();
    if (fragmentToken) {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, fragmentToken);
      window.history.replaceState(null, '', '/');
      return fragmentToken;
    }
  }

  const stored = window.sessionStorage.getItem(SESSION_TOKEN_KEY)?.trim();
  return stored || null;
}

export function saveSessionToken(token: string): void {
  const trimmed = token.trim();
  if (trimmed) {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, trimmed);
  }
}

export function clearSessionToken(): void {
  window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
}

function authHeaders(token: string, json = false): HeadersInit {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (json) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function fetchRequests(token: string): Promise<ApprovalRequest[]> {
  const res = await fetch('/api/v1/requests', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching requests`);
  }
  const data = (await res.json()) as { requests: ApprovalRequest[] };
  return data.requests;
}

export async function fetchDemoStatus(token: string): Promise<boolean> {
  const res = await fetch('/api/v1/demo/status', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching demo status`);
  }
  const data = (await res.json()) as { running: boolean };
  return data.running;
}

export async function setDemoRunning(token: string, running: boolean): Promise<boolean> {
  const res = await fetch(running ? '/api/v1/demo/start' : '/api/v1/demo/stop', {
    method: 'POST',
    headers: authHeaders(token),
  });
  if (res.status === 401) {
    throw new Error('AUTH_INVALID');
  }
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? `HTTP ${res.status} toggling demo mode`);
  }
  const data = (await res.json()) as { running: boolean };
  return data.running;
}

export async function decideApproval(
  token: string,
  requestId: string,
  input: {
    decision: HumanDecision;
    reason?: string;
    edited_payload?: unknown;
  }
): Promise<{ request: ApprovalRequest; audit_entry: AuditLogEntry }> {
  const res = await fetch(`/api/v1/requests/${encodeURIComponent(requestId)}/decide`, {
    method: 'POST',
    headers: authHeaders(token, true),
    body: JSON.stringify(input),
  });
  if (res.status === 401) {
    throw new Error('AUTH_INVALID');
  }
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? `HTTP ${res.status} deciding request`);
  }
  return (await res.json()) as { request: ApprovalRequest; audit_entry: AuditLogEntry };
}

export async function fetchAuditLog(token: string): Promise<AuditLogEntry[]> {
  const res = await fetch('/api/v1/audit', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading audit log`);
  }
  const data = (await res.json()) as { entries: AuditLogEntry[] };
  return data.entries;
}

export async function fetchAuditCsv(token: string): Promise<string> {
  const res = await fetch('/api/v1/audit?format=csv', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} exporting CSV`);
  }
  return res.text();
}

export async function verifyAuditChain(token: string): Promise<AuditChainVerification> {
  const res = await fetch('/api/v1/audit/verify', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} verifying audit chain`);
  }
  return (await res.json()) as AuditChainVerification;
}

export interface WsConnectionHandlers {
  onMessage: (message: ServerWsMessage) => void;
  onStatus: (status: 'connecting' | 'live' | 'offline' | 'auth_error') => void;
}

export function connectStampBoxWs(token: string, handlers: WsConnectionHandlers): () => void {
  let closed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) {
      return;
    }
    handlers.onStatus('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/v1/ws?token=${encodeURIComponent(token)}`;
    socket = new WebSocket(wsUrl);

    socket.addEventListener('open', () => {
      if (!closed) {
        handlers.onStatus('live');
      }
    });

    socket.addEventListener('message', (event) => {
      if (closed) {
        return;
      }
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        handlers.onMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    });

    socket.addEventListener('close', (event) => {
      if (closed) {
        return;
      }
      // 1006 on initial handshake before open can indicate 401/403 rejection.
      handlers.onStatus(event.code === 1008 ? 'auth_error' : 'offline');
      reconnectTimer = window.setTimeout(connect, 2000);
    });

    socket.addEventListener('error', () => {
      if (!closed) {
        handlers.onStatus('offline');
      }
    });
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      socket.close();
    }
  };
}
