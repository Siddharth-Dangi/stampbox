import { useCallback, useEffect, useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import {
  bootstrapSessionToken,
  clearSessionToken,
  connectStampBoxWs,
  decideApproval,
  fetchDemoStatus,
  fetchRequests,
  saveSessionToken,
  setDemoRunning,
} from './api/client';
import type { ApprovalRequest, HumanDecision, ServerWsMessage } from './api/types';
import { AuditLedgerModal } from './components/AuditLedgerModal';
import { ConnectModal } from './components/ConnectModal';
import { DispatchCard } from './components/DispatchCard';
import {
  IconBell,
  IconBellOff,
  IconLedger,
  IconMotion,
  IconPlug,
  IconStamp,
} from './components/PixelIcons';
import {
  PostOfficeCanvas,
  type ArrivalAnimationCue,
  type StampAnimationCue,
} from './components/PostOfficeCanvas';
import { soundEngine } from './pixel/audio';

function getInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const App: FC = () => {
  const [token, setToken] = useState<string | null>(() => bootstrapSessionToken());
  const [tokenInput, setTokenInput] = useState('');
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    'connecting' | 'live' | 'offline' | 'auth_error'
  >('connecting');
  const [demoRunning, setDemoRunningState] = useState(false);
  const [stillMotion, setStillMotion] = useState<boolean>(getInitialReducedMotion);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hoverStamp, setHoverStamp] = useState<HumanDecision | null>(null);
  const [stampingDecision, setStampingDecision] = useState<HumanDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [arrivalCue, setArrivalCue] = useState<ArrivalAnimationCue | null>(null);
  const [stampCue, setStampCue] = useState<StampAnimationCue | null>(null);
  const cueCounter = useRef(0);

  useEffect(() => {
    soundEngine.setMuted(!soundEnabled);
  }, [soundEnabled]);

  const pendingRequests = useMemo(
    () =>
      requests
        .filter((r) => r.status === 'PENDING')
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
    [requests]
  );

  const outboxCount = useMemo(
    () => requests.filter((r) => r.status !== 'PENDING').length,
    [requests]
  );

  const hasCritical = useMemo(
    () => pendingRequests.some((r) => r.risk_level === 'CRITICAL'),
    [pendingRequests]
  );

  const activeRequest = useMemo(() => {
    if (pendingRequests.length === 0) {
      return null;
    }
    return pendingRequests.find((r) => r.id === selectedId) ?? pendingRequests[0] ?? null;
  }, [pendingRequests, selectedId]);

  useEffect(() => {
    if (activeRequest && activeRequest.id !== selectedId) {
      setSelectedId(activeRequest.id);
    } else if (!activeRequest && selectedId !== null && !stampingDecision) {
      setSelectedId(null);
    }
  }, [activeRequest, selectedId, stampingDecision]);

  // Initial fetch + authenticated WebSocket stream
  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    void fetchRequests(token)
      .then((list) => {
        if (!cancelled) {
          setRequests(list);
        }
      })
      .catch(() => {
        // WS snapshot will recover state if server restarts
      });

    void fetchDemoStatus(token)
      .then((running) => {
        if (!cancelled) {
          setDemoRunningState(running);
        }
      })
      .catch(() => undefined);

    const disconnect = connectStampBoxWs(token, {
      onStatus: (status) => {
        if (!cancelled) {
          setConnectionStatus(status);
        }
      },
      onMessage: (msg: ServerWsMessage) => {
        if (cancelled) {
          return;
        }
        if (msg.type === 'queue.snapshot') {
          setRequests(msg.requests);
          setDemoRunningState(msg.demo_running);
        } else if (msg.type === 'request.created') {
          setRequests((prev) =>
            prev.some((r) => r.id === msg.request.id) ? prev : [...prev, msg.request]
          );
          cueCounter.current += 1;
          setArrivalCue({
            id: cueCounter.current,
            critical: msg.request.risk_level === 'CRITICAL',
          });
        } else if (msg.type === 'request.decided' || msg.type === 'request.expired') {
          setRequests((prev) =>
            prev.map((r) => (r.id === msg.request.id ? msg.request : r))
          );
        } else if (msg.type === 'demo.status') {
          setDemoRunningState(msg.running);
        }
      },
    });

    return () => {
      cancelled = true;
      disconnect();
    };
  }, [token]);

  const handleDecide = useCallback(
    async (decision: HumanDecision, reason?: string, editedPayload?: unknown) => {
      if (!token || !activeRequest || busy || stampingDecision) {
        return;
      }
      soundEngine.unlock();
      setBusy(true);
      setErrorMsg(null);

      try {
        await decideApproval(token, activeRequest.id, {
          decision,
          reason,
          edited_payload: editedPayload,
        });

        setStampingDecision(decision);
        cueCounter.current += 1;
        setStampCue({ id: cueCounter.current, variant: decision });
        if (soundEnabled) {
          soundEngine.playStampThud(decision);
        }

        const holdMs = stillMotion ? 160 : 580;
        window.setTimeout(() => {
          setStampingDecision(null);
          setBusy(false);
        }, holdMs);
      } catch (err) {
        setBusy(false);
        if (err instanceof Error && err.message === 'AUTH_INVALID') {
          clearSessionToken();
          setToken(null);
          setErrorMsg('Session token rejected — please paste the token printed by StampBox.');
          return;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Failed to record stamp');
      }
    },
    [token, activeRequest, busy, stampingDecision, soundEnabled, stillMotion]
  );

  const handleToggleDemo = async () => {
    if (!token) {
      return;
    }
    soundEngine.unlock();
    setErrorMsg(null);
    try {
      const next = await setDemoRunning(token, !demoRunning);
      setDemoRunningState(next);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_INVALID') {
        clearSessionToken();
        setToken(null);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Could not toggle Demo Mode');
    }
  };

  const handleBellClick = () => {
    if (soundEnabled) {
      soundEngine.playBrassBell();
    } else {
      setSoundEnabled(true);
      soundEngine.setMuted(false);
      soundEngine.playBrassBell();
    }
  };

  // Global keyboard shortcuts: A = Approve, D = Deny, J/K = Queue navigation, Esc = close modal
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAuditOpen(false);
        setConnectOpen(false);
        return;
      }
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
      if (inField || auditOpen || connectOpen || !token) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'a' && activeRequest) {
        event.preventDefault();
        void handleDecide('APPROVED');
      } else if (key === 'd' && activeRequest) {
        event.preventDefault();
        void handleDecide('DENIED');
      } else if ((key === 'j' || key === 'k') && pendingRequests.length > 0) {
        event.preventDefault();
        const idx = pendingRequests.findIndex((r) => r.id === activeRequest?.id);
        const delta = key === 'j' ? 1 : -1;
        const nextIdx = (idx + delta + pendingRequests.length) % pendingRequests.length;
        setSelectedId(pendingRequests[nextIdx]!.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRequest, pendingRequests, auditOpen, connectOpen, token, handleDecide]);

  const handleTokenSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      return;
    }
    saveSessionToken(trimmed);
    setToken(trimmed);
    setTokenInput('');
    setErrorMsg(null);
  };

  if (!token) {
    return (
      <main className="token-screen">
        <div className="token-card pixel-panel-paper">
          <div className="modal-title-group">
            <IconStamp size={48} />
            <div>
              <h1 className="pixel-heading-lg">STAMPBOX</h1>
              <p className="pixel-label-xs">DISPATCH DESK AUTH</p>
            </div>
          </div>
          <p className="body-text">
            Open StampBox using the <code>/#token=…</code> link printed in your terminal, or paste your human session bearer token below.
          </p>
          {errorMsg && (
            <p className="field-error" role="alert">
              {errorMsg}
            </p>
          )}
          <form className="token-form" onSubmit={handleTokenSubmit}>
            <label htmlFor="inp-session-token" className="pixel-label-xs">
              SESSION TOKEN
            </label>
            <input
              id="inp-session-token"
              type="password"
              className="pixel-input mono-code"
              placeholder="Paste session token…"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              autoFocus
            />
            <button id="btn-unlock-desk" type="submit" className="btn-pixel btn-approve-sm">
              <span>OPEN DESK</span>
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <IconStamp size={24} />
          <h1 className="pixel-heading-md brand-title">STAMPBOX</h1>
          <span className="pixel-label-xs brand-tag">HITL DESK</span>
        </div>

        <nav className="topbar-controls" aria-label="Desk controls">
          <button
            id="btn-toggle-demo"
            type="button"
            className={`btn-pixel ${demoRunning ? 'btn-active-demo' : 'btn-brass'}`}
            onClick={() => void handleToggleDemo()}
            aria-pressed={demoRunning}
          >
            <span>{demoRunning ? 'DEMO: ON' : 'DEMO: OFF'}</span>
          </button>

          <button
            id="btn-open-audit"
            type="button"
            className="btn-pixel btn-slate"
            onClick={() => setAuditOpen(true)}
          >
            <IconLedger size={24} />
            <span>AUDIT</span>
          </button>

          <button
            id="btn-open-connect"
            type="button"
            className="btn-pixel btn-slate"
            onClick={() => setConnectOpen(true)}
          >
            <IconPlug size={24} />
            <span>CONNECT</span>
          </button>

          <button
            id="btn-toggle-motion"
            type="button"
            className={`btn-pixel ${stillMotion ? 'btn-active-muted' : 'btn-slate'}`}
            onClick={() => setStillMotion((m) => !m)}
            aria-pressed={stillMotion}
            title="Toggle Still Motion"
          >
            <IconMotion size={24} />
            <span>{stillMotion ? 'STILL' : 'MOTION'}</span>
          </button>

          <button
            id="btn-toggle-sound"
            type="button"
            className={`btn-pixel ${soundEnabled ? 'btn-slate' : 'btn-active-muted'}`}
            onClick={() => {
              soundEngine.unlock();
              setSoundEnabled((s) => !s);
            }}
            aria-pressed={!soundEnabled}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
          >
            {soundEnabled ? <IconBell size={24} /> : <IconBellOff size={24} />}
            <span>{soundEnabled ? 'SFX' : 'MUTE'}</span>
          </button>
        </nav>
      </header>

      <main className="desk-layout">
        {/* Zone 1: Living 480x270 Post-Office Stage + Queue Rail */}
        <section className="stage-column" aria-label="Post office desk stage and queue">
          <PostOfficeCanvas
            pendingCount={pendingRequests.length}
            outboxCount={outboxCount}
            hasCritical={hasCritical}
            connectionStatus={connectionStatus}
            demoRunning={demoRunning}
            stillMotion={stillMotion}
            soundEnabled={soundEnabled}
            hoverStamp={hoverStamp}
            arrivalCue={arrivalCue}
            stampCue={stampCue}
            onBellClick={handleBellClick}
          />

          <div className="queue-panel pixel-panel-slate">
            <div className="queue-header">
              <span className="pixel-label-sm">
                INBOX QUEUE ({pendingRequests.length})
              </span>
              <span className="pixel-label-xs">J/K SELECT</span>
            </div>

            {pendingRequests.length === 0 ? (
              <p className="body-text queue-empty">No envelopes waiting in the brass tray.</p>
            ) : (
              <ul className="queue-list" role="listbox" aria-label="Pending approval requests">
                {pendingRequests.map((item) => {
                  const selected = item.id === activeRequest?.id;
                  const badgeClass =
                    item.risk_level === 'CRITICAL'
                      ? 'badge-critical'
                      : item.risk_level === 'MEDIUM'
                        ? 'badge-medium'
                        : 'badge-low';
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`queue-item ${selected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <div className="queue-item-left">
                          <span className="queue-agent">{item.agent}</span>
                          <span className="queue-action">
                            {item.action} · {item.target}
                          </span>
                        </div>
                        <span className={`pixel-badge ${badgeClass}`}>{item.risk_level}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="shortcut-bar" aria-label="Keyboard shortcuts">
            <span className="shortcut-item">
              <kbd className="kbd-key">A</kbd> APPROVE
            </span>
            <span className="shortcut-item">
              <kbd className="kbd-key">D</kbd> DENY
            </span>
            <span className="shortcut-item">
              <kbd className="kbd-key">J/K</kbd> QUEUE
            </span>
            <span className="shortcut-item">
              <kbd className="kbd-key">E</kbd> EDIT ARGS
            </span>
            <span className="shortcut-item">
              <kbd className="kbd-key">SPACE</kbd> DIFF
            </span>
          </div>
        </section>

        {/* Zone 2: Primary Cream Parchment Dispatch Card */}
        <section className="workspace-column" aria-label="Active dispatch card">
          <DispatchCard
            request={activeRequest}
            stampingDecision={stampingDecision}
            busy={busy}
            errorMessage={errorMsg}
            onHoverStamp={setHoverStamp}
            onDecide={(decision, reason, editedPayload) =>
              void handleDecide(decision, reason, editedPayload)
            }
            onStartDemo={() => void handleToggleDemo()}
            demoRunning={demoRunning}
          />
        </section>
      </main>

      {auditOpen && (
        <AuditLedgerModal token={token} onClose={() => setAuditOpen(false)} />
      )}
      {connectOpen && <ConnectModal onClose={() => setConnectOpen(false)} />}
    </div>
  );
};
