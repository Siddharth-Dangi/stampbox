import { useEffect, useState, type FC } from 'react';
import { fetchAuditCsv, fetchAuditLog, verifyAuditChain } from '../api/client';
import type { AuditChainVerification, AuditLogEntry } from '../api/types';
import { IconCross, IconShield } from './PixelIcons';

interface AuditLedgerModalProps {
  token: string;
  onClose: () => void;
}

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AuditLedgerModal: FC<AuditLedgerModalProps> = ({ token, onClose }) => {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [verification, setVerification] = useState<AuditChainVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, check] = await Promise.all([
        fetchAuditLog(token),
        verifyAuditChain(token),
      ]);
      setEntries(rows.slice().reverse());
      setVerification(check);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const handleExportJson = () => {
    triggerDownload(
      'stampbox-audit.json',
      JSON.stringify(entries.slice().reverse(), null, 2),
      'application/json'
    );
  };

  const handleExportCsv = async () => {
    try {
      const csv = await fetchAuditCsv(token);
      triggerDownload('stampbox-audit.csv', csv, 'text/csv;charset=utf-8');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="audit-modal-title">
      <div className="modal-panel pixel-panel-paper modal-wide">
        <header className="modal-header">
          <div className="modal-title-group">
            <IconShield size={24} />
            <h2 id="audit-modal-title" className="pixel-heading-sm">
              AUDIT LEDGER
            </h2>
          </div>
          <button
            id="btn-close-audit"
            type="button"
            className="btn-pixel btn-icon-only"
            onClick={onClose}
            aria-label="Close audit ledger"
          >
            <IconCross size={24} />
          </button>
        </header>

        <div className="audit-toolbar">
          <button
            id="btn-verify-chain"
            type="button"
            className="btn-pixel btn-approve-sm"
            onClick={() => void load()}
          >
            <IconShield size={24} />
            <span>VERIFY HASH CHAIN</span>
          </button>

          {verification && (
            <span
              className={`pixel-badge ${
                verification.valid ? 'badge-low' : 'badge-critical'
              }`}
            >
              {verification.valid
                ? `CHAIN INTACT (${verification.count})`
                : `TAMPERED @ #${verification.broken_at_id}`}
            </span>
          )}

          <div className="audit-exports">
            <button type="button" className="btn-pixel btn-slate" onClick={handleExportJson}>
              <span>JSON</span>
            </button>
            <button type="button" className="btn-pixel btn-slate" onClick={() => void handleExportCsv()}>
              <span>CSV</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="inline-error" role="alert">
            {error}
          </div>
        )}

        <div className="audit-table-wrap">
          {loading ? (
            <p className="body-text">Reading hash-chained SQLite ledger…</p>
          ) : entries.length === 0 ? (
            <p className="body-text">No audit entries recorded yet.</p>
          ) : (
            <table className="audit-table">
              <thead>
                <tr>
                  <th className="pixel-label-xs">#</th>
                  <th className="pixel-label-xs">EVENT</th>
                  <th className="pixel-label-xs">ACTOR</th>
                  <th className="pixel-label-xs">PAYLOAD HASH</th>
                  <th className="pixel-label-xs">ROW HASH</th>
                  <th className="pixel-label-xs">TIME</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row) => (
                  <tr key={row.id}>
                    <td className="mono-cell">{row.id}</td>
                    <td>
                      <span
                        className={`pixel-badge ${
                          row.decision === 'APPROVED'
                            ? 'badge-low'
                            : row.decision === 'DENIED' || row.decision === 'EXPIRED'
                              ? 'badge-critical'
                              : 'badge-medium'
                        }`}
                      >
                        {row.decision}
                      </span>
                    </td>
                    <td className="body-cell">{row.actor ?? '—'}</td>
                    <td className="mono-cell">{row.payload_hash.slice(0, 12)}…</td>
                    <td className="mono-cell">{row.row_hash.slice(0, 12)}…</td>
                    <td className="mono-cell">
                      {new Date(row.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
