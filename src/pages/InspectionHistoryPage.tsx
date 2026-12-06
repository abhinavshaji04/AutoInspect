import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, History, Printer, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listDefects } from '../services/defectService';
import { deleteInspection, getInspectionItems, listInspections, recordGeneratedReport } from '../services/inspectionService';
import { listInspectionPhotos } from '../services/photoService';
import { getVehicleById } from '../services/vehicleService';
import type { Inspection } from '../types/models';
import { formatDate } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';
import { downloadInspectionPdf, printInspectionPdf } from '../utils/pdfGenerator';

export const InspectionHistoryPage: React.FC = () => {
  const { profile, settings } = useAuth();
  const { can } = usePermissions();
  const { showToast } = useToast();

  const { data: inspections, loading, error, reload } = useAsyncData(() => listInspections(), []);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Inspection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const pageSize = 12;

  const filtered = useMemo(() => {
    if (!inspections) return [];
    const q = search.trim().toLowerCase();
    return inspections.filter((i) => {
      if (gradeFilter !== 'ALL' && i.conditionGrade !== gradeFilter) return false;
      if (!q) return true;
      return (
        i.reportNumber.toLowerCase().includes(q) ||
        i.vehicleLabel.toLowerCase().includes(q) ||
        i.registrationNumber.toLowerCase().includes(q) ||
        i.inspectorName.toLowerCase().includes(q)
      );
    });
  }, [inspections, search, gradeFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleExport = async (insp: Inspection, mode: 'download' | 'print') => {
    if (!profile) return;
    setBusyId(insp.id);
    try {
      const [items, defects, photos, vehicle] = await Promise.all([
        getInspectionItems(insp.id),
        listDefects({ inspectionId: insp.id }),
        listInspectionPhotos(insp.id),
        getVehicleById(insp.vehicleId),
      ]);
      const input = { inspection: insp, vehicle, items, defects, photos, settings };
      if (mode === 'download') await downloadInspectionPdf(input);
      else await printInspectionPdf(input);
      await recordGeneratedReport(insp, profile).catch(() => undefined);
    } catch (err) {
      showToast('error', 'Report export failed', getFriendlyErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingSpinner label="Loading inspection history..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Inspection History</h1>
          <p className="page-subtitle">Complete archive of historical vehicle inspections, health grades, and PDF reports</p>
        </div>
      </div>

      <div className="card">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', minWidth: 250 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                className="form-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search report ID, vehicle, registration, inspector..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Grades</option>
              <option value="EXCELLENT">Excellent (90–100)</option>
              <option value="GOOD">Good (75–89)</option>
              <option value="AVERAGE">Average (50–74)</option>
              <option value="POOR">Poor (&lt;50)</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<History size={24} />}
            title="No inspection history found"
            description="Completed and historical inspections from Firestore will be listed here."
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Report ID</th>
                    <th>Vehicle</th>
                    <th>Inspector</th>
                    <th>Date</th>
                    <th>Score &amp; Grade</th>
                    <th>Critical Defects</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Reports</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((insp) => (
                    <tr key={insp.id}>
                      <td>
                        <Link to={`/inspections/${insp.id}`} style={{ fontWeight: 600 }}>
                          {insp.reportNumber}
                        </Link>
                      </td>
                      <td>
                        <Link to={`/vehicles/${insp.vehicleId}`}>{insp.vehicleLabel}</Link>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{insp.registrationNumber}</div>
                      </td>
                      <td>{insp.inspectorName}</td>
                      <td>{formatDate(insp.approvedAt || insp.submittedAt || insp.scheduledDate)}</td>
                      <td>
                        {typeof insp.healthScore === 'number' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong>{insp.healthScore}%</strong>
                            {insp.conditionGrade && <StatusBadge value={insp.conditionGrade} />}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{insp.criticalDefectCount}</td>
                      <td><StatusBadge value={insp.status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <Link to={`/inspections/${insp.id}`} className="btn btn-ghost btn-sm" title="View inspection">
                            <Eye size={15} />
                          </Link>
                          {can('exportReports') && (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="Download PDF"
                                disabled={busyId === insp.id}
                                onClick={() => void handleExport(insp, 'download')}
                              >
                                <Download size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="Print PDF"
                                disabled={busyId === insp.id}
                                onClick={() => void handleExport(insp, 'print')}
                              >
                                <Printer size={15} />
                              </button>
                            </>
                          )}
                          {can('manageInspections') && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger-text)' }}
                              title="Delete inspection"
                              onClick={() => setDeleteTarget(insp)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={pageSize} totalItems={filtered.length} onPageChange={setPage} />
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget || !profile) return;
          setDeleting(true);
          try {
            await deleteInspection(deleteTarget, profile);
            showToast('success', 'Inspection deleted', `Report ${deleteTarget.reportNumber} has been deleted.`);
            setDeleteTarget(null);
            await reload();
          } catch (err) {
            showToast('error', 'Delete failed', getFriendlyErrorMessage(err));
          } finally {
            setDeleting(false);
          }
        }}
        title="Delete Inspection"
        message={
          deleteTarget
            ? `Are you sure you want to delete inspection ${deleteTarget.reportNumber} for ${deleteTarget.vehicleLabel}?`
            : ''
        }
        confirmLabel="Delete Inspection"
        danger
        loading={deleting}
      />
    </div>
  );
};

