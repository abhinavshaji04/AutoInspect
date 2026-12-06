import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Eye, Plus, Search, Users } from 'lucide-react';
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
import { createCustomer, listCustomers, updateCustomer } from '../services/customerService';
import type { Customer, CustomerType } from '../types/models';
import { formatDate } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const CustomersPage: React.FC = () => {
  const { profile } = useAuth();
  const { can } = usePermissions();
  const { showToast } = useToast();
  const { data: customers, loading, error, reload } = useAsyncData(() => listCustomers(), []);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('INDIVIDUAL');
  const [notes, setNotes] = useState('');

  const openModal = (cust: Customer | null) => {
    setEditing(cust);
    setFullName(cust?.fullName || '');
    setPhoneNumber(cust?.phoneNumber || '');
    setEmail(cust?.email || '');
    setAddress(cust?.address || '');
    setCustomerType(cust?.customerType || 'INDIVIDUAL');
    setNotes(cust?.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!fullName.trim() || !phoneNumber.trim()) {
      setFormError('Full name and phone number are required.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        email: email.trim(),
        address: address.trim(),
        customerType,
        notes: notes.trim(),
      };
      if (editing) {
        await updateCustomer(editing.id, payload, profile);
        showToast('success', 'Customer updated', `${payload.fullName} saved.`);
      } else {
        await createCustomer(payload, profile);
        showToast('success', 'Customer added', `${payload.fullName} added to customer directory.`);
      }
      setModalOpen(false);
      await reload();
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err, 'Failed to save customer record.'));
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    if (!customers) return [];
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (typeFilter !== 'ALL' && c.customerType !== typeFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.phoneNumber.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customers, search, typeFilter]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (loading) return <LoadingSpinner label="Loading customer directory from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Customer Management</h1>
          <p className="page-subtitle">Manage dealership, fleet, and individual customer profiles</p>
        </div>
        {can('manageCustomers') && (
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
              <Plus size={16} />
              Add Customer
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
                placeholder="Search name, phone, email..."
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
              <option value="INDIVIDUAL">Individual</option>
              <option value="DEALERSHIP">Dealership</option>
              <option value="FLEET_CLIENT">Fleet Client</option>
              <option value="CORPORATE">Corporate</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title="No customers found"
            description={
              customers && customers.length > 0
                ? 'No customers match your current filters.'
                : 'No customers have been added to Firestore yet.'
            }
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Full Name</th>
                    <th>Type</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Address</th>
                    <th>Added</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/customers/${c.id}`} style={{ fontWeight: 600 }}>
                          {c.fullName}
                        </Link>
                      </td>
                      <td><StatusBadge value={c.customerType} /></td>
                      <td>{c.phoneNumber}</td>
                      <td>{c.email || '—'}</td>
                      <td>{c.address || '—'}</td>
                      <td>{formatDate(c.createdAt)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <Link to={`/customers/${c.id}`} className="btn btn-ghost btn-sm" title="View profile">
                            <Eye size={15} />
                          </Link>
                          {can('manageCustomers') && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="Edit customer"
                              onClick={() => openModal(c)}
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Customer — ${editing.fullName}` : 'Add Customer'}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="customer-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Customer'}
            </button>
          </>
        }
      >
        {formError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{formError}</div>}
        <form id="customer-form" onSubmit={handleSave} className="form-grid">
          <div className="form-field">
            <label className="form-label">Full Name *</label>
            <input className="form-input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Customer Type</label>
            <select
              className="form-select"
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value as CustomerType)}
            >
              <option value="INDIVIDUAL">Individual</option>
              <option value="DEALERSHIP">Dealership</option>
              <option value="FLEET_CLIENT">Fleet Client</option>
              <option value="CORPORATE">Corporate</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Phone Number *</label>
            <input className="form-input" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Email</label>
            <input type="email" className="form-input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="form-field full">
            <label className="form-label">Address</label>
            <input className="form-input" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="form-field full">
            <label className="form-label">Customer Notes</label>
            <textarea className="form-textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </form>
      </Modal>
    </div>
  );
};

