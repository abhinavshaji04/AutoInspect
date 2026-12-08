import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  MapPin,
  MessageCircle,
  Play,
  Save,
  Search,
  Settings,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { usePermissions } from '../hooks/usePermissions';
import {
  approveAppointment,
  assignInspectorToAppointment,
  cancelAppointment,
  getDateAvailabilitySummary,
  getSlotsForDate,
  markAppointmentCompleted,
  rejectAppointment,
  rescheduleAppointment,
  startInspectionFromAppointment,
  subscribeToAppointments,
  updateAppointmentInternalNotes,
  type DateAvailabilitySummary,
  type TimeSlotAvailability,
} from '../services/bookingService';
import {
  getBookingSettings,
  listBlockedDates,
  listBookingServices,
} from '../services/bookingSettingsService';
import { listEmployees } from '../services/employeeService';
import type {
  Appointment,
  AppointmentStatus,
  BlockedDateRecord,
  BookingSettings,
  EmployeeRecord,
  InspectionServiceItem,
} from '../types/models';
import {
  buildWhatsAppUrl,
  DEFAULT_BOOKING_SETTINGS,
  formatSlotRange12h,
  formatYmdDisplay,
  generateWhatsAppMessage,
  getDubaiNow,
  type WhatsAppTemplateKey,
} from '../utils/bookingTime';
import { formatCurrency, formatDateTime } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

type SortField = 'createdAt' | 'appointmentDate' | 'customerName' | 'bookingReference' | 'status';

