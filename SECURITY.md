# Security Policy

StampBox is a local-first Human-in-the-Loop (HITL) approval desk designed to **gate high-consequence autonomous AI agent actions** without introducing new remote attack surfaces.

## Security Architecture

1. **Loopback-Only by Default**
   - StampBox binds strictly to `127.0.0.1:4242` by default and refuses non-loopback binds (e.g., `0.0.0.0`) unless the user explicitly passes `--lan`.
   - `--lan` mode requires a high-entropy bearer token (`>= 24` characters) and enforces bearer authentication across all `/api/*` routes (except `/api/v1/health`).

2. **Origin, CSRF & DNS-Rebinding Protection**
   - Every `/api/*` request and raw Node HTTP `upgrade` WebSocket handshake enforces:
     - Loopback `Host` header validation (`isAllowedHostHeader`) in loopback mode to defend against DNS rebinding on local `GET` endpoints.
     - Strict `Origin` validation (`isAllowedOrigin`) allowing only exact loopback origins or explicitly configured `allowedOrigins`; rejects `Origin: null`, credentialed URLs, and deceptive subdomains (e.g. `127.0.0.1.evil.com`).
   - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`) are applied across HTTP responses.

3. **Session Token Hygiene & Separation of Duties**
   - The human UI receives its session token via URL fragment (`/#token=<sessionToken>`), never query string. On load, the UI moves it into `sessionStorage` and clears the URL with `history.replaceState(null, '', '/')`.
   - When `agentToken` is configured, it must be distinct from `sessionToken`. Agent submission tokens are strictly rejected with `403 Forbidden` on `/api/v1/requests/:id/decide`, `/api/v1/demo/start|stop`, and `WS /api/v1/ws`.
   - All token and digest comparisons use constant-time `timingSafeEqual` over SHA-256 digests.

4. **Argument-Bound Approval Digest**
   - Every request computes `payload_hash = SHA-256(canonical_json({ action, target, payload }))` on creation.
   - If a human edits arguments before approving, `edited_payload_hash` is computed and bound into the audit row.
   - Downstream tools can call `POST /api/v1/requests/:id/verify` to prove the executed arguments match what was actually stamped.

5. **Fail-Closed Timeouts & Bridges**
   - Pending requests have a visible countdown timer (default `180s`). Unanswered requests transition strictly to `EXPIRED` → treated as `DENIED` (including across server restarts).
   - Both `stampbox mcp` and `stampbox hook-bridge` strictly fail closed (`DENIED` / `deny`) if StampBox is unreachable, times out, or returns malformed data.

6. **Tamper-Evident Audit Ledger**
   - Audit entries are stored in an append-only SQLite `audit_log` table guarded by SQLite `BEFORE UPDATE` and `BEFORE DELETE` triggers.
   - Each row links cryptographically via `row_hash = SHA-256(prev_hash + timestamp + request_id + decision + payload_hash)`.
   - Use **Audit → Verify Hash Chain** in the UI or `GET /api/v1/audit/verify` to check chain integrity. CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).

7. **Zero Silent Config Mutation**
   - `stampbox hook` prints copy-paste configuration by default (`--print`). Mutating `~/.claude/settings.json` requires explicit `--write` and always creates a timestamped `.bak` backup first.

## Reporting a Vulnerability

If you discover a security vulnerability in StampBox, please **do not** open a public issue with exploit details.

Instead, report it privately via **GitHub Security Advisories** on [Siddharth-Dangi/stampbox](https://github.com/Siddharth-Dangi/stampbox/security/advisories/new). Include:
- Affected version/commit
- Minimal reproduction steps
- Impact assessment

We aim to acknowledge reports within 48 hours and coordinate a fix before public disclosure.
