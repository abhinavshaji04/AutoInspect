import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Car, ClipboardCheck } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  getCustomerById,
  getCustomerInspections,
  getCustomerVehicles,
} from '../services/customerService';
import { formatDate } from '../utils/dateUtils';

export const CustomerDetailsPage: React.FC = () => {
  const { customerId } = useParams<{ customerId: string }>();

  const { data, loading, error, reload } = useAsyncData(async () => {
    if (!customerId) throw new Error('Customer ID is missing.');
    const [customer, vehicles, inspections] = await Promise.all([
      getCustomerById(customerId),
      getCustomerVehicles(customerId),
      getCustomerInspections(customerId),
    ]);
    if (!customer) throw new Error('Customer record not found.');
    return { customer, vehicles, inspections };
  }, [customerId]);

  if (loading) return <LoadingSpinner label="Loading customer profile..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const { customer, vehicles, inspections } = data;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/customers" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', marginBottom: 6 }}>
            <ArrowLeft size={14} />
            Back to Customers
          </Link>
          <h1 className="page-title">{customer.fullName}</h1>
          <p className="page-subtitle">
            {customer.customerType} · {customer.phoneNumber} · {customer.email || 'No email'}
          </p>
        </div>
        <StatusBadge value={customer.customerType} />
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="card-title" style={{ marginBottom: 10 }}>Customer Information</h2>
        <div className="grid-2" style={{ fontSize: '0.9rem' }}>
          <div><strong>Address:</strong> {customer.address || '—'}</div>
          <div><strong>Added On:</strong> {formatDate(customer.createdAt)}</div>
          <div style={{ gridColumn: '1 / -1' }}><strong>Notes:</strong> {customer.notes || 'No notes recorded.'}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Associated Vehicles ({vehicles.length})</h2>
          </div>
          {vehicles.length === 0 ? (
            <EmptyState
              icon={<Car size={22} />}
              title="No associated vehicles"
              description="Link vehicles to this customer in Vehicle Management."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {vehicles.map((v) => (
                <Link
                  key={v.id}
                  to={`/vehicles/${v.id}`}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{v.manufacturer} {v.model} ({v.manufacturingYear})</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Reg: {v.registrationNumber}</div>
                  </div>
                  <StatusBadge value={v.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Inspection History ({inspections.length})</h2>
          </div>
          {inspections.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck size={22} />}
              title="No inspections yet"
              description="Inspections performed on this customer's vehicles will appear here."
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
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{insp.reportNumber} · {insp.vehicleLabel}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {formatDate(insp.submittedAt || insp.scheduledDate)} · Score: {insp.healthScore ?? '—'}%
                    </div>
                  </div>
                  <StatusBadge value={insp.status} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

