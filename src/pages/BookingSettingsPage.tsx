import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarOff,
  Edit2,
  MapPin,
  Plus,
  Save,
  Trash2,
  Wrench,
} from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  blockDate,
  createBookingService,
  createServiceableLocation,
  deleteServiceableLocation,
  getBookingSettings,
  listBlockedDates,
  listBookingServices,
  listServiceableLocations,
  saveBookingSettings,
  unblockDate,
  updateBookingService,
  updateServiceableLocation,
} from '../services/bookingSettingsService';
import type {
  BookingSettings,
  InspectionServiceItem,
  ServiceableLocation,
} from '../types/models';
import {
  DAY_NAMES_FULL,
  DEFAULT_BOOKING_SETTINGS,
  formatYmdDisplay,
  getDubaiNow,
  UAE_EMIRATES,
} from '../utils/bookingTime';
import { formatCurrency } from '../utils/dateUtils';
import { getFriendlyErrorMessage } from '../utils/errorHandling';

export const BookingSettingsPage: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [settings, services, locations, blockedDates] = await Promise.all([
      getBookingSettings(),
      listBookingServices(false),
      listServiceableLocations(false),
      listBlockedDates(),
    ]);
    return { settings, services, locations, blockedDates };
  }, []);

  const [form, setForm] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  // Service Modal
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<InspectionServiceItem | null>(null);
  const [svcName, setSvcName] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcDuration, setSvcDuration] = useState(60);
  const [svcPrice, setSvcPrice] = useState('');
  const [svcCurrency, setSvcCurrency] = useState('AED');
  const [svcActive, setSvcActive] = useState(true);
  const [savingService, setSavingService] = useState(false);

  // Location Modal
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<ServiceableLocation | null>(null);
  const [locEmirate, setLocEmirate] = useState<string>('Dubai');
  const [locCity, setLocCity] = useState('');
  const [locArea, setLocArea] = useState('');
  const [locNotes, setLocNotes] = useState('');
  const [locActive, setLocActive] = useState(true);
  const [savingLocation, setSavingLocation] = useState(false);

  // Blocked Date Form
  const [blockDateVal, setBlockDateVal] = useState(() => getDubaiNow().date);
  const [blockType, setBlockType] = useState<'BLOCKED' | 'HOLIDAY' | 'CLOSURE'>('BLOCKED');
  const [blockReason, setBlockReason] = useState('');
  const [blockingDate, setBlockingDate] = useState(false);

  useEffect(() => {
    if (data?.settings) {
      setForm(data.settings);
    }
  }, [data?.settings]);

  const toggleWorkingDay = (dayIdx: number) => {
    setForm((prev) => {
      const exists = prev.workingDays.includes(dayIdx);
      const next = exists
        ? prev.workingDays.filter((d) => d !== dayIdx)
        : [...prev.workingDays, dayIdx].sort((a, b) => a - b);
      return { ...prev, workingDays: next };
    });
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (form.workingDays.length === 0) {
      showToast('warning', 'Working Days Required', 'Select at least one operating day.');
      return;
    }
    setSavingSettings(true);
    try {
      await saveBookingSettings(form, profile);
      showToast('success', 'Booking Settings Saved', 'Operating hours and booking window updated.');
      await reload();
    } catch (err) {
      showToast('error', 'Save Failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const openServiceModal = (svc: InspectionServiceItem | null) => {
    setEditingService(svc);
    setSvcName(svc?.name || '');
    setSvcDesc(svc?.description || '');
    setSvcDuration(svc?.durationMinutes || form.slotDurationMinutes || 60);
    setSvcPrice(svc && svc.price !== null && svc.price !== undefined ? String(svc.price) : '');
    setSvcCurrency(svc?.currency || form.currency || 'AED');
    setSvcActive(svc ? svc.isActive : true);
    setServiceModalOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !svcName.trim()) return;
    setSavingService(true);
    try {
      const parsedPrice = svcPrice.trim() === '' ? null : Number(svcPrice);
      if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
        throw new Error('Price must be a valid non-negative number.');
      }

      if (editingService) {
        await updateBookingService(
          editingService.id,
          {
            name: svcName,
            description: svcDesc,
            durationMinutes: Number(svcDuration),
            price: parsedPrice,
            currency: svcCurrency,
            isActive: svcActive,
          },
          profile
        );
        showToast('success', 'Service Updated', `${svcName} updated.`);
      } else {
        await createBookingService(
          {
            name: svcName,
            description: svcDesc,
            durationMinutes: Number(svcDuration),
            price: parsedPrice,
            currency: svcCurrency,
            isActive: svcActive,
          },
          profile
        );
        showToast('success', 'Service Created', `${svcName} added to booking catalog.`);
      }
      setServiceModalOpen(false);
      await reload();
    } catch (err) {
      showToast('error', 'Service Save Failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingService(false);
    }
  };

  const handleToggleServiceActive = async (svc: InspectionServiceItem) => {
    if (!profile) return;
    try {
      await updateBookingService(svc.id, { isActive: !svc.isActive }, profile);
      showToast(
        'info',
        svc.isActive ? 'Service Deactivated' : 'Service Activated',
        `${svc.name} is now ${svc.isActive ? 'hidden from' : 'visible on'} the booking page.`
      );
      await reload();
    } catch (err) {
      showToast('error', 'Update Failed', getFriendlyErrorMessage(err));
    }
  };

  const openLocationModal = (loc: ServiceableLocation | null) => {
    setEditingLocation(loc);
    setLocEmirate(loc?.emirate || 'Dubai');
    setLocCity(loc?.city || '');
    setLocArea(loc?.area || '');
    setLocNotes(loc?.notes || '');
    setLocActive(loc ? loc.isActive : true);
    setLocationModalOpen(true);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !locCity.trim()) return;
    setSavingLocation(true);
    try {
      if (editingLocation) {
        await updateServiceableLocation(
          editingLocation.id,
          {
            country: 'United Arab Emirates',
            emirate: locEmirate,
            city: locCity.trim(),
            area: locArea.trim(),
            notes: locNotes.trim(),
            isActive: locActive,
          },
          profile
        );
        showToast('success', 'Location Updated', `${locEmirate} — ${locCity} updated.`);
      } else {
        await createServiceableLocation(
          {
            country: 'United Arab Emirates',
            emirate: locEmirate,
            city: locCity.trim(),
            area: locArea.trim(),
            notes: locNotes.trim(),
            isActive: locActive,
          },
          profile
        );
        showToast('success', 'Location Added', `${locEmirate} — ${locCity} enabled.`);
      }
      setLocationModalOpen(false);
      await reload();
    } catch (err) {
      showToast('error', 'Location Save Failed', getFriendlyErrorMessage(err));
    } finally {
      setSavingLocation(false);
    }
  };

  const handleToggleLocationActive = async (loc: ServiceableLocation) => {
    if (!profile) return;
    try {
      await updateServiceableLocation(loc.id, { isActive: !loc.isActive }, profile);
      showToast('info', 'Location Updated', `${loc.city} ${loc.isActive ? 'disabled' : 'enabled'}.`);
      await reload();
    } catch (err) {
      showToast('error', 'Update Failed', getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteLocation = async (loc: ServiceableLocation) => {
    if (!profile) return;
    try {
      await deleteServiceableLocation(loc.id, profile);
      showToast('info', 'Location Removed', `${loc.emirate} — ${loc.city} deleted.`);
      await reload();
    } catch (err) {
      showToast('error', 'Delete Failed', getFriendlyErrorMessage(err));
    }
  };

  const handleBlockDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !blockDateVal) return;
    setBlockingDate(true);
    try {
      await blockDate(
        {
          date: blockDateVal,
          reason: blockReason.trim() || 'Business closure',
          type: blockType,
        },
        profile
      );
      setBlockReason('');
      showToast('success', 'Date Blocked', `${blockDateVal} marked unavailable.`);
      await reload();
    } catch (err) {
      showToast('error', 'Failed to Block Date', getFriendlyErrorMessage(err));
    } finally {
      setBlockingDate(false);
    }
  };

  const handleUnblockDate = async (date: string) => {
    if (!profile) return;
    try {
      await unblockDate(date, profile);
      showToast('info', 'Date Unblocked', `${date} is now open per operating schedule.`);
      await reload();
    } catch (err) {
      showToast('error', 'Failed to Unblock Date', getFriendlyErrorMessage(err));
    }
  };

  if (loading) return <LoadingSpinner label="Loading booking configuration..." fullPage />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const services = data?.services || [];
  const locations = data?.locations || [];
  const blockedDates = data?.blockedDates || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/appointments" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', marginBottom: 6 }}>
            <ArrowLeft size={14} />
            Back to Appointments
          </Link>
          <h1 className="page-title">Online Booking Settings</h1>
          <p className="page-subtitle">
            Configure UAE operating hours, slot capacity, inspection services, serviceable locations, and blocked dates
          </p>
        </div>
        <div className="page-actions">
          <button type="submit" form="booking-schedule-form" className="btn btn-primary" disabled={savingSettings}>
            <Save size={16} />
            {savingSettings ? 'Saving...' : 'Save Schedule Settings'}
          </button>
        </div>
      </div>

      {/* Schedule & Operating Hours */}
      <form id="booking-schedule-form" onSubmit={handleSaveSchedule} className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Operating Schedule &amp; Booking Window</h2>
            <p className="card-subtitle">Controls public availability calculation on /book-appointment</p>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            Online Booking Enabled
          </label>
        </div>

        <div className="form-grid">
          <div className="form-field">
            <label className="form-label">Timezone</label>
            <input
              className="form-input"
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Default Currency</label>
            <input
              className="form-input"
              value={form.currency}
              maxLength={5}
              onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Opening Time (24h)</label>
            <input
              type="time"
              className="form-input"
              value={form.openingTime}
              onChange={(e) => setForm({ ...form, openingTime: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Closing Time (24h)</label>
            <input
              type="time"
              className="form-input"
              value={form.closingTime}
              onChange={(e) => setForm({ ...form, closingTime: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Slot Duration (Minutes)</label>
            <input
              type="number"
              min={15}
              max={240}
              step={15}
              className="form-input"
              value={form.slotDurationMinutes}
              onChange={(e) => setForm({ ...form, slotDurationMinutes: Number(e.target.value) })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Advance Booking Limit (Days)</label>
            <input
              type="number"
              min={1}
              max={90}
              className="form-input"
              value={form.advanceBookingDays}
              onChange={(e) => setForm({ ...form, advanceBookingDays: Number(e.target.value) })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Default Slot Capacity</label>
            <input
              type="number"
              min={1}
              max={20}
              className="form-input"
              value={form.defaultSlotCapacity}
              onChange={(e) => setForm({ ...form, defaultSlotCapacity: Number(e.target.value) })}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Public Brand Name</label>
            <input
              className="form-input"
              value={form.companyName || ''}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="AutoInspect"
            />
          </div>
          <div className="form-field">
            <label className="form-label">Public Contact Phone</label>
            <input
              className="form-input"
              value={form.publicPhone || ''}
              onChange={(e) => setForm({ ...form, publicPhone: e.target.value })}
              placeholder="+971 ..."
            />
          </div>
          <div className="form-field">
            <label className="form-label">Public Contact Email</label>
            <input
              type="email"
              className="form-input"
              value={form.publicEmail || ''}
              onChange={(e) => setForm({ ...form, publicEmail: e.target.value })}
              placeholder="bookings@company.ae"
            />
          </div>
          <div className="form-field full">
            <label className="form-label">Public Operating Days</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {DAY_NAMES_FULL.map((dayName, idx) => (
                <label
                  key={dayName}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    background: form.workingDays.includes(idx) ? 'var(--blue-50)' : 'var(--bg-surface)',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.workingDays.includes(idx)}
                    onChange={() => toggleWorkingDay(idx)}
                  />
                  {dayName}
                </label>
              ))}
            </div>
          </div>
        </div>
      </form>

      {/* Inspection Services */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Inspection Services</h2>
            <p className="card-subtitle">Only active services appear on the customer booking page</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openServiceModal(null)}>
            <Plus size={15} />
            Add Service
          </button>
        </div>

        {services.length === 0 ? (
          <EmptyState
            icon={<Wrench size={24} />}
            title="No services configured"
            description="Create your first inspection service package to enable Step 1 on the customer booking page."
          />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Service Name</th>
                  <th>Duration</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => (
                  <tr key={svc.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{svc.name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{svc.description}</div>
                    </td>
                    <td>{svc.durationMinutes} mins</td>
                    <td>
                      {svc.price !== null && svc.price !== undefined
                        ? formatCurrency(svc.price, svc.currency || 'AED')
                        : 'Not set'}
                    </td>
                    <td>
                      <StatusBadge value={svc.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openServiceModal(svc)}
                        >
                          <Edit2 size={13} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void handleToggleServiceActive(svc)}
                        >
                          {svc.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Serviceable Locations */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Serviceable UAE Locations</h2>
            <p className="card-subtitle">Customers can only book enabled Emirates and cities</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openLocationModal(null)}>
            <Plus size={15} />
            Add Location
          </button>
        </div>

        {locations.length === 0 ? (
          <EmptyState
            icon={<MapPin size={24} />}
            title="No serviceable locations configured"
            description="Add UAE Emirates and cities where your team performs mobile inspections."
          />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Emirate</th>
                  <th>City / Zone</th>
                  <th>Default Area</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((loc) => (
                  <tr key={loc.id}>
                    <td><strong>{loc.emirate}</strong></td>
                    <td>{loc.city}</td>
                    <td>{loc.area || 'All areas'}</td>
                    <td><StatusBadge value={loc.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openLocationModal(loc)}
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void handleToggleLocationActive(loc)}
                        >
                          {loc.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger-text)' }}
                          onClick={() => void handleDeleteLocation(loc)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Blocked Dates, Holidays & Closures */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Blocked Dates, Holidays &amp; Closures</h2>
            <p className="card-subtitle">Dates listed here are disabled on the booking calendar</p>
          </div>
        </div>

        <form
          onSubmit={handleBlockDate}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18, alignItems: 'flex-end' }}
        >
          <div className="form-field">
            <label className="form-label">Date</label>
            <input
              type="date"
              className="form-input"
              value={blockDateVal}
              onChange={(e) => setBlockDateVal(e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Type</label>
            <select
              className="form-select"
              value={blockType}
              onChange={(e) => setBlockType(e.target.value as 'BLOCKED' | 'HOLIDAY' | 'CLOSURE')}
            >
              <option value="BLOCKED">Blocked Date</option>
              <option value="HOLIDAY">Public Holiday</option>
              <option value="CLOSURE">Temporary Closure</option>
            </select>
          </div>
          <div className="form-field" style={{ flex: 1, minWidth: 220 }}>
            <label className="form-label">Reason</label>
            <input
              className="form-input"
              placeholder="e.g. UAE National Day, Team Training"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-danger" disabled={blockingDate}>
            <CalendarOff size={15} />
            {blockingDate ? 'Blocking...' : 'Block Date'}
          </button>
        </form>

        {blockedDates.length === 0 ? (
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No dates are currently blocked.</p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Reason</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {blockedDates.map((bd) => (
                  <tr key={bd.date}>
                    <td><strong>{formatYmdDisplay(bd.date)}</strong> ({bd.date})</td>
                    <td><StatusBadge value="REJECTED" label={bd.type} /></td>
                    <td>{bd.reason}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleUnblockDate(bd.date)}
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Service Modal */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title={editingService ? 'Edit Inspection Service' : 'Add Inspection Service'}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setServiceModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="service-form" className="btn btn-primary" disabled={savingService}>
              {savingService ? 'Saving...' : 'Save Service'}
            </button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleSaveService} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">Service Name *</label>
            <input
              className="form-input"
              value={svcName}
              onChange={(e) => setSvcName(e.target.value)}
              placeholder="e.g. Comprehensive Pre-Purchase Inspection"
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Description</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={svcDesc}
              onChange={(e) => setSvcDesc(e.target.value)}
              placeholder="Describe what is covered in this inspection package..."
            />
          </div>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Duration (Minutes) *</label>
              <input
                type="number"
                min={15}
                className="form-input"
                value={svcDuration}
                onChange={(e) => setSvcDuration(Number(e.target.value))}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Price (Leave blank if TBD)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className="form-input"
                value={svcPrice}
                onChange={(e) => setSvcPrice(e.target.value)}
                placeholder="e.g. 350"
              />
            </div>
            <div className="form-field">
              <label className="form-label">Currency</label>
              <input
                className="form-input"
                maxLength={5}
                value={svcCurrency}
                onChange={(e) => setSvcCurrency(e.target.value.toUpperCase())}
              />
            </div>
            <div className="form-field" style={{ justifyContent: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={svcActive}
                  onChange={(e) => setSvcActive(e.target.checked)}
                />
                <span>Active on public booking page</span>
              </label>
            </div>
          </div>
        </form>
      </Modal>

      {/* Add/Edit Location Modal */}
      <Modal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        title={editingLocation ? 'Edit Serviceable Location' : 'Add Serviceable UAE Location'}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setLocationModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="location-form" className="btn btn-primary" disabled={savingLocation}>
              {savingLocation ? 'Saving...' : 'Save Location'}
            </button>
          </>
        }
      >
        <form id="location-form" onSubmit={handleSaveLocation} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">Emirate *</label>
            <select
              className="form-select"
              value={locEmirate}
              onChange={(e) => setLocEmirate(e.target.value)}
              required
            >
              {UAE_EMIRATES.map((em) => (
                <option key={em} value={em}>{em}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">City / Service Zone *</label>
            <input
              className="form-input"
              value={locCity}
              onChange={(e) => setLocCity(e.target.value)}
              placeholder="e.g. Dubai, Al Ain, Sharjah City"
              required
            />
          </div>
          <div className="form-field">
            <label className="form-label">Area / District (Optional)</label>
            <input
              className="form-input"
              value={locArea}
              onChange={(e) => setLocArea(e.target.value)}
              placeholder="e.g. All Areas, Downtown, JLT"
            />
          </div>
          <div className="form-field">
            <label className="form-label">Internal Notes</label>
            <input
              className="form-input"
              value={locNotes}
              onChange={(e) => setLocNotes(e.target.value)}
              placeholder="Optional coverage notes"
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={locActive}
              onChange={(e) => setLocActive(e.target.checked)}
            />
            <span>Location is active and bookable</span>
          </label>
        </form>
      </Modal>
    </div>
  );
};
