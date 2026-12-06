import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Plus, Search, Wrench } from 'lucide-react';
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
import {
  createMaintenanceRecord,
  listMaintenanceRecords,
  updateMaintenanceRecord,
} from '../services/maintenanceService';
import { listVehicles } from '../services/vehicleService';
import type { MaintenanceRecord, MaintenanceStatus, MaintenanceType } from '../types/models';
import { formatCurrency, formatDate } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const MaintenancePage: React.FC = () => {
  const { profile, settings } = useAuth();
  const { can, hasRole } = usePermissions();
  const { showToast } = useToast();

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [records, vehicles, employees] = await Promise.all([
      listMaintenanceRecords(),
      listVehicles(false),
      hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER') ? listEmployees().catch(() => []) : Promise.resolve([]),
    ]);
    return { records, vehicles, employees };
  }, []);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceRecord | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>('OIL_CHANGE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<MaintenanceStatus>('SCHEDULED');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [completedDate, setCompletedDate] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [cost, setCost] = useState('0');
  const [assignedTechnicianId, setAssignedTechnicianId] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [serviceNotes, setServiceNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const technicians = useMemo(
    () => (data?.employees || []).filter((e) => e.active && (e.role === 'INSPECTION_TECHNICIAN' || e.role === 'INSPECTION_MANAGER')),
    [data?.employees]
  );

  const openModal = (rec: MaintenanceRecord | null) => {
    setEditing(rec);
    setVehicleId(rec?.vehicleId || '');
    setMaintenanceType(rec?.maintenanceType || 'OIL_CHANGE');
    setTitle(rec?.title || '');
    setDescription(rec?.description || '');
    setStatus(rec?.status || 'SCHEDULED');
    setScheduledDate(rec?.scheduledDate || new Date().toISOString().slice(0, 10));
    setCompletedDate(rec?.completedDate || '');
    setNextDueDate(rec?.nextDueDate || '');
    setCost(rec ? String(rec.cost) : '0');
    setAssignedTechnicianId(rec?.assignedTechnicianId || '');
    setPartsReplaced(rec?.partsReplaced || '');
    setServiceNotes(rec?.serviceNotes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !data) return;
    const veh = data.vehicles.find((v) => v.id === vehicleId);
    if (!veh) return;

    setSaving(true);
    try {
      const tech = technicians.find((t) => (t.uid || t.id) === assignedTechnicianId);
      const payload = {
        vehicleId: veh.id,
        vehicleLabel: `${veh.manufacturer} ${veh.model}`,
        registrationNumber: veh.registrationNumber,
        maintenanceType,
        title: title.trim(),
        description: description.trim(),
        status,
        scheduledDate,
        ...(completedDate ? { completedDate } : {}),
        ...(nextDueDate ? { nextDueDate } : {}),
        cost: Number(cost || 0),
        assignedTechnicianId: assignedTechnicianId || undefined,
        assignedTechnicianName: tech?.displayName || editing?.assignedTechnicianName,
        partsReplaced: partsReplaced.trim(),
        serviceNotes: serviceNotes.trim(),
      };

      if (editing) {
        await updateMaintenanceRecord(editing.id, payload, profile);
        showToast('success', 'Maintenance updated', `${payload.title} saved.`);
      } else {
        await createMaintenanceRecord(payload, profile);
        showToast('success', 'Maintenance scheduled', `${payload.title} created.`);
      }
      setModalOpen(false);
      await reload();
    } catch (err) {
      showToast('error', 'Save failed', getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    if (!data?.records) return [];
    const q = search.trim().toLowerCase();
    return data.records.filter((r) => {
      if (typeFilter !== 'ALL' && r.maintenanceType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.vehicleLabel.toLowerCase().includes(q) ||
        r.registrationNumber.toLowerCase().includes(q)
      );
    });
  }, [data?.records, search, typeFilter, statusFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (loading) return <LoadingSpinner label="Loading maintenance records..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Maintenance Management</h1>
          <p className="page-subtitle">
            Track scheduled service, oil changes, tyre &amp; battery replacements, service reminders, and workshop costs
          </p>
        </div>
        {can('manageMaintenance') && (
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
              <Plus size={16} />
              Schedule Maintenance
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', minWidth: 230 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                className="form-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search title, vehicle, reg no..."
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
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Types</option>
              <option value="OIL_CHANGE">Oil Change</option>
              <option value="TYRE_REPLACEMENT">Tyre Replacement</option>
              <option value="BATTERY_REPLACEMENT">Battery Replacement</option>
              <option value="BRAKE_SERVICE">Brake Service</option>
              <option value="SCHEDULED_SERVICE">Scheduled Service</option>
              <option value="REPAIR">Repair</option>
              <option value="OTHER">Other</option>
            </select>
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
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Wrench size={24} />}
            title="No maintenance records found"
            description="Schedule oil changes, tyre/battery replacements, and preventive maintenance here."
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Vehicle</th>
                    <th>Type</th>
                    <th>Scheduled / Next Due</th>
                    <th>Technician</th>
                    <th>Cost</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((rec) => (
                    <tr key={rec.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{rec.title}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{rec.partsReplaced || '—'}</div>
                      </td>
                      <td>
                        <Link to={`/vehicles/${rec.vehicleId}`}>{rec.vehicleLabel}</Link>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{rec.registrationNumber}</div>
                      </td>
                      <td><StatusBadge value={rec.maintenanceType} /></td>
                      <td>
                        <div>{formatDate(rec.scheduledDate)}</div>
                        {rec.nextDueDate && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Next due: {formatDate(rec.nextDueDate)}
                          </div>
                        )}
                      </td>
                      <td>{rec.assignedTechnicianName || 'Unassigned'}</td>
                      <td>{formatCurrency(rec.cost, settings.currency)}</td>
                      <td><StatusBadge value={rec.status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        {can('manageMaintenance') && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openModal(rec)}
                            title="Edit maintenance record"
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Update Maintenance Record' : 'Schedule Vehicle Maintenance'}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="maintenance-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Record'}
            </button>
          </>
        }
      >
        <form id="maintenance-form" onSubmit={handleSave} className="form-grid">
          <div className="form-field">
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
          <div className="form-field">
            <label className="form-label">Maintenance Type</label>
            <select
              className="form-select"
              value={maintenanceType}
              onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
            >
              <option value="OIL_CHANGE">Oil Change</option>
              <option value="TYRE_REPLACEMENT">Tyre Replacement</option>
              <option value="BATTERY_REPLACEMENT">Battery Replacement</option>
              <option value="BRAKE_SERVICE">Brake Service</option>
              <option value="SCHEDULED_SERVICE">Scheduled Service</option>
              <option value="REPAIR">Repair</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">Service Title *</label>
            <input className="form-input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Status</label>
            <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value as MaintenanceStatus)}>
              <option value="SCHEDULED">Scheduled</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Cost</label>
            <input type="number" min={0} step="0.01" className="form-input" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Scheduled Date *</label>
            <input type="date" className="form-input" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Completed Date</label>
            <input type="date" className="form-input" value={completedDate} onChange={(e) => setCompletedDate(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Next Service Reminder Date</label>
            <input type="date" className="form-input" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Assigned Technician</label>
            <select
              className="form-select"
              value={assignedTechnicianId}
              onChange={(e) => setAssignedTechnicianId(e.target.value)}
            >
              <option value="">— Unassigned —</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.uid || t.id}>{t.displayName}</option>
              ))}
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">Parts Replaced</label>
            <input className="form-input" value={partsReplaced} onChange={(e) => setPartsReplaced(e.target.value)} />
          </div>
          <div className="form-field full">
            <label className="form-label">Service Notes &amp; Description</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={serviceNotes || description}
              onChange={(e) => {
                setServiceNotes(e.target.value);
                setDescription(e.target.value);
              }}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

