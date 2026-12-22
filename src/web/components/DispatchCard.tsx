import { useEffect, useMemo, useState, type FC } from 'react';
import type { ApprovalRequest, HumanDecision } from '../api/types';
import { IconCheck, IconClock, IconCross, IconEdit, IconEnvelope, IconStamp } from './PixelIcons';

interface DispatchCardProps {
  request: ApprovalRequest | null;
  stampingDecision: HumanDecision | null;
  busy: boolean;
  errorMessage: string | null;
  onHoverStamp: (variant: HumanDecision | null) => void;
  onDecide: (decision: HumanDecision, reason?: string, editedPayload?: unknown) => void;
  onStartDemo: () => void;
  demoRunning: boolean;
}

function formatCountdown(expiresAtIso: string, nowMs: number): { text: string; urgent: boolean } {
  const remainingMs = Math.max(0, Date.parse(expiresAtIso) - nowMs);
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    urgent: totalSec <= 30,
  };
}

export const DispatchCard: FC<DispatchCardProps> = ({
  request,
  stampingDecision,
  busy,
  errorMessage,
  onHoverStamp,
  onDecide,
  onStartDemo,
  demoRunning,
}) => {
  const [diffOpen, setDiffOpen] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [editedText, setEditedText] = useState('');
  const [reason, setReason] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Reset drawer state when active dispatch changes
  useEffect(() => {
    setEditMode(false);
    setReason('');
    setJsonError(null);
    if (request) {
      setEditedText(JSON.stringify(request.payload, null, 2));
      setDiffOpen(true);
    } else {
      setEditedText('');
    }
  }, [request?.id]);

  // Tick countdown strictly at 1 Hz (never wasteful!)
  useEffect(() => {
    if (!request || request.status !== 'PENDING') {
      return;
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [request?.id, request?.status]);

  // Keyboard shortcuts: 'E' toggles edit args mode, 'Space' toggles Payload Diff Drawer
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.getAttribute('contenteditable') === 'true');
      if (inField || !request || request.status !== 'PENDING') {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'e') {
        event.preventDefault();
        setDiffOpen(true);
        setEditMode((prev) => !prev);
      } else if (
        (event.code === 'Space' || event.key === ' ') &&
        target?.tagName !== 'BUTTON' &&
        target?.tagName !== 'A'
      ) {
        event.preventDefault();
        setDiffOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request]);

  const formattedPayload = useMemo(
    () => (request ? JSON.stringify(request.payload, null, 2) : ''),
    [request?.id, request?.payload]
  );

  const handleStamp = (decision: HumanDecision) => {
    if (!request || busy || stampingDecision) {
      return;
    }
    let parsedEdit: unknown = undefined;
    if (decision === 'APPROVED' && editMode) {
      try {
        parsedEdit = JSON.parse(editedText) as unknown;
        setJsonError(null);
      } catch (err) {
        setJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax');
        return;
      }
    }
    onDecide(decision, reason.trim() || undefined, parsedEdit);
  };

  if (!request) {
    return (
      <section className="dispatch-card empty-desk pixel-panel-paper" aria-label="No pending dispatches">
        <div className="empty-desk-inner">
          <IconEnvelope size={48} className="empty-icon" />
          <h2 className="pixel-heading-md">ALL CLEAR — DESK EMPTY</h2>
          <p className="body-text empty-copy">
            High-consequence agent tool calls will pop out of the brass pneumatic tube here for your stamp. Routine file reads and local edits never interrupt your flow.
          </p>
          {!demoRunning && (
            <button
              id="btn-empty-start-demo"
              type="button"
              className="btn-pixel btn-brass"
              onClick={onStartDemo}
            >
              <IconStamp size={24} />
              <span>START DEMO STREAM</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  const countdown = formatCountdown(request.expires_at, nowMs);
  const riskClass =
    request.risk_level === 'CRITICAL'
      ? 'badge-critical'
      : request.risk_level === 'MEDIUM'
        ? 'badge-medium'
        : 'badge-low';

  const cardStampClass = stampingDecision
    ? stampingDecision === 'APPROVED'
      ? 'is-sliding-out stamp-impact'
      : 'is-sliding-out stamp-impact'
    : '';

  return (
    <section
      className={`dispatch-card pixel-panel-paper ${cardStampClass}`}
      aria-label={`Dispatch from ${request.agent}`}
    >
      {/* Top letterhead bar */}
      <header className="dispatch-header">
        <div className="dispatch-agent-block">
          <span className="dispatch-agent-name">{request.agent}</span>
          <span className="pixel-badge badge-source">{request.source}</span>
          <span className={`pixel-badge ${riskClass}`}>{request.risk_level}</span>
        </div>

        <div className={`dispatch-timer ${countdown.urgent ? 'timer-urgent' : ''}`} title="Fail-closed countdown: auto-DENIES when 00:00">
          <IconClock size={24} />
          <span className="pixel-timer-text">{countdown.text}</span>
        </div>
      </header>

      {/* Plain-English action summary */}
      <div className="dispatch-summary-block">
        <p className="dispatch-summary">{request.summary}</p>
        <div className="dispatch-meta-row">
          <div className="meta-pair">
            <span className="pixel-label-xs">ACTION</span>
            <code className="mono-inline">{request.action}</code>
          </div>
          <div className="meta-pair">
            <span className="pixel-label-xs">TARGET</span>
            <code className="mono-inline">{request.target}</code>
          </div>
        </div>
      </div>

      {/* Expandable monospace Payload & Diff Drawer */}
      <div className="payload-drawer">
        <div className="payload-drawer-bar">
          <button
            id="btn-toggle-diff"
            type="button"
            className="drawer-toggle"
            onClick={() => setDiffOpen((open) => !open)}
            aria-expanded={diffOpen}
          >
            <span className="pixel-label-sm">
              {diffOpen ? '[-] PAYLOAD DIFF' : '[+] PAYLOAD DIFF'}
            </span>
          </button>

          <label className="pixel-checkbox-label" htmlFor="chk-edit-args">
            <input
              id="chk-edit-args"
              type="checkbox"
              className="pixel-checkbox"
              checked={editMode}
              onChange={(e) => {
                setDiffOpen(true);
                setEditMode(e.target.checked);
                setJsonError(null);
              }}
            />
            <IconEdit size={24} />
            <span className="pixel-label-xs">EDIT ARGS [E]</span>
          </label>
        </div>

        {diffOpen && (
          <div className="payload-drawer-body">
            {editMode ? (
              <>
                <textarea
                  id="txt-edit-payload"
                  className="pixel-textarea mono-code"
                  value={editedText}
                  onChange={(e) => {
                    setEditedText(e.target.value);
                    setJsonError(null);
                  }}
                  rows={7}
                  spellCheck={false}
                  aria-label="Edit approved payload JSON"
                />
                {jsonError && (
                  <p className="field-error" role="alert">
                    JSON Error: {jsonError}
                  </p>
                )}
                <p className="edit-note">
                  Edited arguments are re-hashed with SHA-256 and bound to the audit ledger.
                </p>
              </>
            ) : (
              <pre className="payload-pre mono-code">{formattedPayload}</pre>
            )}
            <div className="hash-row">
              <span className="pixel-label-xs">SHA-256</span>
              <code className="mono-hash" title={request.payload_hash}>
                {request.payload_hash.slice(0, 24)}…{request.payload_hash.slice(-8)}
              </code>
            </div>
          </div>
        )}
      </div>

      {/* Optional decision note */}
      <div className="reason-row">
        <label htmlFor="inp-decision-reason" className="pixel-label-xs">
          STAMP NOTE (OPTIONAL)
        </label>
        <input
          id="inp-decision-reason"
          type="text"
          className="pixel-input body-input"
          placeholder="e.g. Verified branch diff before push"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={240}
        />
      </div>

      {errorMessage && (
        <div className="inline-error" role="alert">
          {errorMessage}
        </div>
      )}

      {/* Oversized tactile rubber stamp action buttons */}
      <div className="stamp-actions">
        <button
          id="btn-stamp-approve"
          type="button"
          className="btn-stamp btn-approve"
          disabled={busy || Boolean(stampingDecision)}
          onMouseEnter={() => onHoverStamp('APPROVED')}
          onMouseLeave={() => onHoverStamp(null)}
          onFocus={() => onHoverStamp('APPROVED')}
          onBlur={() => onHoverStamp(null)}
          onClick={() => handleStamp('APPROVED')}
        >
          <IconCheck size={24} />
          <span className="pixel-btn-text">APPROVE</span>
          <span className="pixel-hotkey">[A]</span>
        </button>

        <button
          id="btn-stamp-deny"
          type="button"
          className="btn-stamp btn-deny"
          disabled={busy || Boolean(stampingDecision)}
          onMouseEnter={() => onHoverStamp('DENIED')}
          onMouseLeave={() => onHoverStamp(null)}
          onFocus={() => onHoverStamp('DENIED')}
          onBlur={() => onHoverStamp(null)}
          onClick={() => handleStamp('DENIED')}
        >
          <IconCross size={24} />
          <span className="pixel-btn-text">DENY</span>
          <span className="pixel-hotkey">[D]</span>
        </button>
      </div>

      {/* Permanent pixel ink stamp mark slammed onto the dispatch card */}
      {stampingDecision && (
        <div
          className={`ink-stamp-mark ${
            stampingDecision === 'APPROVED' ? 'ink-approved' : 'ink-denied'
          }`}
          aria-live="assertive"
        >
          {stampingDecision}
        </div>
      )}
    </section>
  );
};
