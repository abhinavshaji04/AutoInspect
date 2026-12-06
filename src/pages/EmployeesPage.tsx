import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Search, Shield, UserCheck, UserX, UserSquare2 } from 'lucide-react';
import { useCloudFunctions } from '../config/firebase';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { StatusBadge } from '../components/common/StatusBadge';
import {
  ASSIGNABLE_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_LABELS,
} from '../constants/roles';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { usePermissions } from '../hooks/usePermissions';
import {
  createEmployeeAccount,
  listEmployees,
  updateEmployeeAccess,
  updateEmployeeMetadata,
} from '../services/employeeService';
import type { EmployeeRecord, PermissionKey, PermissionMap, UserRole } from '../types/models';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const EmployeesPage: React.FC = () => {
  const { profile } = useAuth();
  const { can, isOwner } = usePermissions();
  const { showToast } = useToast();

  const { data: employees, loading, error, reload } = useAsyncData(() => listEmployees(), []);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Create Employee Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('INSPECTION_TECHNICIAN');
  const [newDept, setNewDept] = useState('Inspection Operations');
  const [newDesignation, setNewDesignation] = useState('Inspection Technician');

  // Edit Info / Permissions Modal
  const [editTarget, setEditTarget] = useState<EmployeeRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('INSPECTION_TECHNICIAN');
  const [editPerms, setEditPerms] = useState<PermissionMap>(DEFAULT_ROLE_PERMISSIONS.INSPECTION_TECHNICIAN);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Activation toggle dialog
  const [toggleTarget, setToggleTarget] = useState<EmployeeRecord | null>(null);
  const [toggling, setToggling] = useState(false);

  const canManageEmployees = can('manageEmployees');
  const availableRoles = useMemo(
    () => (isOwner ? ASSIGNABLE_ROLES : ASSIGNABLE_ROLES.filter((r) => r !== 'ADMINISTRATOR')),
    [isOwner]
  );

  const filtered = useMemo(() => {
    if (!employees) return [];
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== 'ALL' && e.role !== roleFilter) return false;
      if (!q) return true;
      return (
        e.displayName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
      );
    });
  }, [employees, search, roleFilter]);

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setCreateError('Temporary password must be at least 8 characters.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      await createEmployeeAccount({
        email: newEmail.trim(),
        password: newPassword,
        displayName: newName.trim(),
        phone: newPhone.trim(),
        role: newRole,
        department: newDept.trim(),
        designation: newDesignation.trim(),
      });
      showToast('success', 'Employee provisioned', `${newName} (${ROLE_LABELS[newRole]}) account created.`);
      setCreateOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      await reload();
    } catch (err) {
      setCreateError(getFriendlyErrorMessage(err, 'Failed to provision employee account.'));
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (emp: EmployeeRecord) => {
    setEditTarget(emp);
    setEditName(emp.displayName);
    setEditPhone(emp.phone);
    setEditDept(emp.department);
    setEditDesignation(emp.designation);
    setEditRole(emp.role);
    setEditPerms({ ...DEFAULT_ROLE_PERMISSIONS[emp.role], ...(emp.permissions || {}) });
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || !profile) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      await updateEmployeeMetadata(
        editTarget.id,
        {
          displayName: editName.trim(),
          phone: editPhone.trim(),
          department: editDept.trim(),
          designation: editDesignation.trim(),
        },
        profile
      );

      if (editTarget.role !== 'OWNER' && canManageEmployees) {
        await updateEmployeeAccess({
          targetUid: editTarget.uid || editTarget.id,
          role: editRole,
          permissions: editPerms,
        });
      }

      showToast('success', 'Employee updated', `${editName} details and permissions saved.`);
      setEditTarget(null);
      await reload();
    } catch (err) {
      setEditError(getFriendlyErrorMessage(err, 'Failed to update employee.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActivation = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      await updateEmployeeAccess({
        targetUid: toggleTarget.uid || toggleTarget.id,
        active: !toggleTarget.active,
      });
      showToast(
        'success',
        toggleTarget.active ? 'Employee deactivated' : 'Employee activated',
        `${toggleTarget.displayName}'s Firebase access has been updated.`
      );
      setToggleTarget(null);
      await reload();
    } catch (err) {
      showToast('error', 'Access update failed', getFriendlyErrorMessage(err));
    } finally {
      setToggling(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading employee directory..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Employee Management</h1>
          <p className="page-subtitle">
            Provision Firebase employee accounts, assign roles, control permissions, and track inspection output
          </p>
        </div>
        {canManageEmployees && (
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} />
              Provision Employee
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
                placeholder="Search employee name, email, department..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="ALL">All Roles</option>
              <option value="OWNER">Owner</option>
              <option value="ADMINISTRATOR">Administrator</option>
              <option value="INSPECTION_MANAGER">Inspection Manager</option>
              <option value="INSPECTION_TECHNICIAN">Inspection Technician</option>
              <option value="VIEWER">Viewer</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<UserSquare2 size={24} />}
            title="No employees found"
            description="No employee records match your current search."
          />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Department &amp; Title</th>
                  <th>Completed Inspections</th>
                  <th>Status</th>
                  {canManageEmployees && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.displayName}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {emp.email} {emp.phone ? `· ${emp.phone}` : ''}
                      </div>
                    </td>
                    <td><StatusBadge value={emp.role} label={ROLE_LABELS[emp.role]} /></td>
                    <td>
                      <div>{emp.department}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{emp.designation}</div>
                    </td>
                    <td><strong>{emp.completedInspectionsCount ?? 0}</strong></td>
                    <td>
                      <StatusBadge value={emp.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    {canManageEmployees && (
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          {emp.role !== 'OWNER' && (isOwner || emp.role !== 'ADMINISTRATOR') && (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="Edit info & permissions"
                                onClick={() => openEditModal(emp)}
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ color: emp.active ? 'var(--danger-text)' : 'var(--success-text)' }}
                                title={emp.active ? 'Deactivate employee' : 'Activate employee'}
                                onClick={() => setToggleTarget(emp)}
                              >
                                {emp.active ? <UserX size={15} /> : <UserCheck size={15} />}
                              </button>
                            </>
                          )}
                          {emp.role === 'OWNER' && (
                            <span className="badge badge-neutral"><Shield size={12} /> Protected</span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Employee Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision New Employee Account"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button type="submit" form="create-employee-form" className="btn btn-primary" disabled={creating}>
              {creating ? 'Provisioning...' : 'Create Account'}
            </button>
          </>
        }
      >
        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          <span>
            {useCloudFunctions
              ? 'Accounts are securely created server-side via the createEmployeeAccount Cloud Function with Firebase Auth custom claims.'
              : 'Accounts are provisioned in Firebase Authentication using an isolated session while your Administrator session stays signed in, enforced by Firestore Security Rules.'}
          </span>
        </div>
        {createError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{createError}</div>}
        <form id="create-employee-form" onSubmit={handleCreateEmployee} className="form-grid">
          <div className="form-field">
            <label className="form-label">Full Name *</label>
            <input className="form-input" value={newName} onChange={(e) => setNewName(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Work Email *</label>
            <input type="email" className="form-input" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Temporary Password (min 8 chars) *</label>
            <input
              type="password"
              className="form-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Role *</label>
            <select
              className="form-select"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Phone</label>
            <input className="form-input" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Department</label>
            <input className="form-input" value={newDept} onChange={(e) => setNewDept(e.target.value)} />
          </div>
          <div className="form-field full">
            <label className="form-label">Designation</label>
            <input className="form-input" value={newDesignation} onChange={(e) => setNewDesignation(e.target.value)} />
          </div>
        </form>
      </Modal>

      {/* Edit Employee & Permissions Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Employee — ${editTarget?.displayName || ''}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Cancel
            </button>
            <button type="submit" form="edit-employee-form" className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        {editError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{editError}</div>}
        <form id="edit-employee-form" onSubmit={handleSaveEdit} className="form-grid">
          <div className="form-field">
            <label className="form-label">Full Name *</label>
            <input className="form-input" value={editName} onChange={(e) => setEditName(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Phone</label>
            <input className="form-input" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Department</label>
            <input className="form-input" value={editDept} onChange={(e) => setEditDept(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Designation</label>
            <input className="form-input" value={editDesignation} onChange={(e) => setEditDesignation(e.target.value)} />
          </div>

          <div className="form-field full">
            <label className="form-label">Assigned Role</label>
            <select
              className="form-select"
              value={editRole}
              onChange={(e) => {
                const next = e.target.value as UserRole;
                setEditRole(next);
                setEditPerms({ ...DEFAULT_ROLE_PERMISSIONS[next] });
              }}
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>

          <div className="form-field full">
            <label className="form-label">Granular Permissions</label>
            <div className="grid-2" style={{ gap: 8, marginTop: 4 }}>
              {(Object.keys(PERMISSION_LABELS) as PermissionKey[])
                .filter((k) => k !== 'manageAdmins')
                .map((perm) => (
                  <label
                    key={perm}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      border: '1px solid var(--border-color)',
                      borderRadius: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(editPerms[perm])}
                      onChange={(e) => setEditPerms((prev) => ({ ...prev, [perm]: e.target.checked }))}
                    />
                    <span style={{ fontSize: '0.84rem' }}>{PERMISSION_LABELS[perm]}</span>
                  </label>
                ))}
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleActivation}
        title={toggleTarget?.active ? 'Deactivate Employee Account' : 'Activate Employee Account'}
        message={
          toggleTarget
            ? toggleTarget.active
              ? `Deactivating ${toggleTarget.displayName} will immediately revoke their Firebase Authentication login and Firestore access.`
              : `Reactivate ${toggleTarget.displayName}'s access to AutoInspect?`
            : ''
        }
        confirmLabel={toggleTarget?.active ? 'Deactivate' : 'Activate'}
        danger={Boolean(toggleTarget?.active)}
        loading={toggling}
      />
    </div>
  );
};

