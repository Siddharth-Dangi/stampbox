import { useState, type FC } from 'react';
import { IconCopy, IconCross, IconPlug } from './PixelIcons';

interface ConnectModalProps {
  onClose: () => void;
}

type SnippetTab = 'mcp' | 'hook' | 'curl';

export const ConnectModal: FC<ConnectModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<SnippetTab>('mcp');
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:4242';

  const snippets: Record<SnippetTab, { title: string; note: string; code: string }> = {
    mcp: {
      title: 'MCP Server (Claude Desktop / Cursor / Claude Code)',
      note: 'Blocks on request_approval over clean stdio until stamped.',
      code: JSON.stringify(
        {
          mcpServers: {
            stampbox: {
              command: 'npx',
              args: ['--yes', 'stampbox', 'mcp', '--url', origin],
            },
          },
        },
        null,
        2
      ),
    },
    hook: {
      title: 'Claude Code Hook (Non-Mutating Print)',
      note: 'StampBox never edits ~/.claude/settings.json silently. Run stampbox hook --print or paste:',
      code: JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: 'Bash|mcp__.*',
                hooks: [
                  {
                    type: 'command',
                    command: `STAMPBOX_URL=${origin} npx --yes stampbox hook-bridge --event PreToolUse`,
                    timeout: 190,
                  },
                ],
              },
            ],
          },
        },
        null,
        2
      ),
    },
    curl: {
      title: 'Generic REST Webhook + Long-Poll /wait',
      note: 'Works with Python, LangGraph, CrewAI, n8n, or any HTTP agent.',
      code: `REQ_ID=$(curl -s -X POST ${origin}/api/v1/requests \\
  -H "Content-Type: application/json" \\
  -d '{
    "agent": "deploy-bot",
    "action": "git.push",
    "target": "origin/main",
    "risk_level": "CRITICAL",
    "payload": { "command": "git push --force origin main" }
  }' | jq -r '.request.id')

curl -s ${origin}/api/v1/requests/$REQ_ID/wait | jq`,
    },
  };

  const active = snippets[tab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="connect-modal-title">
      <div className="modal-panel pixel-panel-paper">
        <header className="modal-header">
          <div className="modal-title-group">
            <IconPlug size={24} />
            <h2 id="connect-modal-title" className="pixel-heading-sm">
              CONNECT AGENT
            </h2>
          </div>
          <button
            id="btn-close-connect"
            type="button"
            className="btn-pixel btn-icon-only"
            onClick={onClose}
            aria-label="Close connect modal"
          >
            <IconCross size={24} />
          </button>
        </header>

        <div className="connect-tabs" role="tablist">
          {(['mcp', 'hook', 'curl'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`btn-pixel ${tab === key ? 'btn-brass' : 'btn-slate'}`}
              onClick={() => {
                setTab(key);
                setCopied(false);
              }}
            >
              <span>{key === 'mcp' ? 'MCP JSON' : key === 'hook' ? 'CLAUDE HOOK' : 'CURL API'}</span>
            </button>
          ))}
        </div>

        <p className="body-text connect-note">
          <strong>{active.title}</strong> — {active.note}
        </p>

        <pre className="payload-pre mono-code connect-pre">{active.code}</pre>

        <div className="connect-footer">
          <button id="btn-copy-snippet" type="button" className="btn-pixel btn-approve-sm" onClick={() => void handleCopy()}>
            <IconCopy size={24} />
            <span>{copied ? 'COPIED!' : 'COPY SNIPPET'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
