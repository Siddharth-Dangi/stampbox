# StampBox

**A sunlit vintage pixel post-office approval desk for autonomous AI agents and MCP servers.**

Stop blindly mashing `Y` in terminal prompts (or reaching for `--dangerously-skip-permissions`). Route high-consequence actions—force-pushes, emails, deploys, refunds, deletes, and external API writes—through a local-first Human-in-the-Loop (HITL) desk where every risky tool call pops out of a brass pneumatic tube for you to inspect and physically stamp **APPROVED** or **DENIED**.

```bash
npx stampbox --demo
```

> **100% local · Zero cloud dependencies · Zero API keys required · Zero silent config edits**

![StampBox demo GIF — drop your 10-second capture at docs/demo.gif](docs/demo.gif)

---

## Why StampBox?

- **Gate only what matters:** High-consequence actions (`send`, `delete`, `deploy`, `push`, `spend`, external API writes) pause for your stamp. Routine file reads and local edits never interrupt your flow.
- **Tactile pixel craft:** Handcrafted `480×270` integer-scaled canvas locked to a strict 20-color hue-shifted palette with `4×4` Bayer ordered dithering, `OffscreenCanvas`-baked sprites, a cozy windowsill postal cat (who perks her ears on `CRITICAL`), pneumatic tube steam puffs, rubber-stamp slam animation, and procedural WebAudio SFX (`setTargetAtTime`).
- **Cryptographically verifiable approvals:** Every decision binds to an argument-bound SHA-256 digest (`payload_hash`) inside an append-only, hash-chained SQLite audit ledger.

---

## 3-Way Integration Quickstart

### 1. MCP Server (`stampbox mcp`)

Works with Claude Desktop, Cursor, Claude Code, Codex, and any stdio MCP client. See [`examples/mcp-client-config.json`](examples/mcp-client-config.json):

```json
{
  "mcpServers": {
    "stampbox": {
      "command": "npx",
      "args": ["--yes", "stampbox", "mcp", "--url", "http://127.0.0.1:4242"]
    }
  }
}
```

Exposes the blocking `request_approval({ agent, action, target, risk_level, payload, timeout_sec })` tool over clean `stdio` JSON-RPC (diagnostics go strictly to `stderr`).

### 2. Claude Code Hook (`stampbox hook --print`)

Print copy-pasteable config for `PreToolUse` / `PermissionRequest` without ever touching `~/.claude/settings.json` (see [`examples/claude-code-hook.json`](examples/claude-code-hook.json)):

```bash
npx stampbox hook --print
```

To explicitly merge into `~/.claude/settings.json` (with an automatic timestamped `.bak` backup created first):

```bash
npx stampbox hook --write
```

The `stampbox hook-bridge` command reads hook JSON on `stdin`, allows routine local reads/edits immediately, blocks risky commands on StampBox, and **fails closed (`deny`)** if StampBox is unreachable or times out.

### 3. Generic Webhook / REST API

Works with Python, LangGraph, CrewAI, n8n, or any HTTP workflow. See [`examples/python-agent-webhook.py`](examples/python-agent-webhook.py):

```bash
REQ_ID=$(curl -s -X POST http://127.0.0.1:4242/api/v1/requests \
  -H "Content-Type: application/json" \
  -d '{
    "agent": "deploy-bot",
    "action": "git.push",
    "target": "origin/main",
    "risk_level": "CRITICAL",
    "payload": { "command": "git push --force origin main" }
  }' | jq -r '.request.id')

curl -s "http://127.0.0.1:4242/api/v1/requests/${REQ_ID}/wait" | jq
```

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `A` | Stamp **APPROVED** |
| `D` | Stamp **DENIED** |
| `J` / `K` | Select next / previous envelope in queue |
| `E` | Toggle **Edit Arguments** JSON editor before approving |
| `Space` | Toggle **Payload Diff Drawer** |
| `Esc` | Close active modal |

All shortcuts are strictly ignored while typing inside inputs, textareas, selects, or `[contenteditable]` fields (and when modifier keys are held).

---

## CLI Options

```text
stampbox [start] [options]       Start local approval desk (127.0.0.1:4242)
stampbox --demo [--no-open]      Launch instant Demo Mode with 5 live scenarios
stampbox mcp [options]           Run MCP stdio server exposing request_approval
stampbox hook [--print|--write]  Generate safe Claude Code hook JSON
stampbox hook-bridge [options]   Claude Code hook bridge (fail-closed)
```

Flags: `--port <port>`, `--host <host>`, `--lan`, `--demo`, `--open` / `--no-open`, `--timeout <sec>`, `--db <path>`, `--url <url>`, `--agent-token <token>`, `--session-token <token>`, `-h, --help`.

---

## Security Architecture

Read the full threat model in [`SECURITY.md`](SECURITY.md):

- **Loopback-only default:** Strictly binds `127.0.0.1:4242` (non-loopback requires explicit `--lan` + `>= 24`-char bearer token).
- **CSRF, Origin & DNS-rebinding protection:** Validates `Host` and `Origin` on every `/api/*` request **and** raw HTTP `upgrade` WebSocket handshake.
- **Separation of duties:** `agentToken` can submit requests but is rejected (`403`) on `/decide`, `/demo/start|stop`, and `WS /api/v1/ws`.
- **URL-fragment token bootstrap:** Desk opens with `/#token=<sessionToken>`, stores in `sessionStorage`, and clears the URL via `history.replaceState`.
- **Argument-bound SHA-256 digest:** `payload_hash = SHA-256(canonical_json({ action, target, payload }))` verified via `POST /api/v1/requests/:id/verify`.
- **Fail-closed timeouts:** Unanswered requests strictly transition `EXPIRED → DENIED` (including across restarts).
- **Tamper-evident audit ledger:** Append-only SQLite `audit_log` protected by immutability triggers and SHA-256 hash chaining, with one-click verification and formula-safe CSV/JSON export.

---

## Requirements

- **Node.js `>=22.5.0`** (uses built-in `node:sqlite` — zero native C++ addons or install scripts required under `npx`).

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
npm audit
```

## Recording Your 10-Second Demo GIF (`docs/demo.gif`)

1. Run `npx stampbox --demo`.
2. Record a tight 10-second loop: envelope shoots out of the brass pneumatic tube → hover **APPROVED** → slam the rubber stamp → ink mark lands and card slides into `OUT`.
3. Save as `docs/demo.gif` (recommended `960px` wide, `15–20 FPS`) and commit.

## License

[MIT](LICENSE)
