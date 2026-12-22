# StampBox

A vintage pixel post-office Human-in-the-Loop (HITL) approval desk for autonomous AI agents and MCP servers (`npx stampbox`).

> **Status:** Milestone 1 (Core Engine & Security) complete — pending Tech Lead review before Milestone 2.

## What's in M1

- **Core HTTP Server** (`src/server/index.ts`): Hono server bound strictly to `127.0.0.1:4242` by default (explicit `--lan` opt-in requires a high-entropy bearer token).
- **Security Controls**: Non-loopback `Origin` rejection on all `/api/*` routes (and WebSocket upgrade origins), separation of duties between agent submission and human UI decision endpoints, timing-safe session bearer token verification.
- **SQLite Persistence & Tamper-Evident Audit Ledger** (`src/server/db.ts`): `approval_requests` table and append-only `audit_log` protected by SHA-256 hash chaining and SQLite immutability triggers (`UPDATE`/`DELETE` blocked).
- **Approval State Machine** (`src/server/engine.ts`): `PENDING` → `APPROVED` | `DENIED` | `EXPIRED`, canonical JSON SHA-256 argument-bound digest (`payload_hash`), and fail-closed timeouts (`EXPIRED` is strictly treated as `DENIED`).

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

## Roadmap

- [x] **M1:** Core Engine & Security
- [ ] **M2:** MCP Tool Server, Claude Code Hook Generator & Demo Simulator
- [ ] **M3:** Handcrafted Pixel Desk UI (480×270 canvas, 20-color palette, WebAudio)
- [ ] **M4:** End-to-End Polish & CLI Packaging
- [ ] **M5:** Launch Pack (Docs, MIT License, Examples, `SECURITY.md`)
