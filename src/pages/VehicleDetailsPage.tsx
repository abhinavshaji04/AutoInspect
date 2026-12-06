import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Edit2, FileText, ShieldAlert, Wrench } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { VehicleFormModal } from '../components/vehicles/VehicleFormModal';
import { useAuth } from '../contexts/AuthContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import { listDefects } from '../services/defectService';
import { listInspections } from '../services/inspectionService';
import { listMaintenanceRecords } from '../services/maintenanceService';
import { listVehicleInspectionPhotos } from '../services/photoService';
import { getVehicleById } from '../services/vehicleService';
import { formatCurrency, formatDate } from '../utils/dateUtils';

export const VehicleDetailsPage: React.FC = () => {
  const { vehicleId } = useParams<{ vehicleId: string }>();
  const { settings } = useAuth();
  const { can } = usePermissions();
  const [editOpen, setEditOpen] = useState(false);

  const { data, loading, error, reload } = useAsyncData(async () => {
    if (!vehicleId) throw new Error('Vehicle ID is missing.');
    const [vehicle, inspections, defects, maintenance, photos] = await Promise.all([
      getVehicleById(vehicleId),
      listInspections({ vehicleId }),
      listDefects({ vehicleId }),
      listMaintenanceRecords(vehicleId),
      listVehicleInspectionPhotos(vehicleId).catch(() => []),
    ]);
    if (!vehicle) throw new Error('Vehicle record not found.');
    return { vehicle, inspections, defects, maintenance, photos };
  }, [vehicleId]);

  const timelineStats = useMemo(() => {
    if (!data) return null;
    const scored = [...data.inspections]
      .filter((i) => typeof i.healthScore === 'number')
      .reverse()
      .map((i) => ({
        date: formatDate(i.submittedAt || i.createdAt),
        score: i.healthScore,
        report: i.reportNumber,
      }));

    // Identify recurring defect titles across inspections
    const titleCounts = new Map<string, number>();
    for (const d of data.defects) {
      const key = d.title.trim().toLowerCase();
      titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
    }
    const recurringDefects = data.defects.filter((d) => (titleCounts.get(d.title.trim().toLowerCase()) || 0) > 1);
    const resolvedDefects = data.defects.filter((d) => d.status === 'RESOLVED' || d.status === 'VERIFIED');
    const activeDefects = data.defects.filter((d) => d.status !== 'RESOLVED' && d.status !== 'VERIFIED');

    return { scored, recurringDefects, resolvedDefects, activeDefects };
  }, [data]);

  if (loading) return <LoadingSpinner label="Loading vehicle profile and inspection timeline..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !timelineStats) return null;

  const { vehicle, inspections, defects, maintenance, photos } = data;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/vehicles" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', marginBottom: 6 }}>
            <ArrowLeft size={14} />
            Back to Vehicles
          </Link>
          <h1 className="page-title">
            {vehicle.manufacturer} {vehicle.model} ({vehicle.manufacturingYear})
          </h1>
          <p className="page-subtitle">
            Reg: <strong>{vehicle.registrationNumber}</strong> · VIN: <code>{vehicle.vin}</code>
          </p>
        </div>
        <div className="page-actions">
          <StatusBadge value={vehicle.status} />
          {vehicle.latestConditionGrade && <StatusBadge value={vehicle.latestConditionGrade} />}
          {can('manageVehicles') && (
            <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>
              <Edit2 size={15} />
              Edit Vehicle
            </button>
          )}
        </div>
      </div>

      {/* Vehicle Specification Summary */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Specifications</h2>
          <div style={{ display: 'grid', gap: 8, fontSize: '0.88rem' }}>
            <div><strong>Fuel / Transmission:</strong> {vehicle.fuelType} / {vehicle.transmission}</div>
            <div><strong>Odometer:</strong> {vehicle.mileage.toLocaleString()} km</div>
            <div><strong>Engine No:</strong> {vehicle.engineNumber || '—'}</div>
            <div><strong>Purchase Price:</strong> {formatCurrency(vehicle.purchasePrice, settings.currency)}</div>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Ownership &amp; Compliance</h2>
          <div style={{ display: 'grid', gap: 8, fontSize: '0.88rem' }}>
            <div><strong>Owner:</strong> {vehicle.ownerName} ({vehicle.ownerContact})</div>
            <div><strong>Registration Valid Until:</strong> {formatDate(vehicle.registrationValidity)}</div>
            <div><strong>Insurance Provider:</strong> {vehicle.insuranceProvider || '—'}</div>
            <div><strong>Policy / Expiry:</strong> {vehicle.insurancePolicyNumber || '—'} · {formatDate(vehicle.insuranceExpiry)}</div>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>Health &amp; Defect Summary</h2>
          <div style={{ display: 'grid', gap: 8, fontSize: '0.88rem' }}>
            <div>
              <strong>Latest Health Score:</strong>{' '}
              {typeof vehicle.latestHealthScore === 'number' ? `${vehicle.latestHealthScore} / 100` : 'Not yet scored'}
            </div>
            <div><strong>Total Inspections:</strong> {inspections.length}</div>
            <div><strong>Open / Active Defects:</strong> {timelineStats.activeDefects.length}</div>
            <div>
              <strong>Resolved / Recurring Defects:</strong> {timelineStats.resolvedDefects.length} / {timelineStats.recurringDefects.length}
            </div>
          </div>
        </div>
      </div>

      {/* Health Score Trend Chart */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Vehicle Health Score Trend</h2>
            <p className="card-subtitle">Historical health progression across inspections</p>
          </div>
        </div>
        {timelineStats.scored.length === 0 ? (
          <EmptyState
            title="No historical health scores"
            description="Complete an inspection for this vehicle to view interactive health trend charts."
          />
        ) : (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={timelineStats.scored}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} />
                <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={12} />
                <Tooltip />
                <Line type="monotone" dataKey="score" name="Health Score" stroke="#2563eb" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Inspection Timeline & Defects */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Inspection History Timeline</h2>
          </div>
          {inspections.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} />}
              title="No inspections recorded"
              description="This vehicle has no inspection records yet."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {inspections.map((insp) => (
                <Link
                  key={insp.id}
                  to={`/inspections/${insp.id}`}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    textDecoration: 'none',
                    color: 'inherit',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {insp.reportNumber} · {formatDate(insp.submittedAt || insp.scheduledDate)}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Inspector: {insp.inspectorName} · Critical defects: {insp.criticalDefectCount}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {typeof insp.healthScore === 'number' && <strong>{insp.healthScore}%</strong>}
                    <StatusBadge value={insp.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Defect &amp; Repair History</h2>
          </div>
          {defects.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert size={22} />}
              title="No defects logged"
              description="Defects identified during inspections or workshops will appear here."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {defects.map((def) => (
                <div
                  key={def.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>{def.title}</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <StatusBadge value={def.severity} />
                      <StatusBadge value={def.status} />
                    </div>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 4 }}>{def.description}</p>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Logged: {formatDate(def.createdAt)} · Repair cost: {formatCurrency(def.actualRepairCost, settings.currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Maintenance History & Historical Photographs */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Maintenance History</h2>
          </div>
          {maintenance.length === 0 ? (
            <EmptyState
              icon={<Wrench size={22} />}
              title="No maintenance records"
              description="Scheduled services, oil changes, and repairs will appear here."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {maintenance.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>{m.title}</strong>
                    <StatusBadge value={m.status} />
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Scheduled: {formatDate(m.scheduledDate)} · Cost: {formatCurrency(m.cost, settings.currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Vehicle &amp; Inspection Photographs</h2>
          </div>
          {vehicle.photoUrls.length === 0 && photos.length === 0 ? (
            <EmptyState
              title="No photographs stored"
              description="Upload vehicle photos or capture inspection photos to build a visual history."
            />
          ) : (
            <div className="photo-grid">
              {vehicle.photoUrls.map((url, idx) => (
                <div key={`v-${idx}`} className="photo-card">
                  <img src={url} alt={`Vehicle photo ${idx + 1}`} />
                  <div className="photo-card-body">Vehicle Profile Photo</div>
                </div>
              ))}
              {photos.map((p) => (
                <div key={p.id} className="photo-card">
                  <img src={p.downloadUrl} alt={p.caption} />
                  <div className="photo-card-body">
                    <div style={{ fontWeight: 600 }}>{p.category}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{p.caption}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <VehicleFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={reload}
        initialVehicle={vehicle}
      />
    </div>
  );
};

