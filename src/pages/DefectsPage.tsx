import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Edit2, History, Plus, Search, Upload } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { INSPECTION_CATEGORY_LABELS, INSPECTION_CATEGORY_ORDER } from '../constants/inspectionTemplate';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { createDefect, listDefects, updateDefect } from '../services/defectService';
import { listEmployees } from '../services/employeeService';
import { uploadDefectPhoto } from '../services/photoService';
import { listVehicles } from '../services/vehicleService';
import type {
  Defect,
  DefectPriority,
  DefectSeverity,
  DefectStatus,
  InspectionCategory,
} from '../types/models';
import { formatCurrency, formatDate, formatDateTime } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const DefectsPage: React.FC = () => {
  const { profile, settings } = useAuth();
  const { can, hasRole } = usePermissions();
  const { showToast } = useToast();

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [defects, vehicles, employees] = await Promise.all([
      listDefects(),
      listVehicles(false),
      hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER') ? listEmployees().catch(() => []) : Promise.resolve([]),
    ]);
    return { defects, vehicles, employees };
  }, []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Create Defect Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<DefectSeverity>('MEDIUM');
  const [priority, setPriority] = useState<DefectPriority>('MEDIUM');
  const [category, setCategory] = useState<InspectionCategory>('EXTERIOR');
  const [vehicleId, setVehicleId] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Manage / Update Defect Modal
  const [manageTarget, setManageTarget] = useState<Defect | null>(null);
  const [editStatus, setEditStatus] = useState<DefectStatus>('OPEN');
  const [editPriority, setEditPriority] = useState<DefectPriority>('MEDIUM');
  const [editTechId, setEditTechId] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editActualCost, setEditActualCost] = useState('');
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Audit Trail Modal
  const [auditTarget, setAuditTarget] = useState<Defect | null>(null);

  const technicians = useMemo(
    () => (data?.employees || []).filter((e) => e.active && (e.role === 'INSPECTION_TECHNICIAN' || e.role === 'INSPECTION_MANAGER')),
    [data?.employees]
  );

  const filtered = useMemo(() => {
    if (!data?.defects) return [];
    const q = search.trim().toLowerCase();
    return data.defects.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && d.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.vehicleLabel.toLowerCase().includes(q)
      );
    });
  }, [data?.defects, search, statusFilter, severityFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !data) return;
    const veh = data.vehicles.find((v) => v.id === vehicleId);
    if (!veh) {
      setFormError('Please select a vehicle.');
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      await createDefect(
        {
          title: title.trim(),
          description: description.trim(),
          severity,
          priority,
          status: 'OPEN',
          category,
          vehicleId: veh.id,
          vehicleLabel: `${veh.manufacturer} ${veh.model} (${veh.registrationNumber})`,
          remarks: '',
          photoUrls: [],
          ...(estimatedCost ? { estimatedCost: Number(estimatedCost) } : {}),
        },
        profile
      );
      showToast('success', 'Defect created', `"${title}" logged.`);
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setEstimatedCost('');
      await reload();
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const openManageModal = (d: Defect) => {
    setManageTarget(d);
    setEditStatus(d.status);
    setEditPriority(d.priority);
    setEditTechId(d.assignedTechnicianId || '');
    setEditRemarks(d.remarks || '');
    setEditActualCost(d.actualRepairCost !== undefined ? String(d.actualRepairCost) : '');
    setEditPhotos(d.photoUrls || []);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !manageTarget) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadDefectPhoto(manageTarget.id, file);
      setEditPhotos((prev) => [...prev, url]);
      showToast('success', 'Photo uploaded', 'Defect evidence attached.');
    } catch (err) {
      showToast('error', 'Upload failed', getFriendlyErrorMessage(err));
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveManage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageTarget || !profile) return;
    setSavingUpdate(true);
    try {
      const tech = technicians.find((t) => (t.uid || t.id) === editTechId);
      await updateDefect(
        manageTarget,
        {
          status: editStatus,
          priority: editPriority,
          assignedTechnicianId: editTechId || undefined,
          assignedTechnicianName: tech?.displayName || manageTarget.assignedTechnicianName,
          remarks: editRemarks.trim(),
          ...(editActualCost !== '' ? { actualRepairCost: Number(editActualCost) } : {}),
          photoUrls: editPhotos,
        },
        profile
      );
      showToast('success', 'Defect updated', `"${manageTarget.title}" status is now ${editStatus}.`);
      setManageTarget(null);
      await reload();
    } catch (err) {
      showToast('error', 'Update failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingUpdate(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading defect tracker..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Defect Management</h1>
          <p className="page-subtitle">Track vehicle defects from discovery through repair assignment, cost logging, and verification</p>
        </div>
        {can('manageDefects') && (
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} />
              Report Defect
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', minWidth: 240 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                className="form-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search defect title, vehicle..."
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
              <option value="OPEN">Open</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="VERIFIED">Verified</option>
            </select>
            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<AlertOctagon size={24} />}
            title="No defects found"
            description="No defect records match your filter criteria."
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Defect</th>
                    <th>Vehicle</th>
                    <th>Severity / Priority</th>
                    <th>Assigned To</th>
                    <th>Repair Cost</th>
                    <th>Status</th>
                    <th>Logged</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.title}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {INSPECTION_CATEGORY_LABELS[d.category] || d.category}
                        </div>
                      </td>
                      <td>
                        <Link to={`/vehicles/${d.vehicleId}`}>{d.vehicleLabel}</Link>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <StatusBadge value={d.severity} />
                          <StatusBadge value={d.priority} />
                        </div>
                      </td>
                      <td>{d.assignedTechnicianName || 'Unassigned'}</td>
                      <td>{formatCurrency(d.actualRepairCost ?? d.estimatedCost, settings.currency)}</td>
                      <td><StatusBadge value={d.status} /></td>
                      <td>{formatDate(d.createdAt)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="View audit trail"
                            onClick={() => setAuditTarget(d)}
                          >
                            <History size={15} />
                          </button>
                          {can('manageDefects') && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="Update repair status"
                              onClick={() => openManageModal(d)}
                            >
                              <Edit2 size={15} />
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

      {/* Create Defect Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Report Vehicle Defect"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" form="create-defect-form" className="btn btn-primary" disabled={creating}>
              {creating ? 'Logging...' : 'Log Defect'}
            </button>
          </>
        }
      >
        {formError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{formError}</div>}
        <form id="create-defect-form" onSubmit={handleCreate} className="form-grid">
          <div className="form-field full">
            <label className="form-label">Vehicle *</label>
            <select className="form-select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
              <option value="">— Select vehicle —</option>
              {data?.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.manufacturer} {v.model} ({v.registrationNumber})
                </option>
              ))}
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">Defect Title *</label>
            <input className="form-input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Category</label>
            <select className="form-select" value={category} onChange={(e) => setCategory(e.target.value as InspectionCategory)}>
              {INSPECTION_CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>{INSPECTION_CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Estimated Repair Cost</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="form-input"
              value={estimatedCost}
              onChange={(e) => setEstimatedCost(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Severity</label>
            <select className="form-select" value={severity} onChange={(e) => setSeverity(e.target.value as DefectSeverity)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Priority</label>
            <select className="form-select" value={priority} onChange={(e) => setPriority(e.target.value as DefectPriority)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">Description *</label>
            <textarea className="form-textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} required />
          </div>
        </form>
      </Modal>

      {/* Manage Defect Modal */}
      <Modal
        open={Boolean(manageTarget)}
        onClose={() => setManageTarget(null)}
        title={`Manage Defect — ${manageTarget?.title || ''}`}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setManageTarget(null)}>Cancel</button>
            <button type="submit" form="manage-defect-form" className="btn btn-primary" disabled={savingUpdate}>
              {savingUpdate ? 'Updating...' : 'Save Defect Update'}
            </button>
          </>
        }
      >
        <form id="manage-defect-form" onSubmit={handleSaveManage} className="form-grid">
          <div className="form-field">
            <label className="form-label">Repair Status</label>
            <select className="form-select" value={editStatus} onChange={(e) => setEditStatus(e.target.value as DefectStatus)}>
              <option value="OPEN">Open</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              {hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER') && <option value="VERIFIED">Verified</option>}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Priority</label>
            <select className="form-select" value={editPriority} onChange={(e) => setEditPriority(e.target.value as DefectPriority)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
          {technicians.length > 0 && (
            <div className="form-field">
              <label className="form-label">Assign Technician</label>
              <select className="form-select" value={editTechId} onChange={(e) => setEditTechId(e.target.value)}>
                <option value="">— Unassigned —</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.uid || t.id}>{t.displayName}</option>
                ))}
              </select>
            </div>
          )}
          <div className="form-field">
            <label className="form-label">Actual Repair Cost</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="form-input"
              value={editActualCost}
              onChange={(e) => setEditActualCost(e.target.value)}
            />
          </div>
          <div className="form-field full">
            <label className="form-label">Repair Remarks</label>
            <textarea className="form-textarea" rows={3} value={editRemarks} onChange={(e) => setEditRemarks(e.target.value)} />
          </div>
          <div className="form-field full">
            <label className="form-label">Defect / Repair Photos</label>
            <label className="btn btn-secondary btn-sm" style={{ width: 'fit-content', cursor: 'pointer' }}>
              <Upload size={14} />
              {uploadingPhoto ? 'Uploading...' : 'Attach Photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handlePhotoUpload} />
            </label>
            {editPhotos.length > 0 && (
              <div className="photo-grid" style={{ marginTop: 8 }}>
                {editPhotos.map((u, idx) => (
                  <div key={u} className="photo-card">
                    <img src={u} alt={`Defect ${idx + 1}`} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Audit Trail Modal */}
      <Modal
        open={Boolean(auditTarget)}
        onClose={() => setAuditTarget(null)}
        title={`Defect Audit Trail — ${auditTarget?.title || ''}`}
      >
        {auditTarget && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(auditTarget.auditTrail || []).map((entry, idx) => (
              <div
                key={idx}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-surface-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600 }}>
                  <span>
                    {entry.action} {entry.toStatus ? `→ ${entry.toStatus}` : ''}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>{formatDateTime(entry.timestamp)}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  By {entry.actorName} {entry.note ? `· ${entry.note}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};

