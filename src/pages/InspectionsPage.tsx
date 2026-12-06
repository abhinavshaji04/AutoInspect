import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardCheck, Play, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listEmployees } from '../services/employeeService';
import { createInspection, deleteInspection, listInspections } from '../services/inspectionService';
import { listVehicles } from '../services/vehicleService';
import type { Inspection } from '../types/models';
import { formatDate } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const InspectionsPage: React.FC = () => {
  const { profile } = useAuth();
  const { can, hasRole } = usePermissions();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isTechOnly = hasRole('INSPECTION_TECHNICIAN');

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [inspections, vehicles, employees] = await Promise.all([
      isTechOnly && profile ? listInspections({ inspectorId: profile.uid }) : listInspections(),
      can('manageInspections') ? listVehicles(false) : Promise.resolve([]),
      can('manageInspections') ? listEmployees() : Promise.resolve([]),
    ]);
    return { inspections, vehicles, employees };
  }, [isTechOnly, profile?.uid]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Schedule Modal
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [vehicleId, setVehicleId] = useState('');
  const [inspectorId, setInspectorId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Inspection | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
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
  };

  const inspectors = useMemo(() => {
    if (!data?.employees) return [];
    return data.employees.filter(
      (e) =>
        e.active &&
        (e.role === 'INSPECTION_TECHNICIAN' ||
          e.role === 'INSPECTION_MANAGER' ||
          e.role === 'ADMINISTRATOR' ||
          e.role === 'OWNER')
    );
  }, [data?.employees]);

  const filtered = useMemo(() => {
    if (!data?.inspections) return [];
    const q = search.trim().toLowerCase();
    return data.inspections.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      if (!q) return true;
      return (
        i.reportNumber.toLowerCase().includes(q) ||
        i.vehicleLabel.toLowerCase().includes(q) ||
        i.registrationNumber.toLowerCase().includes(q) ||
        i.inspectorName.toLowerCase().includes(q)
      );
    });
  }, [data?.inspections, search, statusFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !data) return;
    const vehicle = data.vehicles.find((v) => v.id === vehicleId);
    const inspector = inspectors.find((emp) => emp.id === inspectorId || emp.uid === inspectorId);

    if (!vehicle || !inspector) {
      setCreateError('Please select both a vehicle and an assigned inspector.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const id = await createInspection(
        {
          vehicle,
          inspectorId: inspector.uid || inspector.id,
          inspectorName: inspector.displayName,
          scheduledDate,
          customerName: vehicle.ownerName,
        },
        profile
      );
      showToast('success', 'Inspection scheduled', `Inspection assigned to ${inspector.displayName}.`);
      setScheduleOpen(false);
      navigate(`/inspections/${id}`);
    } catch (err) {
      setCreateError(getFriendlyErrorMessage(err, 'Failed to schedule inspection.'));
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading inspections from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{isTechOnly ? 'My Assigned Inspections' : 'Vehicle Inspections'}</h1>
          <p className="page-subtitle">
            Schedule, conduct, score, review, and approve digital 50-point vehicle inspections
          </p>
        </div>
        {can('manageInspections') && (
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={() => setScheduleOpen(true)}>
              <Plus size={16} />
              Schedule Inspection
            </button>
          </div>
        )}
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
                placeholder="Search report ID, reg no, vehicle, inspector..."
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
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="SUBMITTED">Submitted (Pending Review)</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck size={24} />}
            title="No inspections found"
            description={
              data?.inspections.length
                ? 'No inspections match your filters.'
                : 'No inspections have been scheduled in Firestore yet.'
            }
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
                    <th>Scheduled Date</th>
                    <th>Progress</th>
                    <th>Health Score</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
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
                        <div>{insp.vehicleLabel}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{insp.registrationNumber}</div>
                      </td>
                      <td>{insp.inspectorName}</td>
                      <td>{formatDate(insp.scheduledDate)}</td>
                      <td>
                        {insp.completedItems}/{insp.totalItems} items
                      </td>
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
                      <td><StatusBadge value={insp.status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Link
                            to={`/inspections/${insp.id}`}
                            className="btn btn-secondary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <Play size={14} />
                            {insp.status === 'APPROVED' ? 'View Report' : 'Open'}
                          </Link>
                          {can('manageInspections') && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger-text)' }}
                              title="Delete inspection"
                              aria-label={`Delete inspection ${insp.reportNumber}`}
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

      <Modal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title="Schedule New Vehicle Inspection"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setScheduleOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button type="submit" form="schedule-inspection-form" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create & Assign Inspection'}
            </button>
          </>
        }
      >
        {createError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{createError}</div>}
        <form id="schedule-inspection-form" onSubmit={handleSchedule} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">Select Vehicle *</label>
            <select className="form-select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
              <option value="">— Choose a registered vehicle —</option>
              {data?.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.manufacturer} {v.model} ({v.registrationNumber}) — {v.ownerName}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Assign Inspector *</label>
            <select className="form-select" value={inspectorId} onChange={(e) => setInspectorId(e.target.value)} required>
              <option value="">— Select active technician or manager —</option>
              {inspectors.map((emp) => (
                <option key={emp.id} value={emp.uid || emp.id}>
                  {emp.displayName} ({emp.role.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Scheduled Date *</label>
            <input
              type="date"
              className="form-input"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              required
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Inspection"
        message={
          deleteTarget
            ? `Are you sure you want to delete inspection ${deleteTarget.reportNumber} for ${deleteTarget.vehicleLabel} (${deleteTarget.registrationNumber})? Checklist items, photos, and report records for this inspection will be removed.`
            : ''
        }
        confirmLabel="Delete Inspection"
        danger
        loading={deleting}
      />
    </div>
  );
};

