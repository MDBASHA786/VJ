import { useEffect, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Trash2, RefreshCw } from 'lucide-react';
import { Card, Button, StatusBadge, DataSourceTag } from '../ui';
import {
  api,
  type ImportEntityType,
  type ImportPreviewResult,
  type ImportBatchRecord,
} from '../../services/api';

const ENTITY_OPTIONS: Array<{ value: ImportEntityType; label: string }> = [
  { value: 'FLIGHTS', label: 'Flight Schedules' },
  { value: 'AIRCRAFT', label: 'Aircraft Information' },
  { value: 'PASSENGERS', label: 'Passenger Bookings' },
  { value: 'CREW', label: 'Crew Schedules' },
  { value: 'AIRPORTS', label: 'Airport / Station Coordinates' },
  { value: 'RAILWAY', label: 'Railway Schedules' },
  { value: 'ASSETS', label: 'Infrastructure & Asset Records' },
  { value: 'DISRUPTIONS', label: 'Disruptions (Auto-Analyzes & Plans)' },
];

export default function DataUploadCenterPanel({
  onImported,
}: {
  onImported?: () => void;
}) {
  const [entityType, setEntityType] = useState<ImportEntityType>('FLIGHTS');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [customMapping, setCustomMapping] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<ImportBatchRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await api.getImportHistory();
      setHistory(res.data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handlePreview = async (file: File, mappingOverride?: Record<string, string>) => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.previewDataImport(file, entityType, mappingOverride);
      setPreview(res.data);
      setCustomMapping(res.data.columnMapping);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse uploaded file');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.confirmDataImport(preview);
      setSuccessMsg(
        `Imported ${res.data.importedNew} new and updated ${res.data.updatedExisting} existing ${preview.entityType} records (${res.data.rejectedCount} rejected, ${res.data.duplicateCount} duplicates).`
      );
      setPreview(null);
      setSelectedFile(null);
      await loadHistory();
      onImported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm import');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    setPreview(null);
    try {
      const res = await api.bulkImportData(file);
      const summary = Object.entries(res.data)
        .map(([sheet, r]) => `${sheet}: ${r.accepted} imported${r.rejected ? ` (${r.rejected} rejected)` : ''}${r.errors.length ? ` [${r.errors[0]}]` : ''}`)
        .join(' | ');
      setSuccessMsg(`Bulk Excel import complete — ${summary}`);
      await loadHistory();
      onImported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to bulk import Excel workbook');
    } finally {
      setBusy(false);
    }
  };

  const handleClearNormal = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.clearNormalModeData();
      setSuccessMsg('Cleared all user-uploaded Normal Mode operational records. Demo Mode data remains untouched.');
      await loadHistory();
      onImported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear Normal Mode data');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="User Data Upload Center (CSV & Excel XLSX)"
      headerAction={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <DataSourceTag label="USER UPLOADED" />
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => void handleClearNormal()}
            disabled={busy}
          >
            Clear Uploaded Data
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
          Upload your own airline or railway CSV/XLSX files. RESQ AI auto-detects columns, validates required fields, flags duplicates or missing flight references, and lets you preview &amp; adjust mappings before importing into Normal Mode.
        </p>

        {/* Entity & File Picker */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="select-input"
            aria-label="Select operational entity type"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value as ImportEntityType);
              setPreview(null);
              setSelectedFile(null);
            }}
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-primary)',
              background: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              fontSize: 'var(--text-xs)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Upload size={14} />
            {selectedFile ? selectedFile.name : 'Choose CSV / XLSX File'}
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setSelectedFile(f);
                  void handlePreview(f);
                }
                e.target.value = '';
              }}
            />
          </label>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              fontSize: 'var(--text-xs)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Upload one multi-sheet .xlsx workbook with sheets named FLIGHTS, PASSENGERS, CREW, ASSETS, etc."
          >
            <FileSpreadsheet size={14} />
            Bulk Import All Sheets (.xlsx)
            <input
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleBulkUpload(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {error && (
          <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            {error}
          </div>
        )}
        {successMsg && (
          <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {successMsg}
          </div>
        )}

        {/* Column Mapping & Validation Preview */}
        {preview && (
          <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-alt)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontSize: 'var(--text-sm)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileSpreadsheet size={16} />
                Preview: {preview.fileName} ({preview.fileFormat} · {preview.totalRows} rows)
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <StatusBadge variant="success" dot={false}>New: {preview.acceptedCount}</StatusBadge>
                <StatusBadge variant="info" dot={false}>Updates: {preview.updateCount}</StatusBadge>
                <StatusBadge variant="warning" dot={false}>Duplicates: {preview.duplicateCount}</StatusBadge>
                <StatusBadge variant="critical" dot={false}>Rejected: {preview.rejectedCount}</StatusBadge>
              </div>
            </div>

            {/* Editable Column Mapping */}
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
                COLUMN MAPPING (Auto-detected — adjust if needed)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
                {preview.targetFields.map((tf) => (
                  <div key={tf.key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <label style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                      {tf.label} {tf.required ? '*' : ''}
                    </label>
                    <select
                      value={customMapping[tf.key] ?? ''}
                      onChange={(e) => {
                        const next = { ...customMapping, [tf.key]: e.target.value };
                        setCustomMapping(next);
                      }}
                      style={{ padding: '4px 8px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border-strong)', fontSize: '0.72rem' }}
                    >
                      <option value="">(Not mapped)</option>
                      {preview.detectedColumns.map((col) => (
                        <option key={col} value={col}>{col}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              {selectedFile && (
                <div style={{ marginTop: 8 }}>
                  <Button variant="secondary" size="sm" icon={<RefreshCw size={12} />} onClick={() => void handlePreview(selectedFile, customMapping)} disabled={busy}>
                    Re-validate with Updated Mapping
                  </Button>
                </div>
              )}
            </div>

            {/* Sample Validation Rows */}
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Status</th>
                    <th>Mapped Values</th>
                    <th>Validation Messages</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 8).map((r) => (
                    <tr key={r.rowNumber}>
                      <td>#{r.rowNumber}</td>
                      <td>
                        <StatusBadge
                          variant={
                            r.status === 'VALID_NEW'
                              ? 'success'
                              : r.status === 'VALID_UPDATE'
                              ? 'info'
                              : r.status === 'DUPLICATE'
                              ? 'warning'
                              : 'critical'
                          }
                          dot={false}
                        >
                          {r.status}
                        </StatusBadge>
                      </td>
                      <td style={{ fontSize: '0.7rem' }}>
                        {Object.entries(r.mapped)
                          .filter(([, v]) => v)
                          .slice(0, 4)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ') || 'Not provided'}
                      </td>
                      <td style={{ fontSize: '0.7rem', color: r.errors.length > 0 ? 'var(--color-critical-text)' : 'var(--color-text-secondary)' }}>
                        {r.errors.length > 0 ? (
                          <span><AlertTriangle size={12} style={{ verticalAlign: 'middle' }} /> {r.errors.join('; ')}</span>
                        ) : (
                          'Valid'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" size="sm" onClick={() => setPreview(null)}>Cancel</Button>
              <Button
                variant="primary"
                size="sm"
                icon={<CheckCircle2 size={14} />}
                onClick={() => void handleConfirm()}
                disabled={busy || preview.acceptedCount + preview.updateCount === 0}
              >
                Confirm &amp; Import {preview.acceptedCount + preview.updateCount} Valid Record(s)
              </Button>
            </div>
          </div>
        )}

        {/* Import History */}
        {history.length > 0 && (
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
              RECENT IMPORT HISTORY
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Entity</th>
                    <th>Accepted</th>
                    <th>Rejected</th>
                    <th>Duplicates</th>
                    <th>Imported At</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 5).map((h) => (
                    <tr key={h.id}>
                      <td style={{ fontWeight: 600 }}>{h.fileName}</td>
                      <td>{h.entityType}</td>
                      <td>{h.acceptedCount}</td>
                      <td>{h.rejectedCount}</td>
                      <td>{h.duplicateCount}</td>
                      <td>{new Date(h.importedAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
