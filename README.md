# StampBox

A vintage pixel post-office Human-in-the-Loop (HITL) approval desk for autonomous AI agents and MCP servers (`npx stampbox`).

> **Status:** Milestone 3 (Handcrafted Pixel Desk UI) complete — pending Tech Lead review before Milestone 4.

## What's Included (M1–M3)

- **Core HTTP Server** (`src/server/index.ts`): Hono server bound strictly to `127.0.0.1:4242` by default (explicit `--lan` opt-in requires a high-entropy bearer token), serving the built Vite UI from `dist/web/` with strict path-traversal containment.
- **Security Controls**: Non-loopback `Origin` and DNS-rebinding `Host` rejection on all `/api/*` routes AND raw HTTP `upgrade` WebSocket handshakes, separation of duties between `agentToken` and `sessionToken`, timing-safe bearer token verification, and URL-fragment (`/#token=...`) bootstrap stripped via `history.replaceState`.
- **SQLite Persistence & Tamper-Evident Audit Ledger** (`src/server/db.ts`): `approval_requests` table and append-only `audit_log` protected by SHA-256 hash chaining and SQLite immutability triggers (`UPDATE`/`DELETE` blocked).
- **Approval State Machine** (`src/server/engine.ts`): `PENDING` → `APPROVED` | `DENIED` | `EXPIRED`, canonical JSON SHA-256 argument-bound digest (`payload_hash`), fail-closed timeouts, and abort-safe long-poll waiting.
- **MCP Tool Server** (`src/mcp/server.ts`): `stampbox mcp` over clean `stdio` exposing `request_approval`.
- **Safe Claude Code Hook** (`src/integrations/claude-hook.ts`): `stampbox hook --print` (never mutates `~/.claude/settings.json` without explicit `--write` + timestamped `.bak` backup) and fail-closed `stampbox hook-bridge`.
- **Demo Mode Simulator** (`src/demo/simulator.ts`): 5 realistic rotating scenarios (6–12s spacing), controlled via `--demo` or `sessionToken`-protected `/api/v1/demo/start|stop`.
- **Handcrafted Pixel Desk UI** (`src/web/`): `480×270` integer-scaled canvas using strictly the 20 hue-shifted master palette colors, `4×4` Bayer dithering, `OffscreenCanvas`-baked indexed pixel sprites, asymmetric cat breathing, tube arrival + stamp slam animations, procedural WebAudio (`setTargetAtTime`), Dispatch Card, Diff Drawer, Audit Ledger Modal, and Connect Modal.

## Requirements

- **Node.js `>=22.5.0`** (uses built-in `node:sqlite` — zero native C++ addons or install scripts required under `npx`).

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

## Roadmap

- [x] **M1:** Core Engine & Security
- [x] **M2:** MCP Tool Server, Claude Code Hook Generator, WS/Long-Poll & Demo Simulator
- [x] **M3:** Handcrafted Pixel Desk UI (480×270 canvas, 20-color palette, WebAudio)
- [ ] **M4:** End-to-End Polish & CLI Packaging
- [ ] **M5:** Launch Pack (Docs, MIT License, Examples, `SECURITY.md`)
