import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, Car, Edit2, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { VehicleFormModal } from '../components/vehicles/VehicleFormModal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listVehicles, softDeleteVehicle } from '../services/vehicleService';
import type { Vehicle } from '../types/models';
import { formatDate } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

type SortField = 'createdAt' | 'manufacturer' | 'manufacturingYear' | 'mileage' | 'latestHealthScore';

export const VehiclesPage: React.FC = () => {
  const { profile } = useAuth();
  const { can } = usePermissions();
  const { showToast } = useToast();

  const { data: vehicles, loading, error, reload } = useAsyncData(() => listVehicles(false), []);

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fuelFilter, setFuelFilter] = useState('ALL');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    if (!vehicles) return [];
    const q = searchText.trim().toLowerCase();
    return vehicles
      .filter((v) => {
        if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
        if (fuelFilter !== 'ALL' && v.fuelType !== fuelFilter) return false;
        if (!q) return true;
        return (
          v.manufacturer.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          v.registrationNumber.toLowerCase().includes(q) ||
          v.vin.toLowerCase().includes(q) ||
          v.ownerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortField === 'manufacturer') return a.manufacturer.localeCompare(b.manufacturer) * dir;
        if (sortField === 'manufacturingYear') return (a.manufacturingYear - b.manufacturingYear) * dir;
        if (sortField === 'mileage') return (a.mileage - b.mileage) * dir;
        if (sortField === 'latestHealthScore') return ((a.latestHealthScore ?? -1) - (b.latestHealthScore ?? -1)) * dir;
        return a.createdAt.localeCompare(b.createdAt) * dir;
      });
  }, [vehicles, searchText, statusFilter, fuelFilter, sortField, sortAsc]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((prev) => !prev);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !profile) return;
    setDeleting(true);
    try {
      await softDeleteVehicle(
        deleteTarget.id,
        `${deleteTarget.manufacturer} ${deleteTarget.model} (${deleteTarget.registrationNumber})`,
        profile
      );
      showToast('success', 'Vehicle deleted', 'Vehicle and its linked inspections have been deleted.');
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      showToast('error', 'Delete failed', getFriendlyErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading vehicle fleet from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Vehicle Management</h1>
          <p className="page-subtitle">Manage registered fleet, ownership details, compliance dates, and health status</p>
        </div>
        {can('manageVehicles') && (
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingVehicle(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} />
              Register Vehicle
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
                placeholder="Search reg. no, VIN, make, model, owner..."
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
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
              <option value="ACTIVE">Active</option>
              <option value="IN_INSPECTION">In Inspection</option>
              <option value="IN_REPAIR">In Repair</option>
              <option value="READY_FOR_SALE">Ready for Sale</option>
              <option value="SOLD">Sold</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={fuelFilter}
              onChange={(e) => {
                setFuelFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Fuel Types</option>
              <option value="PETROL">Petrol</option>
              <option value="DIESEL">Diesel</option>
              <option value="HYBRID">Hybrid</option>
              <option value="ELECTRIC">Electric</option>
              <option value="CNG">CNG</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Car size={24} />}
            title="No vehicles found"
            description={
              vehicles && vehicles.length > 0
                ? 'Try adjusting your search or filter criteria.'
                : 'No vehicles are registered in Firestore yet. Register your first vehicle to get started.'
            }
            action={
              can('manageVehicles') && (!vehicles || vehicles.length === 0) ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setEditingVehicle(null);
                    setModalOpen(true);
                  }}
                >
                  <Plus size={16} />
                  Register Vehicle
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="sortable" onClick={() => handleSort('manufacturer')}>
                      Vehicle <ArrowUpDown size={12} />
                    </th>
                    <th>Reg. No / VIN</th>
                    <th className="sortable" onClick={() => handleSort('manufacturingYear')}>
                      Year <ArrowUpDown size={12} />
                    </th>
                    <th className="sortable" onClick={() => handleSort('mileage')}>
                      Mileage <ArrowUpDown size={12} />
                    </th>
                    <th>Owner</th>
                    <th className="sortable" onClick={() => handleSort('latestHealthScore')}>
                      Health <ArrowUpDown size={12} />
                    </th>
                    <th>Status</th>
                    <th>Insurance Exp.</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <Link to={`/vehicles/${v.id}`} style={{ fontWeight: 600 }}>
                          {v.manufacturer} {v.model}
                        </Link>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {v.fuelType} · {v.transmission}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{v.registrationNumber}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {v.vin}
                        </div>
                      </td>
                      <td>{v.manufacturingYear}</td>
                      <td>{v.mileage.toLocaleString()} km</td>
                      <td>
                        <div>{v.ownerName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{v.ownerContact}</div>
                      </td>
                      <td>
                        {typeof v.latestHealthScore === 'number' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong>{v.latestHealthScore}%</strong>
                            {v.latestConditionGrade && <StatusBadge value={v.latestConditionGrade} />}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Not inspected</span>
                        )}
                      </td>
                      <td><StatusBadge value={v.status} /></td>
                      <td>{formatDate(v.insuranceExpiry)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <Link
                            to={`/vehicles/${v.id}`}
                            className="btn btn-ghost btn-sm"
                            title="View vehicle timeline & details"
                          >
                            <Eye size={15} />
                          </Link>
                          {can('manageVehicles') && (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="Edit vehicle"
                                onClick={() => {
                                  setEditingVehicle(v);
                                  setModalOpen(true);
                                }}
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--danger-text)' }}
                                title="Archive vehicle"
                                onClick={() => setDeleteTarget(v)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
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

      <VehicleFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={reload}
        initialVehicle={editingVehicle}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Vehicle & Linked Inspections"
        message={
          deleteTarget
            ? `Are you sure you want to delete ${deleteTarget.manufacturer} ${deleteTarget.model} (${deleteTarget.registrationNumber})? All inspections linked to this vehicle will also be deleted.`
            : ''
        }
        confirmLabel="Delete Vehicle"
        danger
        loading={deleting}
      />
    </div>
  );
};