export const AppointmentsPage: React.FC = () => {
  const { profile } = useAuth();
  const { can, hasRole } = usePermissions();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const canManageAppointments =
    hasRole('OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER') || can('manageInspections');
  const canManageBookingSettings =
    hasRole('OWNER', 'ADMINISTRATOR') || can('manageSettings');
  const isTechOnly = hasRole('INSPECTION_TECHNICIAN') && !canManageAppointments;

  // Live Firestore State
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<InspectionServiceItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [bookingSettings, setBookingSettings] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS);
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters, sorting, pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [serviceFilter, setServiceFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Selected Appointment Detail Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [internalNotesDraft, setInternalNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [selectedInspectorId, setSelectedInspectorId] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Reject / Cancel Modal
  const [reasonModal, setReasonModal] = useState<{
    mode: 'reject' | 'cancel';
    appointment: Appointment;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [releaseSlotOnCancel, setReleaseSlotOnCancel] = useState(true);

  // Reschedule Modal
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDates, setRescheduleDates] = useState<DateAvailabilitySummary[]>([]);
  const [rescheduleNewDate, setRescheduleNewDate] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState<TimeSlotAvailability[]>([]);
  const [rescheduleNewTime, setRescheduleNewTime] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [loadingRescheduleAvail, setLoadingRescheduleAvail] = useState(false);

  // WhatsApp Modal
  const [whatsappTarget, setWhatsappTarget] = useState<Appointment | null>(null);
  const [whatsappTemplate, setWhatsappTemplate] = useState<WhatsAppTemplateKey>('confirmed');
  const [whatsappMessageDraft, setWhatsappMessageDraft] = useState('');

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    setError(null);

    const unsub = subscribeToAppointments(
      (list) => {
        setAppointments(list);
        setLoading(false);
      },
      (err) => {
        setError(getFriendlyErrorMessage(err, 'Failed to load appointments from Firestore.'));
        setLoading(false);
      },
      isTechOnly ? profile.uid : undefined
    );

    Promise.all([
      listBookingServices(false).catch(() => []),
      canManageAppointments ? listEmployees().catch(() => []) : Promise.resolve([]),
      getBookingSettings().catch(() => DEFAULT_BOOKING_SETTINGS),
      listBlockedDates().catch(() => []),
    ]).then(([svcs, emps, bSettings, bDates]) => {
      setServices(svcs);
      setEmployees(emps);
      setBookingSettings(bSettings);
      setBlockedDates(bDates);
    });

    return () => unsub();
  }, [profile, isTechOnly, canManageAppointments]);

  const selectedAppointment = useMemo(
    () => appointments.find((a) => a.id === selectedId) || null,
    [appointments, selectedId]
  );

  useEffect(() => {
    if (selectedAppointment) {
      setInternalNotesDraft(selectedAppointment.internalNotes || '');
      setSelectedInspectorId(selectedAppointment.assignedInspectorId || '');
    }
  }, [selectedAppointment?.id, selectedAppointment?.internalNotes, selectedAppointment?.assignedInspectorId]);

  // Real statistics from actual Firestore records
  const stats = useMemo(() => {
    const counts: Record<AppointmentStatus, number> = {
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      rejected: 0,
      rescheduled: 0,
    };
    for (const a of appointments) {
      if (counts[a.status] !== undefined) {
        counts[a.status] += 1;
      }
    }
    return {
      total: appointments.length,
      ...counts,
    };
  }, [appointments]);

  // Active inspectors + workload & schedule map from real appointments
  const inspectorDirectory = useMemo(() => {
    const active = employees.filter(
      (e) =>
        e.active &&
        (e.role === 'INSPECTION_TECHNICIAN' ||
          e.role === 'INSPECTION_MANAGER' ||
          e.role === 'ADMINISTRATOR' ||
          e.role === 'OWNER')
    );

    return active.map((emp) => {
      const uid = emp.uid || emp.id;
      const assigned = appointments.filter(
        (a) =>
          a.assignedInspectorId === uid &&
          a.status !== 'cancelled' &&
          a.status !== 'rejected' &&
          a.status !== 'completed'
      );
      return {
        employee: emp,
        uid,
        activeAssignedCount: assigned.length,
        assignedAppointments: assigned,
      };
    });
  }, [employees, appointments]);

  const serviceOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) map.set(s.id, s.name);
    for (const a of appointments) {
      if (a.serviceId && !map.has(a.serviceId)) {
        map.set(a.serviceId, a.serviceName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [services, appointments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (serviceFilter !== 'ALL' && a.serviceId !== serviceFilter) return false;
        if (dateFilter && a.appointmentDate !== dateFilter) return false;
        if (!q) return true;
        return (
          a.bookingReference.toLowerCase().includes(q) ||
          a.customerName.toLowerCase().includes(q) ||
          a.customerPhone.toLowerCase().includes(q) ||
          a.customerEmail.toLowerCase().includes(q) ||
          a.vehicleRegistration.toLowerCase().includes(q) ||
          `${a.vehicleMake} ${a.vehicleModel}`.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortField === 'appointmentDate') {
          const cmp = `${a.appointmentDate} ${a.appointmentStartTime}`.localeCompare(
            `${b.appointmentDate} ${b.appointmentStartTime}`
          );
          return cmp * dir;
        }
        if (sortField === 'customerName') return a.customerName.localeCompare(b.customerName) * dir;
        if (sortField === 'bookingReference') return a.bookingReference.localeCompare(b.bookingReference) * dir;
        if (sortField === 'status') return a.status.localeCompare(b.status) * dir;
        return (a.createdAt || '').localeCompare(b.createdAt || '') * dir;
      });
  }, [appointments, search, statusFilter, serviceFilter, dateFilter, sortField, sortAsc]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const openWhatsAppComposer = (appt: Appointment, forcedTemplate?: WhatsAppTemplateKey) => {
    const tpl: WhatsAppTemplateKey =
      forcedTemplate ||
      (appt.status === 'confirmed'
        ? 'confirmed'
        : appt.status === 'rejected'
        ? 'rejected'
        : appt.status === 'rescheduled'
        ? 'rescheduled'
        : appt.status === 'cancelled'
        ? 'cancelled'
        : 'received');
    setWhatsappTarget(appt);
    setWhatsappTemplate(tpl);
    setWhatsappMessageDraft(generateWhatsAppMessage(appt, tpl));
  };

  const handleApprove = async (appt: Appointment) => {
    if (!profile || !canManageAppointments) return;
    setActionBusy(true);
    try {
      const assignedEmp =
        inspectorDirectory.find((i) => i.uid === selectedInspectorId)?.employee || null;
      await approveAppointment(appt, profile, assignedEmp);
      showToast('success', 'Appointment Confirmed', `${appt.bookingReference} is now confirmed.`);
      openWhatsAppComposer({ ...appt, status: 'confirmed' }, 'confirmed');
    } catch (err) {
      showToast('error', 'Approval Failed', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitReasonModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reasonModal || !canManageAppointments) return;
    if (!reasonText.trim()) {
      showToast('warning', 'Reason Required', 'Please enter a reason before continuing.');
      return;
    }
    setActionBusy(true);
    try {
      if (reasonModal.mode === 'reject') {
        await rejectAppointment(reasonModal.appointment, reasonText, profile);
        showToast(
          'info',
          'Appointment Rejected',
          `${reasonModal.appointment.bookingReference} rejected and slot released.`
        );
      } else {
        await cancelAppointment(
          reasonModal.appointment,
          reasonText,
          profile,
          releaseSlotOnCancel
        );
        showToast(
          'info',
          'Appointment Cancelled',
          `${reasonModal.appointment.bookingReference} cancelled${
            releaseSlotOnCancel ? ' and slot released.' : '.'
          }`
        );
      }
      setReasonModal(null);
      setReasonText('');
    } catch (err) {
      showToast('error', 'Update Failed', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const openRescheduleModal = async (appt: Appointment) => {
    setRescheduleTarget(appt);
    setRescheduleNewDate('');
    setRescheduleNewTime('');
    setRescheduleSlots([]);
    setRescheduleReason('');
    setLoadingRescheduleAvail(true);
    try {
      const summaries = await getDateAvailabilitySummary(bookingSettings, blockedDates);
      setRescheduleDates(summaries.filter((d) => d.status === 'available'));
    } catch (err) {
      showToast('error', 'Availability Error', getFriendlyErrorMessage(err));
    } finally {
      setLoadingRescheduleAvail(false);
    }
  };

  const handleSelectRescheduleDate = async (date: string) => {
    setRescheduleNewDate(date);
    setRescheduleNewTime('');
    if (!date) {
      setRescheduleSlots([]);
      return;
    }
    setLoadingRescheduleAvail(true);
    try {
      const slots = await getSlotsForDate(date, bookingSettings, blockedDates);
      setRescheduleSlots(slots.filter((s) => s.available));
    } catch (err) {
      showToast('error', 'Slot Load Error', getFriendlyErrorMessage(err));
    } finally {
      setLoadingRescheduleAvail(false);
    }
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !rescheduleTarget || !rescheduleNewDate || !rescheduleNewTime) return;
    setActionBusy(true);
    try {
      await rescheduleAppointment(
        rescheduleTarget,
        rescheduleNewDate,
        rescheduleNewTime,
        rescheduleReason,
        profile
      );
      showToast(
        'success',
        'Appointment Rescheduled',
        `${rescheduleTarget.bookingReference} moved to ${rescheduleNewDate} at ${rescheduleNewTime}.`
      );
      setRescheduleTarget(null);
    } catch (err) {
      showToast('error', 'Reschedule Failed', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignInspector = async (appt: Appointment) => {
    if (!profile || !canManageAppointments) return;
    const match = inspectorDirectory.find((i) => i.uid === selectedInspectorId);
    if (!match) {
      showToast('warning', 'Select Inspector', 'Choose an active inspector from the list.');
      return;
    }
    setActionBusy(true);
    try {
      await assignInspectorToAppointment(appt, match.employee, profile);
      showToast('success', 'Inspector Assigned', `${match.employee.displayName} assigned to ${appt.bookingReference}.`);
    } catch (err) {
      showToast('error', 'Assignment Failed', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveNotes = async (appt: Appointment) => {
    if (!profile || !canManageAppointments) return;
    setSavingNotes(true);
    try {
      await updateAppointmentInternalNotes(appt, internalNotesDraft, profile);
      showToast('success', 'Notes Saved', 'Internal employee notes updated.');
    } catch (err) {
      showToast('error', 'Save Failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingNotes(false);
    }
  };

  const handleMarkCompleted = async (appt: Appointment) => {
    if (!profile || !canManageAppointments) return;
    setActionBusy(true);
    try {
      await markAppointmentCompleted(appt, profile);
      showToast('success', 'Appointment Completed', `${appt.bookingReference} marked as completed.`);
    } catch (err) {
      showToast('error', 'Update Failed', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartInspection = async (appt: Appointment) => {
    if (!profile) return;
    if (appt.linkedInspectionId) {
      navigate(`/inspections/${appt.linkedInspectionId}`);
      return;
    }
    setActionBusy(true);
    try {
      const { inspectionId } = await startInspectionFromAppointment(appt, profile);
      showToast(
        'success',
        'Inspection Created',
        `Vehicle and inspection workspace prepared for ${appt.bookingReference}.`
      );
      navigate(`/inspections/${inspectionId}`);
    } catch (err) {
      showToast('error', 'Unable to Start Inspection', getFriendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading appointments from Firestore..." fullPage />;
  if (error) return <ErrorState message={error} />;

  const dubaiToday = getDubaiNow().date;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isTechOnly ? 'My Assigned Appointments' : 'Appointment Management'}
          </h1>
          <p className="page-subtitle">
            Review online customer bookings, manage UAE time slots, send WhatsApp confirmations, and start inspections
          </p>
        </div>
        <div className="page-actions">
          <Link to="/book-appointment" target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            <ExternalLink size={15} />
            Public Booking Page
          </Link>
          {canManageBookingSettings && (
            <Link to="/booking-settings" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              <Settings size={15} />
              Booking Settings
            </Link>
          )}
        </div>
      </div>

      {/* Real Firestore KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total</div>
            <div className="kpi-value">{stats.total}</div>
          </div>
          <div className="kpi-icon"><Calendar size={20} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Pending Approval</div>
            <div className="kpi-value">{stats.pending}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
            <Clock size={20} />
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Confirmed</div>
            <div className="kpi-value">{stats.confirmed}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Completed</div>
            <div className="kpi-value">{stats.completed}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--info-bg)', color: 'var(--info-text)' }}>
            <ClipboardCheck size={20} />
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Cancelled</div>
            <div className="kpi-value">{stats.cancelled}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--neutral-bg)', color: 'var(--neutral-text)' }}>
            <XCircle size={20} />
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Rejected</div>
            <div className="kpi-value">{stats.rejected}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>
            <XCircle size={20} />
          </div>
        </div>
      </div>

      {/* Appointments Table */}
      <div className="card">
        <div className="table-toolbar">
          <div className="table-filters">
            <div style={{ position: 'relative', minWidth: 240 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="search"
                className="form-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search ref, customer, phone, plate..."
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
              <option value="pending">Pending ({stats.pending})</option>
              <option value="confirmed">Confirmed ({stats.confirmed})</option>
              <option value="rescheduled">Rescheduled ({stats.rescheduled})</option>
              <option value="completed">Completed ({stats.completed})</option>
              <option value="cancelled">Cancelled ({stats.cancelled})</option>
              <option value="rejected">Rejected ({stats.rejected})</option>
            </select>

            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={serviceFilter}
              onChange={(e) => {
                setServiceFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Services</option>
              {serviceOptions.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            <input
              type="date"
              className="form-input"
              style={{ width: 'auto' }}
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by appointment date"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setDateFilter(dateFilter === dubaiToday ? '' : dubaiToday);
                setPage(1);
              }}
            >
              {dateFilter === dubaiToday ? 'Show All Dates' : 'Today (Dubai)'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Calendar size={24} />}
            title="No appointments found"
            description={
              appointments.length === 0
                ? 'Customer booking requests submitted from /book-appointment will appear here in real time.'
                : 'No appointments match your current search or filter criteria.'
            }
          />
        ) : (
          <>
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('bookingReference')} style={{ cursor: 'pointer' }}>
                      Booking Ref <ArrowUpDown size={12} />
                    </th>
                    <th onClick={() => handleSort('customerName')} style={{ cursor: 'pointer' }}>
                      Customer <ArrowUpDown size={12} />
                    </th>
                    <th>Phone</th>
                    <th>Vehicle</th>
                    <th>Service</th>
                    <th onClick={() => handleSort('appointmentDate')} style={{ cursor: 'pointer' }}>
                      Date <ArrowUpDown size={12} />
                    </th>
                    <th>Time</th>
                    <th>Assigned Inspector</th>
                    <th onClick={() => handleSort('status')} style={{ cursor: 'pointer' }}>
                      Status <ArrowUpDown size={12} />
                    </th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((appt) => (
                    <tr key={appt.id}>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 4px', fontWeight: 700, color: 'var(--blue-600)' }}
                          onClick={() => setSelectedId(appt.id)}
                        >
                          {appt.bookingReference}
                        </button>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{appt.customerName}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{appt.emirate}</div>
                      </td>
                      <td>{appt.customerPhone}</td>
                      <td>
                        <div>{appt.vehicleYear} {appt.vehicleMake} {appt.vehicleModel}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {appt.vehicleRegistration}
                        </div>
                      </td>
                      <td>{appt.serviceName}</td>
                      <td>{formatYmdDisplay(appt.appointmentDate)}</td>
                      <td>{formatSlotRange12h(appt.appointmentStartTime, appt.appointmentEndTime)}</td>
                      <td>{appt.assignedInspectorName || <span style={{ color: 'var(--text-muted)' }}>Unassigned</span>}</td>
                      <td><StatusBadge value={appt.status} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSelectedId(appt.id)}
                            title="View appointment details"
                          >
                            <Eye size={14} />
                            Details
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openWhatsAppComposer(appt)}
                            title="Send WhatsApp Message"
                            style={{ color: '#15803d' }}
                          >
                            <MessageCircle size={15} />
                          </button>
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

      {/* Appointment Details Modal */}
      <Modal
        open={Boolean(selectedAppointment)}
        onClose={() => setSelectedId(null)}
        title={
          selectedAppointment
            ? `Appointment ${selectedAppointment.bookingReference}`
            : 'Appointment Details'
        }
        size="lg"
      >
        {selectedAppointment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Header Status & Quick Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                padding: 14,
                background: 'var(--bg-surface-subtle)',
                borderRadius: 10,
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <StatusBadge value={selectedAppointment.status} />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  {formatYmdDisplay(selectedAppointment.appointmentDate)} ·{' '}
                  {formatSlotRange12h(
                    selectedAppointment.appointmentStartTime,
                    selectedAppointment.appointmentEndTime
                  )}{' '}
                  ({selectedAppointment.timezone})
                </span>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ borderColor: '#16a34a', color: '#15803d' }}
                onClick={() => openWhatsAppComposer(selectedAppointment)}
              >
                <MessageCircle size={15} />
                SEND WHATSAPP MESSAGE
              </button>
            </div>

            {/* Workflow Action Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {canManageAppointments &&
                (selectedAppointment.status === 'pending' ||
                  selectedAppointment.status === 'rescheduled') && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={actionBusy}
                    onClick={() => void handleApprove(selectedAppointment)}
                  >
                    <CheckCircle2 size={15} />
                    Approve Booking
                  </button>
                )}

              {canManageAppointments &&
                (selectedAppointment.status === 'pending' ||
                  selectedAppointment.status === 'rescheduled') && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={actionBusy}
                    onClick={() => {
                      setReasonText('');
                      setReasonModal({ mode: 'reject', appointment: selectedAppointment });
                    }}
                  >
                    <XCircle size={15} />
                    Reject
                  </button>
                )}

              {canManageAppointments &&
                (selectedAppointment.status === 'pending' ||
                  selectedAppointment.status === 'confirmed' ||
                  selectedAppointment.status === 'rescheduled') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() => void openRescheduleModal(selectedAppointment)}
                  >
                    <CalendarClock size={15} />
                    Reschedule
                  </button>
                )}

              {canManageAppointments &&
                (selectedAppointment.status === 'pending' ||
                  selectedAppointment.status === 'confirmed' ||
                  selectedAppointment.status === 'rescheduled') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() => {
                      setReasonText('');
                      setReleaseSlotOnCancel(true);
                      setReasonModal({ mode: 'cancel', appointment: selectedAppointment });
                    }}
                  >
                    <XCircle size={15} />
                    Cancel Booking
                  </button>
                )}

              {canManageAppointments &&
                (selectedAppointment.status === 'confirmed' ||
                  selectedAppointment.status === 'rescheduled') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionBusy}
                    onClick={() => void handleMarkCompleted(selectedAppointment)}
                  >
                    <CheckCircle2 size={15} />
                    Mark Completed
                  </button>
                )}

              {(selectedAppointment.status === 'confirmed' ||
                selectedAppointment.status === 'rescheduled' ||
                selectedAppointment.linkedInspectionId) &&
                (canManageAppointments || can('conductInspections')) && (
                  <button
                    type="button"
                    className="btn btn-navy btn-sm"
                    disabled={actionBusy}
                    onClick={() => void handleStartInspection(selectedAppointment)}
                  >
                    <Play size={15} />
                    {selectedAppointment.linkedInspectionId
                      ? `Open Inspection (${selectedAppointment.linkedInspectionReportNumber || 'View'})`
                      : 'START INSPECTION'}
                  </button>
                )}
            </div>

            {/* Info Grid */}
            <div className="grid-2" style={{ gap: 14 }}>
              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.88rem', marginBottom: 8 }}>Customer Information</h3>
                <p style={{ fontSize: '0.86rem' }}><strong>Name:</strong> {selectedAppointment.customerName}</p>
                <p style={{ fontSize: '0.86rem' }}><strong>Phone:</strong> {selectedAppointment.customerPhone}</p>
                <p style={{ fontSize: '0.86rem' }}><strong>WhatsApp:</strong> {selectedAppointment.whatsappNumber}</p>
                <p style={{ fontSize: '0.86rem' }}><strong>Email:</strong> {selectedAppointment.customerEmail}</p>
                {selectedAppointment.customerNotes && (
                  <p style={{ fontSize: '0.86rem', marginTop: 6 }}>
                    <strong>Customer Notes:</strong> {selectedAppointment.customerNotes}
                  </p>
                )}
              </div>

              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.88rem', marginBottom: 8 }}>Vehicle Information</h3>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Vehicle:</strong> {selectedAppointment.vehicleYear} {selectedAppointment.vehicleMake}{' '}
                  {selectedAppointment.vehicleModel}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Registration:</strong> {selectedAppointment.vehicleRegistration}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Specs:</strong> {selectedAppointment.fuelType} · {selectedAppointment.transmission}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Mileage:</strong> {selectedAppointment.mileage.toLocaleString()} km
                </p>
                {selectedAppointment.vehicleNotes && (
                  <p style={{ fontSize: '0.86rem', marginTop: 6 }}>
                    <strong>Notes:</strong> {selectedAppointment.vehicleNotes}
                  </p>
                )}
              </div>

              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.88rem', marginBottom: 8 }}>
                  <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Inspection Location
                </h3>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Emirate / City:</strong> {selectedAppointment.emirate} — {selectedAppointment.city}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Area / Building:</strong> {selectedAppointment.area}, {selectedAppointment.building}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Address:</strong> {selectedAppointment.inspectionAddress}
                </p>
                {selectedAppointment.locationInstructions && (
                  <p style={{ fontSize: '0.86rem', marginTop: 6 }}>
                    <strong>Instructions:</strong> {selectedAppointment.locationInstructions}
                  </p>
                )}
              </div>

              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.88rem', marginBottom: 8 }}>
                  <FileText size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Service &amp; Review Details
                </h3>
                <p style={{ fontSize: '0.86rem' }}><strong>Service:</strong> {selectedAppointment.serviceName}</p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Price:</strong>{' '}
                  {selectedAppointment.servicePrice !== null
                    ? formatCurrency(selectedAppointment.servicePrice, selectedAppointment.serviceCurrency)
                    : 'Not specified'}
                </p>
                <p style={{ fontSize: '0.86rem' }}>
                  <strong>Submitted:</strong> {formatDateTime(selectedAppointment.createdAt)}
                </p>
                {selectedAppointment.reviewedByName && (
                  <p style={{ fontSize: '0.86rem' }}>
                    <strong>Reviewed By:</strong> {selectedAppointment.reviewedByName} ({formatDateTime(selectedAppointment.reviewedAt)})
                  </p>
                )}
                {selectedAppointment.rejectionReason && (
                  <p style={{ fontSize: '0.86rem', color: 'var(--danger-text)', marginTop: 4 }}>
                    <strong>Rejection Reason:</strong> {selectedAppointment.rejectionReason}
                  </p>
                )}
                {selectedAppointment.cancellationReason && (
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    <strong>Cancellation Reason:</strong> {selectedAppointment.cancellationReason}
                  </p>
                )}
              </div>
            </div>

            {/* Inspector Assignment (Authorized management only) */}
            {canManageAppointments && (
              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.9rem', marginBottom: 10 }}>
                  <UserCheck size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Inspector Assignment
                </h3>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    className="form-select"
                    style={{ flex: 1, minWidth: 240 }}
                    value={selectedInspectorId}
                    onChange={(e) => setSelectedInspectorId(e.target.value)}
                  >
                    <option value="">— Select Available Inspector —</option>
                    {inspectorDirectory.map((entry) => {
                      const sameDayConflicts = entry.assignedAppointments.filter(
                        (a) =>
                          a.appointmentDate === selectedAppointment.appointmentDate &&
                          a.id !== selectedAppointment.id
                      );
                      return (
                        <option key={entry.uid} value={entry.uid}>
                          {entry.employee.displayName} ({entry.employee.role.replace(/_/g, ' ')}) —{' '}
                          {entry.activeAssignedCount} active | {sameDayConflicts.length} on{' '}
                          {selectedAppointment.appointmentDate}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={actionBusy || !selectedInspectorId}
                    onClick={() => void handleAssignInspector(selectedAppointment)}
                  >
                    Assign Inspector
                  </button>
                </div>

                {selectedInspectorId && (
                  <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {(() => {
                      const info = inspectorDirectory.find((i) => i.uid === selectedInspectorId);
                      if (!info) return null;
                      const dayAppts = info.assignedAppointments.filter(
                        (a) => a.appointmentDate === selectedAppointment.appointmentDate
                      );
                      return (
                        <div>
                          <strong>{info.employee.displayName}</strong> · Active assignments:{' '}
                          {info.activeAssignedCount} · Schedule on {selectedAppointment.appointmentDate}:{' '}
                          {dayAppts.length === 0
                            ? 'Free all day'
                            : dayAppts
                                .map((a) => `${a.appointmentStartTime} (${a.bookingReference})`)
                                .join(', ')}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* Internal Employee Notes */}
            {canManageAppointments && (
              <div className="card" style={{ padding: 14 }}>
                <h3 style={{ fontSize: '0.9rem', marginBottom: 8 }}>Internal Employee Notes</h3>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Private operational notes (never visible to customers)..."
                  value={internalNotesDraft}
                  onChange={(e) => setInternalNotesDraft(e.target.value)}
                />
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={savingNotes}
                    onClick={() => void handleSaveNotes(selectedAppointment)}
                  >
                    <Save size={14} />
                    {savingNotes ? 'Saving...' : 'Save Internal Notes'}
                  </button>
                </div>
              </div>
            )}

            {/* Booking History */}
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ fontSize: '0.9rem', marginBottom: 10 }}>Booking History</h3>
              {!selectedAppointment.bookingHistory || selectedAppointment.bookingHistory.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No history entries recorded.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedAppointment.bookingHistory.map((h, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: '0.82rem',
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-surface-subtle)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong>{h.action.replace(/_/g, ' ')}</strong>
                        <span style={{ color: 'var(--text-muted)' }}>{formatDateTime(h.timestamp)}</span>
                      </div>
                      <div>By {h.actorName}{h.note ? ` — ${h.note}` : ''}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Reject / Cancel Reason Modal */}
      <Modal
        open={Boolean(reasonModal)}
        onClose={() => setReasonModal(null)}
        title={reasonModal?.mode === 'reject' ? 'Reject Appointment Request' : 'Cancel Appointment'}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReasonModal(null)} disabled={actionBusy}>
              Back
            </button>
            <button
              type="submit"
              form="reason-form"
              className="btn btn-danger"
              disabled={actionBusy}
            >
              {actionBusy
                ? 'Updating...'
                : reasonModal?.mode === 'reject'
                ? 'Confirm Rejection'
                : 'Confirm Cancellation'}
            </button>
          </>
        }
      >
        <form id="reason-form" onSubmit={handleSubmitReasonModal} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">
              {reasonModal?.mode === 'reject' ? 'Rejection Reason *' : 'Cancellation Reason *'}
            </label>
            <textarea
              className="form-textarea"
              rows={3}
              required
              placeholder="Enter a clear reason for the audit trail and customer communication..."
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
            />
          </div>
          {reasonModal?.mode === 'cancel' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={releaseSlotOnCancel}
                onChange={(e) => setReleaseSlotOnCancel(e.target.checked)}
              />
              <span>Release reserved time slot so other customers can book it</span>
            </label>
          )}
        </form>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={
          rescheduleTarget
            ? `Reschedule ${rescheduleTarget.bookingReference}`
            : 'Reschedule Appointment'
        }
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRescheduleTarget(null)} disabled={actionBusy}>
              Cancel
            </button>
            <button
              type="submit"
              form="reschedule-form"
              className="btn btn-primary"
              disabled={actionBusy || !rescheduleNewDate || !rescheduleNewTime}
            >
              {actionBusy ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </>
        }
      >
        <form id="reschedule-form" onSubmit={handleConfirmReschedule} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">Available Dates (Asia/Dubai) *</label>
            <select
              className="form-select"
              value={rescheduleNewDate}
              onChange={(e) => void handleSelectRescheduleDate(e.target.value)}
              disabled={loadingRescheduleAvail}
              required
            >
              <option value="">— Select available date —</option>
              {rescheduleDates.map((d) => (
                <option key={d.date} value={d.date}>
                  {formatYmdDisplay(d.date)} ({d.availableCount} open slot{d.availableCount === 1 ? '' : 's'})
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label">Available Time Slots *</label>
            <select
              className="form-select"
              value={rescheduleNewTime}
              onChange={(e) => setRescheduleNewTime(e.target.value)}
              disabled={!rescheduleNewDate || loadingRescheduleAvail}
              required
            >
              <option value="">— Select available slot —</option>
              {rescheduleSlots.map((s) => (
                <option key={s.slotId} value={s.startTime}>
                  {s.label} ({s.remaining} left)
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label">Reschedule Note / Reason</label>
            <input
              className="form-input"
              placeholder="e.g. Customer requested afternoon slot"
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
            />
          </div>
        </form>
      </Modal>

      {/* Manual WhatsApp Composer Modal */}
      <Modal
        open={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        title={
          whatsappTarget
            ? `Send WhatsApp Message — ${whatsappTarget.customerName}`
            : 'Send WhatsApp Message'
        }
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setWhatsappTarget(null)}>
              Close
            </button>
            {whatsappTarget && (
              <a
                href={buildWhatsAppUrl(whatsappTarget.whatsappNumber, whatsappMessageDraft)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                style={{ background: '#16a34a', textDecoration: 'none' }}
              >
                <MessageCircle size={16} />
                SEND WHATSAPP MESSAGE
              </a>
            )}
          </>
        }
      >
        {whatsappTarget && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              <strong>Recipient WhatsApp:</strong> {whatsappTarget.whatsappNumber} ·{' '}
              <strong>Ref:</strong> {whatsappTarget.bookingReference}
            </div>
            <div className="form-field">
              <label className="form-label">Message Template</label>
              <select
                className="form-select"
                value={whatsappTemplate}
                onChange={(e) => {
                  const nextTpl = e.target.value as WhatsAppTemplateKey;
                  setWhatsappTemplate(nextTpl);
                  setWhatsappMessageDraft(generateWhatsAppMessage(whatsappTarget, nextTpl));
                }}
              >
                <option value="received">Booking Received</option>
                <option value="confirmed">Booking Confirmed</option>
                <option value="rejected">Booking Rejected</option>
                <option value="rescheduled">Appointment Rescheduled</option>
                <option value="cancelled">Appointment Cancelled</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Message Preview (Editable)</label>
              <textarea
                className="form-textarea"
                rows={11}
                value={whatsappMessageDraft}
                onChange={(e) => setWhatsappMessageDraft(e.target.value)}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
