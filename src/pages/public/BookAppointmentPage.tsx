import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Mail,
  MapPin,
  Menu,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { StatusBadge } from '../../components/common/StatusBadge';
import {
  getDateAvailabilitySummary,
  getSlotsForDate,
  submitPublicBooking,
  type DateAvailabilitySummary,
  type PublicBookingResult,
  type TimeSlotAvailability,
} from '../../services/bookingService';
import {
  getBookingSettings,
  listBlockedDates,
  listBookingServices,
  listServiceableLocations,
} from '../../services/bookingSettingsService';
import type {
  BlockedDateRecord,
  BookingSettings,
  FuelType,
  InspectionServiceItem,
  ServiceableLocation,
  TransmissionType,
} from '../../types/models';
import {
  DAY_NAMES_SHORT,
  DEFAULT_BOOKING_SETTINGS,
  DUBAI_TIMEZONE,
  formatSlotRange12h,
  formatYmdDisplay,
  getDayOfWeekFromYmd,
  getDubaiNow,
  normalizePhoneNumber,
} from '../../utils/bookingTime';
import { formatCurrency } from '../../utils/dateUtils';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';

const STEPS = [
  { id: 1, label: 'Service', title: 'Select Inspection Service' },
  { id: 2, label: 'Vehicle', title: 'Vehicle Information' },
  { id: 3, label: 'Location', title: 'Inspection Location' },
  { id: 4, label: 'Date', title: 'Select Appointment Date' },
  { id: 5, label: 'Time Slot', title: 'Select Available Time Slot' },
  { id: 6, label: 'Details', title: 'Customer Information' },
  { id: 7, label: 'Review', title: 'Review & Submit' },
];

export const BookAppointmentPage: React.FC = () => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Live Firestore configuration
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [settings, setSettings] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS);
  const [services, setServices] = useState<InspectionServiceItem[]>([]);
  const [locations, setLocations] = useState<ServiceableLocation[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>([]);
  const [dateSummaries, setDateSummaries] = useState<DateAvailabilitySummary[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [daySlots, setDaySlots] = useState<TimeSlotAvailability[]>([]);

  // Wizard State
  const [step, setStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookingResult, setBookingResult] = useState<PublicBookingResult | null>(null);

  // Step 1: Service
  const [selectedServiceId, setSelectedServiceId] = useState('');

  // Step 2: Vehicle
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState<number>(new Date().getFullYear());
  const [vehicleRegistration, setVehicleRegistration] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('PETROL');
  const [transmission, setTransmission] = useState<TransmissionType>('AUTOMATIC');
  const [mileage, setMileage] = useState<string>('');
  const [vehicleNotes, setVehicleNotes] = useState('');

  // Step 3: Location
  const [selectedEmirate, setSelectedEmirate] = useState('');
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [area, setArea] = useState('');
  const [building, setBuilding] = useState('');
  const [inspectionAddress, setInspectionAddress] = useState('');
  const [locationInstructions, setLocationInstructions] = useState('');

  // Step 4 & 5: Date & Slot
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedStartTime, setSelectedStartTime] = useState('');

  // Step 6: Customer
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [whatsappSameAsMobile, setWhatsappSameAsMobile] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');

  // Step 7: Confirm checkbox
  const [confirmedDetails, setConfirmedDetails] = useState(false);

  const loadBookingConfiguration = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError(null);
    try {
      const [loadedSettings, loadedServices, loadedLocations, loadedBlocked] = await Promise.all([
        getBookingSettings(),
        listBookingServices(true),
        listServiceableLocations(true),
        listBlockedDates(),
      ]);
      setSettings(loadedSettings);
      setServices(loadedServices);
      setLocations(loadedLocations);
      setBlockedDates(loadedBlocked);

      const summaries = await getDateAvailabilitySummary(loadedSettings, loadedBlocked);
      setDateSummaries(summaries);
    } catch (err) {
      setConfigError(getFriendlyErrorMessage(err, 'Unable to load booking availability from Firebase.'));
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void loadBookingConfiguration();
  }, [loadBookingConfiguration]);

  const loadSlotsForSelectedDate = useCallback(
    async (dateStr: string) => {
      if (!dateStr) return;
      setLoadingSlots(true);
      setStepError(null);
      try {
        const slots = await getSlotsForDate(dateStr, settings, blockedDates);
        setDaySlots(slots);
      } catch (err) {
        setStepError(getFriendlyErrorMessage(err, 'Unable to load time slots for the selected date.'));
      } finally {
        setLoadingSlots(false);
      }
    },
    [settings, blockedDates]
  );

  useEffect(() => {
    if (selectedDate) {
      void loadSlotsForSelectedDate(selectedDate);
    }
  }, [selectedDate, loadSlotsForSelectedDate]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const emirates = useMemo(
    () => Array.from(new Set(locations.map((l) => l.emirate))).sort(),
    [locations]
  );

  const citiesForEmirate = useMemo(
    () => locations.filter((l) => l.emirate === selectedEmirate),
    [locations, selectedEmirate]
  );

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedLocationId) || null,
    [locations, selectedLocationId]
  );

  const selectedSlotObj = useMemo(
    () => daySlots.find((s) => s.startTime === selectedStartTime) || null,
    [daySlots, selectedStartTime]
  );

  // Align calendar grid so column 0 = Sun ... column 6 = Sat
  const calendarLeadingEmptyCount = useMemo(() => {
    if (dateSummaries.length === 0) return 0;
    return getDayOfWeekFromYmd(dateSummaries[0].date);
  }, [dateSummaries]);

  const dubaiNow = useMemo(() => getDubaiNow(), []);

  const validateCurrentStep = (): string | null => {
    if (step === 1) {
      if (!selectedServiceId || !selectedService) {
        return 'Please select an inspection service to continue.';
      }
    } else if (step === 2) {
      if (!vehicleMake.trim()) return 'Vehicle make is required.';
      if (!vehicleModel.trim()) return 'Vehicle model is required.';
      const maxYear = new Date().getFullYear() + 1;
      if (!Number.isFinite(vehicleYear) || vehicleYear < 1970 || vehicleYear > maxYear) {
        return `Please enter a valid manufacturing year (1970–${maxYear}).`;
      }
      if (!vehicleRegistration.trim() || vehicleRegistration.trim().length < 2) {
        return 'Registration / plate number is required.';
      }
      const miles = Number(mileage);
      if (mileage === '' || Number.isNaN(miles) || miles < 0) {
        return 'Please enter a valid current mileage.';
      }
    } else if (step === 3) {
      if (!selectedEmirate) return 'Please select an Emirate.';
      if (!selectedLocationId || !selectedLocation) {
        return 'Please select a serviceable city / zone.';
      }
      if (!area.trim()) return 'Area / community name is required.';
      if (!building.trim()) return 'Building or property name is required.';
      if (!inspectionAddress.trim()) return 'Complete inspection address is required.';
    } else if (step === 4) {
      if (!selectedDate) return 'Please choose an available appointment date.';
      const summary = dateSummaries.find((d) => d.date === selectedDate);
      if (!summary || summary.status !== 'available') {
        return summary?.reason || 'The selected date is not available.';
      }
    } else if (step === 5) {
      if (!selectedStartTime || !selectedSlotObj || !selectedSlotObj.available) {
        return 'Please select an available time slot.';
      }
    } else if (step === 6) {
      if (customerName.trim().length < 2) return 'Please enter your full name.';
      const phoneRes = normalizePhoneNumber(customerPhone);
      if (!phoneRes.valid) return phoneRes.error || 'Enter a valid mobile number.';
      const waRaw = whatsappSameAsMobile ? customerPhone : whatsappNumber;
      const waRes = normalizePhoneNumber(waRaw);
      if (!waRes.valid) return waRes.error || 'Enter a valid WhatsApp number.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
        return 'Please enter a valid email address.';
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = validateCurrentStep();
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    setStep((prev) => Math.min(7, prev + 1));
  };

  const handleBack = () => {
    setStepError(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmitBooking = async () => {
    setStepError(null);
    if (!confirmedDetails) {
      setStepError('Please confirm that your booking details are accurate before submitting.');
      return;
    }
    if (!selectedService || !selectedLocation || !selectedDate || !selectedStartTime) {
      setStepError('Some booking details are missing. Please review previous steps.');
      return;
    }

    setSubmitting(true);
    try {
      const waValue = whatsappSameAsMobile ? customerPhone : whatsappNumber;
      const result = await submitPublicBooking({
        serviceId: selectedService.id,
        locationId: selectedLocation.id,
        vehicleMake: vehicleMake.trim(),
        vehicleModel: vehicleModel.trim(),
        vehicleYear: Number(vehicleYear),
        vehicleRegistration: vehicleRegistration.trim().toUpperCase(),
        fuelType,
        transmission,
        mileage: Number(mileage),
        vehicleNotes: vehicleNotes.trim(),
        area: area.trim(),
        building: building.trim(),
        inspectionAddress: inspectionAddress.trim(),
        locationInstructions: locationInstructions.trim(),
        appointmentDate: selectedDate,
        appointmentStartTime: selectedStartTime,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        whatsappNumber: waValue.trim(),
        customerEmail: customerEmail.trim(),
        customerNotes: customerNotes.trim(),
      });

      setBookingResult(result);
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        'Unable to submit your appointment request. Please verify slot availability and try again.'
      );
      setStepError(msg);
      // Refresh real slot & calendar state so user sees live availability immediately
      await loadSlotsForSelectedDate(selectedDate).catch(() => undefined);
      const summaries = await getDateAvailabilitySummary(settings, blockedDates).catch(() => null);
      if (summaries) setDateSummaries(summaries);
    } finally {
      setSubmitting(false);
    }
  };

  const resetWizard = () => {
    setBookingResult(null);
    setStep(1);
    setStepError(null);
    setSelectedServiceId('');
    setVehicleMake('');
    setVehicleModel('');
    setVehicleYear(new Date().getFullYear());
    setVehicleRegistration('');
    setMileage('');
    setVehicleNotes('');
    setSelectedEmirate('');
    setSelectedLocationId('');
    setArea('');
    setBuilding('');
    setInspectionAddress('');
    setLocationInstructions('');
    setSelectedDate('');
    setSelectedStartTime('');
    setCustomerName('');
    setCustomerPhone('');
    setWhatsappSameAsMobile(true);
    setWhatsappNumber('');
    setCustomerEmail('');
    setCustomerNotes('');
    setConfirmedDetails(false);
    void loadBookingConfiguration();
  };

  const normalizedMobilePreview = normalizePhoneNumber(customerPhone);
  const normalizedWaPreview = normalizePhoneNumber(
    whatsappSameAsMobile ? customerPhone : whatsappNumber
  );

  return (
    <div className="booking-portal" id="home">
      {/* Header */}
      <header className="booking-header">
        <div className="booking-header-inner">
          <a href="#home" className="booking-brand">
            <div className="booking-brand-mark">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="booking-brand-title">{settings.companyName || 'AutoInspect'}</div>
              <span className="booking-brand-sub">UAE Vehicle Inspection</span>
            </div>
          </a>

          <button
            type="button"
            className="booking-mobile-menu-btn"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileNavOpen((prev) => !prev)}
          >
            {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <nav className={`booking-nav ${mobileNavOpen ? 'mobile-open' : ''}`} aria-label="Public navigation">
            <a href="#home" onClick={() => setMobileNavOpen(false)}>Home</a>
            <a href="#services" onClick={() => setMobileNavOpen(false)}>Services</a>
            <a href="#about" onClick={() => setMobileNavOpen(false)}>About</a>
            <a href="#contact" onClick={() => setMobileNavOpen(false)}>Contact</a>
            <a href="#booking-form" className="booking-nav-cta" onClick={() => setMobileNavOpen(false)}>
              Book Appointment
            </a>
            <Link to="/login" onClick={() => setMobileNavOpen(false)} style={{ opacity: 0.78 }}>
              Staff Sign In
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="booking-hero">
        <div className="booking-hero-inner">
          <div className="booking-eyebrow">
            <ShieldCheck size={14} />
            Certified Pre-Purchase &amp; Mobile Inspections
          </div>
          <h1>BOOK YOUR VEHICLE INSPECTION</h1>
          <p className="booking-hero-subtitle">
            Professional vehicle inspections made simple. Choose your service, select an available
            appointment and submit your booking request.
          </p>
          <div className="booking-hero-badges">
            <span className="booking-hero-badge">
              <Clock size={15} style={{ color: '#60a5fa' }} />
              Hours: Mon–Sat · 10:00 AM – 6:00 PM ({DUBAI_TIMEZONE})
            </span>
            <span className="booking-hero-badge">
              <MapPin size={15} style={{ color: '#60a5fa' }} />
              On-Site UAE Inspection Service
            </span>
            <span className="booking-hero-badge">
              <CheckCircle2 size={15} style={{ color: '#4ade80' }} />
              50-Point Digital Checklist &amp; PDF Report
            </span>
          </div>
        </div>
      </section>

      {/* Main Booking Wizard */}
      <main className="booking-wizard-wrap" id="booking-form">
        {loadingConfig ? (
          <div className="booking-card" style={{ padding: 48 }}>
            <LoadingSpinner label="Loading live services and appointment availability..." />
          </div>
        ) : configError ? (
          <div className="booking-card" style={{ padding: 36, textAlign: 'center' }}>
            <AlertCircle size={36} style={{ color: '#dc2626', margin: '0 auto 12px' }} />
            <h2 style={{ marginBottom: 8 }}>Unable to Load Booking System</h2>
            <p style={{ color: '#64748b', marginBottom: 20 }}>{configError}</p>
            <button type="button" className="btn btn-primary" onClick={() => void loadBookingConfiguration()}>
              <RefreshCw size={15} />
              Retry
            </button>
          </div>
        ) : !settings.enabled ? (
          <div className="booking-card" style={{ padding: 42, textAlign: 'center' }}>
            <Info size={36} style={{ color: '#2563eb', margin: '0 auto 12px' }} />
            <h2 style={{ marginBottom: 8 }}>Online Booking Temporarily Paused</h2>
            <p style={{ color: '#64748b', maxWidth: 480, margin: '0 auto' }}>
              Online appointment requests are currently disabled by the administrator. Please check back later or contact our team directly.
            </p>
          </div>
        ) : bookingResult ? (
          /* Real Confirmed Submission Card */
          <div className="booking-card">
            <div
              style={{
                background: 'linear-gradient(135deg, #0f1e36, #162a4a)',
                color: '#ffffff',
                padding: '32px 28px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: '9999px',
                  background: 'rgba(34, 197, 94, 0.2)',
                  color: '#4ade80',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto 14px',
                }}
              >
                <CheckCircle2 size={32} />
              </div>
              <h2 style={{ fontSize: '1.45rem', color: '#ffffff', marginBottom: 8 }}>
                Your appointment request has been submitted successfully.
              </h2>
              <p style={{ color: '#cbd5e1', fontSize: '0.96rem', marginBottom: 18 }}>
                Your booking is awaiting confirmation from our team.
              </p>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: 12,
                  padding: '10px 20px',
                }}
              >
                <span style={{ fontSize: '0.8rem', color: '#93c5fd', textTransform: 'uppercase' }}>
                  Booking Reference:
                </span>
                <strong style={{ fontSize: '1.15rem', letterSpacing: '0.06em', color: '#ffffff' }}>
                  {bookingResult.bookingReference}
                </strong>
              </div>
            </div>

            <div className="booking-card-body">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginBottom: 20,
                  paddingBottom: 14,
                  borderBottom: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Current Status</span>
                  <div style={{ marginTop: 4 }}>
                    <StatusBadge value="pending" label="PENDING APPROVAL" />
                  </div>
                </div>
                {bookingResult.servicePrice !== null && (
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Selected Service Fee</span>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f1e36' }}>
                      {formatCurrency(bookingResult.servicePrice, bookingResult.serviceCurrency)}
                    </div>
                  </div>
                )}
              </div>

              <div className="booking-summary-grid">
                <div className="booking-summary-box">
                  <h3>Appointment Details</h3>
                  <p><strong>Service:</strong> {bookingResult.serviceName}</p>
                  <p><strong>Date:</strong> {formatYmdDisplay(bookingResult.appointmentDate)}</p>
                  <p>
                    <strong>Time:</strong>{' '}
                    {formatSlotRange12h(
                      bookingResult.appointmentStartTime,
                      bookingResult.appointmentEndTime
                    )}{' '}
                    ({DUBAI_TIMEZONE})
                  </p>
                </div>

                <div className="booking-summary-box">
                  <h3>Customer Information</h3>
                  <p><strong>Name:</strong> {customerName}</p>
                  <p><strong>Mobile:</strong> {normalizedMobilePreview.normalized}</p>
                  <p><strong>WhatsApp:</strong> {normalizedWaPreview.normalized}</p>
                  <p><strong>Email:</strong> {customerEmail}</p>
                </div>

                <div className="booking-summary-box">
                  <h3>Vehicle Details</h3>
                  <p>
                    <strong>Vehicle:</strong> {vehicleYear} {vehicleMake} {vehicleModel}
                  </p>
                  <p><strong>Registration:</strong> {vehicleRegistration.toUpperCase()}</p>
                  <p>
                    <strong>Specs:</strong> {fuelType} · {transmission} · {Number(mileage).toLocaleString()} km
                  </p>
                </div>

                <div className="booking-summary-box">
                  <h3>Inspection Location</h3>
                  <p>
                    <strong>Emirate / City:</strong> {selectedLocation?.emirate} — {selectedLocation?.city}
                  </p>
                  <p><strong>Area / Building:</strong> {area}, {building}</p>
                  <p><strong>Address:</strong> {inspectionAddress}</p>
                </div>
              </div>

              <div style={{ marginTop: 24, display: 'flex', justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={resetWizard}>
                  Book Another Inspection
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Multi-Step Booking Card */
          <div className="booking-card">
            {/* Stepper Header */}
            <div className="booking-stepper">
              <div className="booking-stepper-track">
                {STEPS.map((s) => {
                  const isActive = step === s.id;
                  const isDone = step > s.id;
                  return (
                    <div
                      key={s.id}
                      className={`booking-step-pill ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
                    >
                      <span className="booking-step-num">{isDone ? '✓' : s.id}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="booking-step-mobile-bar">
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f1e36' }}>
                  Step {step} of {STEPS.length}: {STEPS[step - 1].title}
                </span>
                <span style={{ fontSize: '0.8rem', color: '#2563eb', fontWeight: 600 }}>
                  {Math.round((step / STEPS.length) * 100)}%
                </span>
              </div>
            </div>

            <div className="booking-card-body">
              {stepError && (
                <div className="alert alert-danger" style={{ marginBottom: 20 }}>
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>{stepError}</span>
                </div>
              )}

              {/* STEP 1: SELECT INSPECTION SERVICE */}
              {step === 1 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 1: Select Inspection Service</h2>
                    <p>Choose the vehicle inspection package configured for your needs.</p>
                  </div>

                  {services.length === 0 ? (
                    <div
                      style={{
                        padding: 36,
                        borderRadius: 12,
                        border: '1px dashed #cbd5e1',
                        textAlign: 'center',
                        background: '#f8fafc',
                      }}
                    >
                      <Wrench size={32} style={{ color: '#64748b', margin: '0 auto 10px' }} />
                      <h3 style={{ marginBottom: 6 }}>No Inspection Services Configured</h3>
                      <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                        Our inspection service packages are not published yet. Please contact our team or try again later.
                      </p>
                    </div>
                  ) : (
                    <div className="booking-service-grid">
                      {services.map((svc) => {
                        const isSelected = svc.id === selectedServiceId;
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            className={`booking-service-card ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              setSelectedServiceId(svc.id);
                              setStepError(null);
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                              <strong style={{ fontSize: '1.05rem', color: '#0f1e36' }}>{svc.name}</strong>
                              {isSelected && <CheckCircle2 size={20} style={{ color: '#2563eb', flexShrink: 0 }} />}
                            </div>
                            <p style={{ fontSize: '0.86rem', color: '#475569', lineHeight: 1.5, flex: 1 }}>
                              {svc.description || 'Comprehensive multi-point automotive inspection.'}
                            </p>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                paddingTop: 10,
                                borderTop: '1px solid #e2e8f0',
                                fontSize: '0.85rem',
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#64748b' }}>
                                <Clock size={14} /> {svc.durationMinutes} mins
                              </span>
                              <strong style={{ color: '#0f1e36', fontSize: '1rem' }}>
                                {svc.price !== null && svc.price !== undefined
                                  ? formatCurrency(svc.price, svc.currency || settings.currency)
                                  : 'Price on confirmation'}
                              </strong>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: VEHICLE INFORMATION */}
              {step === 2 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 2: Vehicle Information</h2>
                    <p>Enter the details of the vehicle to be inspected. No prior account is required.</p>
                  </div>

                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-make">Vehicle Make *</label>
                      <input
                        id="bk-make"
                        className="form-input"
                        placeholder="e.g. Toyota, Nissan, BMW"
                        value={vehicleMake}
                        onChange={(e) => setVehicleMake(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-model">Vehicle Model *</label>
                      <input
                        id="bk-model"
                        className="form-input"
                        placeholder="e.g. Land Cruiser, Patrol, X5"
                        value={vehicleModel}
                        onChange={(e) => setVehicleModel(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-year">Manufacturing Year *</label>
                      <input
                        id="bk-year"
                        type="number"
                        min={1970}
                        max={new Date().getFullYear() + 1}
                        className="form-input"
                        value={vehicleYear}
                        onChange={(e) => setVehicleYear(Number(e.target.value))}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-reg">Registration / Plate Number *</label>
                      <input
                        id="bk-reg"
                        className="form-input"
                        placeholder="e.g. DXB A 12345"
                        value={vehicleRegistration}
                        onChange={(e) => setVehicleRegistration(e.target.value.toUpperCase())}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-fuel">Fuel Type *</label>
                      <select
                        id="bk-fuel"
                        className="form-select"
                        value={fuelType}
                        onChange={(e) => setFuelType(e.target.value as FuelType)}
                      >
                        <option value="PETROL">Petrol</option>
                        <option value="DIESEL">Diesel</option>
                        <option value="HYBRID">Hybrid</option>
                        <option value="ELECTRIC">Electric</option>
                        <option value="CNG">CNG</option>
                        <option value="LPG">LPG</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-trans">Transmission Type *</label>
                      <select
                        id="bk-trans"
                        className="form-select"
                        value={transmission}
                        onChange={(e) => setTransmission(e.target.value as TransmissionType)}
                      >
                        <option value="AUTOMATIC">Automatic</option>
                        <option value="MANUAL">Manual</option>
                        <option value="CVT">CVT</option>
                        <option value="DCT">DCT</option>
                        <option value="AMT">AMT</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-mileage">Current Mileage (km) *</label>
                      <input
                        id="bk-mileage"
                        type="number"
                        min={0}
                        className="form-input"
                        placeholder="e.g. 45000"
                        value={mileage}
                        onChange={(e) => setMileage(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field full">
                      <label className="form-label" htmlFor="bk-vnotes">Additional Vehicle Information</label>
                      <textarea
                        id="bk-vnotes"
                        className="form-textarea"
                        rows={2}
                        placeholder="Trim level, VIN/chassis number, GCC specs, known concerns (optional)..."
                        value={vehicleNotes}
                        onChange={(e) => setVehicleNotes(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: INSPECTION LOCATION */}
              {step === 3 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 3: Inspection Location</h2>
                    <p>Select from our active UAE service locations and enter the exact vehicle address.</p>
                  </div>

                  {locations.length === 0 ? (
                    <div
                      style={{
                        padding: 36,
                        borderRadius: 12,
                        border: '1px dashed #cbd5e1',
                        textAlign: 'center',
                        background: '#f8fafc',
                      }}
                    >
                      <MapPin size={32} style={{ color: '#64748b', margin: '0 auto 10px' }} />
                      <h3 style={{ marginBottom: 6 }}>No Serviceable Locations Configured</h3>
                      <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                        Serviceable UAE locations have not been enabled yet. Please contact our team for assistance.
                      </p>
                    </div>
                  ) : (
                    <div className="form-grid">
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-country">Country</label>
                        <input
                          id="bk-country"
                          className="form-input"
                          value={selectedLocation?.country || 'United Arab Emirates'}
                          readOnly
                          disabled
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-emirate">Emirate *</label>
                        <select
                          id="bk-emirate"
                          className="form-select"
                          value={selectedEmirate}
                          onChange={(e) => {
                            const em = e.target.value;
                            setSelectedEmirate(em);
                            const matching = locations.filter((l) => l.emirate === em);
                            if (matching.length === 1) {
                              setSelectedLocationId(matching[0].id);
                              if (!area && matching[0].area) setArea(matching[0].area);
                            } else {
                              setSelectedLocationId('');
                            }
                          }}
                          required
                        >
                          <option value="">— Select Emirate —</option>
                          {emirates.map((em) => (
                            <option key={em} value={em}>
                              {em}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-city">Serviceable City / Zone *</label>
                        <select
                          id="bk-city"
                          className="form-select"
                          value={selectedLocationId}
                          disabled={!selectedEmirate}
                          onChange={(e) => {
                            setSelectedLocationId(e.target.value);
                            const loc = locations.find((l) => l.id === e.target.value);
                            if (loc?.area && !area) setArea(loc.area);
                          }}
                          required
                        >
                          <option value="">— Select City / Zone —</option>
                          {citiesForEmirate.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.city}{loc.area ? ` (${loc.area})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-area">Area / Community *</label>
                        <input
                          id="bk-area"
                          className="form-input"
                          placeholder="e.g. Al Quoz, Business Bay, Marina"
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          required
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-building">Building or Property Name *</label>
                        <input
                          id="bk-building"
                          className="form-input"
                          placeholder="e.g. Al Habtoor Tower / Villa 14"
                          value={building}
                          onChange={(e) => setBuilding(e.target.value)}
                          required
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label" htmlFor="bk-address">Complete Inspection Address *</label>
                        <input
                          id="bk-address"
                          className="form-input"
                          placeholder="Street, parking bay, dealership/showroom name"
                          value={inspectionAddress}
                          onChange={(e) => setInspectionAddress(e.target.value)}
                          required
                        />
                      </div>
                      <div className="form-field full">
                        <label className="form-label" htmlFor="bk-loc-notes">Location Instructions (Optional)</label>
                        <textarea
                          id="bk-loc-notes"
                          className="form-textarea"
                          rows={2}
                          placeholder="Gate access code, basement parking level, seller contact details..."
                          value={locationInstructions}
                          onChange={(e) => setLocationInstructions(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 4: SELECT APPOINTMENT DATE */}
              {step === 4 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 4: Select Appointment Date</h2>
                    <p>
                      Showing real availability for the next {settings.advanceBookingDays} days in{' '}
                      <strong>{settings.timezone}</strong> (Today in Dubai: {dubaiNow.date}). Sundays are closed.
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 16, fontSize: '0.8rem', color: '#475569' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 12, height: 12, borderRadius: 3, border: '1.5px solid #cbd5e1', background: '#fff' }} />
                      Available
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 12, height: 12, borderRadius: 3, background: '#0f1e36' }} />
                      Selected
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 12, height: 12, borderRadius: 3, background: '#f1f5f9', border: '1px solid #cbd5e1' }} />
                      Closed / Blocked / Full
                    </span>
                  </div>

                  <div className="booking-calendar-grid">
                    {DAY_NAMES_SHORT.map((d) => (
                      <div key={d} className="booking-calendar-weekday">
                        {d}
                      </div>
                    ))}
                    {Array.from({ length: calendarLeadingEmptyCount }).map((_, idx) => (
                      <div key={`empty_${idx}`} />
                    ))}
                    {dateSummaries.map((item) => {
                      const isSelected = item.date === selectedDate;
                      const isDisabled = item.status !== 'available';
                      const dow = DAY_NAMES_SHORT[getDayOfWeekFromYmd(item.date)];
                      const dayNum = item.date.slice(8, 10);
                      const monthLabel = new Date(`${item.date}T00:00:00Z`).toLocaleDateString('en-US', {
                        timeZone: 'UTC',
                        month: 'short',
                      });

                      return (
                        <button
                          key={item.date}
                          type="button"
                          disabled={isDisabled}
                          title={item.reason || `${item.availableCount} slot(s) available`}
                          className={`booking-date-cell ${isSelected ? 'selected' : ''}`}
                          onClick={() => {
                            setSelectedDate(item.date);
                            setSelectedStartTime('');
                            setStepError(null);
                          }}
                        >
                          <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>{dow}</span>
                          <strong style={{ fontSize: '1.08rem' }}>{dayNum} {monthLabel}</strong>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              color: isSelected
                                ? '#93c5fd'
                                : item.status === 'available'
                                ? '#15803d'
                                : '#94a3b8',
                            }}
                          >
                            {item.status === 'available'
                              ? `${item.availableCount} open`
                              : item.status === 'closed'
                              ? 'Closed'
                              : item.status === 'blocked'
                              ? 'Unavailable'
                              : 'Full'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 5: SELECT AVAILABLE TIME SLOT */}
              {step === 5 && (
                <div>
                  <div
                    className="booking-step-heading"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}
                  >
                    <div>
                      <h2>Step 5: Select Available Time Slot</h2>
                      <p>
                        Live slots for <strong>{formatYmdDisplay(selectedDate)}</strong> ({settings.timezone}).
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void loadSlotsForSelectedDate(selectedDate)}
                      disabled={loadingSlots}
                    >
                      <RefreshCw size={14} />
                      Refresh Availability
                    </button>
                  </div>

                  {loadingSlots ? (
                    <LoadingSpinner label="Checking real-time slot reservations..." />
                  ) : daySlots.every((s) => !s.available) ? (
                    <div
                      style={{
                        padding: 32,
                        borderRadius: 12,
                        border: '1px dashed #cbd5e1',
                        textAlign: 'center',
                        background: '#f8fafc',
                      }}
                    >
                      <Clock size={30} style={{ color: '#64748b', margin: '0 auto 10px' }} />
                      <h3 style={{ marginBottom: 6 }}>No Available Slots on This Date</h3>
                      <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: 16 }}>
                        All slots for {formatYmdDisplay(selectedDate)} are reserved or closed. Please choose another date.
                      </p>
                      <button type="button" className="btn btn-secondary" onClick={handleBack}>
                        Choose Another Date
                      </button>
                    </div>
                  ) : (
                    <div className="booking-slot-grid">
                      {daySlots.map((slot) => {
                        const isSelected = slot.startTime === selectedStartTime;
                        return (
                          <button
                            key={slot.slotId}
                            type="button"
                            disabled={!slot.available}
                            className={`booking-slot-btn ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              setSelectedStartTime(slot.startTime);
                              setStepError(null);
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                              <strong style={{ fontSize: '0.95rem' }}>{slot.label}</strong>
                              {isSelected && <CheckCircle2 size={17} style={{ color: '#60a5fa' }} />}
                            </div>
                            <span
                              style={{
                                fontSize: '0.78rem',
                                color: isSelected
                                  ? '#cbd5e1'
                                  : slot.available
                                  ? '#15803d'
                                  : '#94a3b8',
                              }}
                            >
                              {slot.available
                                ? `Available (${slot.remaining} of ${slot.capacity} left)`
                                : slot.reason || 'Unavailable'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 6: CUSTOMER INFORMATION */}
              {step === 6 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 6: Customer Information</h2>
                    <p>Provide your contact details so our team can confirm your inspection booking.</p>
                  </div>

                  <div className="form-grid">
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-cname">Full Name *</label>
                      <input
                        id="bk-cname"
                        className="form-input"
                        placeholder="Enter your full name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-cemail">Email Address *</label>
                      <input
                        id="bk-cemail"
                        type="email"
                        className="form-input"
                        placeholder="you@example.com"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label" htmlFor="bk-cphone">Mobile Number (UAE / International) *</label>
                      <input
                        id="bk-cphone"
                        type="tel"
                        className="form-input"
                        placeholder="e.g. +971 50 123 4567 or 0501234567"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        required
                      />
                      {customerPhone.trim() && (
                        <span className="form-hint">
                          {normalizedMobilePreview.valid
                            ? `Normalized: ${normalizedMobilePreview.normalized}`
                            : normalizedMobilePreview.error}
                        </span>
                      )}
                    </div>
                    <div className="form-field">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="form-label" htmlFor="bk-cwa">WhatsApp Number *</label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={whatsappSameAsMobile}
                            onChange={(e) => setWhatsappSameAsMobile(e.target.checked)}
                          />
                          Same as mobile
                        </label>
                      </div>
                      <input
                        id="bk-cwa"
                        type="tel"
                        className="form-input"
                        placeholder="+971 50 123 4567"
                        value={whatsappSameAsMobile ? customerPhone : whatsappNumber}
                        disabled={whatsappSameAsMobile}
                        onChange={(e) => setWhatsappNumber(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field full">
                      <label className="form-label" htmlFor="bk-cnotes">Additional Instructions (Optional)</label>
                      <textarea
                        id="bk-cnotes"
                        className="form-textarea"
                        rows={3}
                        placeholder="Any special timing requests, seller contact notes, or inspection priorities..."
                        value={customerNotes}
                        onChange={(e) => setCustomerNotes(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 7: REVIEW AND SUBMIT */}
              {step === 7 && (
                <div>
                  <div className="booking-step-heading">
                    <h2>Step 7: Review and Submit</h2>
                    <p>Verify all inspection, vehicle, location, and contact details before submitting.</p>
                  </div>

                  <div className="booking-summary-grid">
                    <div className="booking-summary-box">
                      <h3><Wrench size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Selected Service</h3>
                      <p><strong>Service:</strong> {selectedService?.name}</p>
                      <p><strong>Duration:</strong> {selectedService?.durationMinutes} minutes</p>
                      <p>
                        <strong>Total Price:</strong>{' '}
                        {selectedService?.price !== null && selectedService?.price !== undefined
                          ? formatCurrency(selectedService.price, selectedService.currency || settings.currency)
                          : 'To be confirmed by team'}
                      </p>
                    </div>

                    <div className="booking-summary-box">
                      <h3><CalendarIcon size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Appointment Schedule</h3>
                      <p><strong>Date:</strong> {formatYmdDisplay(selectedDate)} ({selectedDate})</p>
                      <p>
                        <strong>Time:</strong>{' '}
                        {selectedSlotObj ? selectedSlotObj.label : selectedStartTime} ({settings.timezone})
                      </p>
                    </div>

                    <div className="booking-summary-box">
                      <h3><Car size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Vehicle Details</h3>
                      <p><strong>Vehicle:</strong> {vehicleYear} {vehicleMake} {vehicleModel}</p>
                      <p><strong>Registration:</strong> {vehicleRegistration.toUpperCase()}</p>
                      <p><strong>Specs:</strong> {fuelType} · {transmission}</p>
                      <p><strong>Mileage:</strong> {Number(mileage).toLocaleString()} km</p>
                      {vehicleNotes && <p><strong>Notes:</strong> {vehicleNotes}</p>}
                    </div>

                    <div className="booking-summary-box">
                      <h3><MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Inspection Location</h3>
                      <p><strong>Country:</strong> {selectedLocation?.country || 'United Arab Emirates'}</p>
                      <p><strong>Emirate &amp; City:</strong> {selectedLocation?.emirate} — {selectedLocation?.city}</p>
                      <p><strong>Area &amp; Building:</strong> {area}, {building}</p>
                      <p><strong>Address:</strong> {inspectionAddress}</p>
                      {locationInstructions && <p><strong>Instructions:</strong> {locationInstructions}</p>}
                    </div>

                    <div className="booking-summary-box" style={{ gridColumn: '1 / -1' }}>
                      <h3><User size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Customer Information</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                        <p><strong>Name:</strong> {customerName}</p>
                        <p><strong>Mobile:</strong> {normalizedMobilePreview.normalized}</p>
                        <p><strong>WhatsApp:</strong> {normalizedWaPreview.normalized}</p>
                        <p><strong>Email:</strong> {customerEmail}</p>
                      </div>
                      {customerNotes && <p style={{ marginTop: 8 }}><strong>Notes:</strong> {customerNotes}</p>}
                    </div>
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: 20,
                      padding: 14,
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: 10,
                      cursor: 'pointer',
                      fontSize: '0.9rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={confirmedDetails}
                      onChange={(e) => setConfirmedDetails(e.target.checked)}
                    />
                    <span>
                      I confirm that all vehicle, location, and contact details above are accurate and request this inspection slot.
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="booking-card-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleBack}
                disabled={step === 1 || submitting}
              >
                <ChevronLeft size={16} />
                Back
              </button>

              {step < 7 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNext}
                  disabled={
                    (step === 1 && services.length === 0) ||
                    (step === 3 && locations.length === 0)
                  }
                >
                  Continue
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-navy"
                  onClick={() => void handleSubmitBooking()}
                  disabled={submitting || !confirmedDetails}
                >
                  {submitting ? 'Submitting Booking...' : 'Submit Booking Request'}
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Informational Sections matching header navigation */}
      <div className="booking-info-sections">
        <section id="services">
          <h2 style={{ fontSize: '1.45rem', color: '#0f1e36', marginBottom: 6 }}>Inspection Services</h2>
          <p style={{ color: '#64748b', marginBottom: 18 }}>
            Live service packages managed directly by the {settings.companyName || 'AutoInspect'} operations team.
          </p>
          {services.length === 0 ? (
            <div className="card">
              <p style={{ color: '#64748b' }}>No active services are published at this moment.</p>
            </div>
          ) : (
            <div className="booking-service-grid">
              {services.map((svc) => (
                <div key={svc.id} className="card">
                  <h3 style={{ color: '#0f1e36', marginBottom: 6 }}>{svc.name}</h3>
                  <p style={{ fontSize: '0.88rem', color: '#475569', marginBottom: 12 }}>
                    {svc.description || 'Comprehensive multi-point automotive inspection.'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', color: '#0f1e36' }}>
                    <span>{svc.durationMinutes} mins</span>
                    <strong>
                      {svc.price !== null && svc.price !== undefined
                        ? formatCurrency(svc.price, svc.currency || settings.currency)
                        : 'Upon Confirmation'}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section id="about" className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.4rem', color: '#0f1e36', marginBottom: 10 }}>
            About {settings.companyName || 'AutoInspect'}
          </h2>
          <p style={{ color: '#475569', lineHeight: 1.7, marginBottom: 18 }}>
            AutoInspect delivers structured 50-point vehicle inspections across 7 technical categories—Exterior,
            Interior, Engine, Transmission, Brakes &amp; Suspension, Electrical, and Safety—with weighted health
            scoring, photographic defect documentation, and exportable PDF inspection reports.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div className="booking-summary-box">
              <h3>1. Choose &amp; Reserve</h3>
              <p style={{ fontSize: '0.86rem', color: '#475569' }}>
                Select your service, UAE location, and verified real-time slot in Asia/Dubai time.
              </p>
            </div>
            <div className="booking-summary-box">
              <h3>2. Team Confirmation</h3>
              <p style={{ fontSize: '0.86rem', color: '#475569' }}>
                Our operations team reviews your request, assigns a certified inspector, and confirms via WhatsApp.
              </p>
            </div>
            <div className="booking-summary-box">
              <h3>3. Digital Report</h3>
              <p style={{ fontSize: '0.86rem', color: '#475569' }}>
                Receive a thorough vehicle health score, defect breakdown, and photo-backed PDF report.
              </p>
            </div>
          </div>
        </section>

        <section id="contact" className="card" style={{ padding: 28 }}>
          <h2 style={{ fontSize: '1.4rem', color: '#0f1e36', marginBottom: 10 }}>Contact Us</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Clock size={18} style={{ color: '#2563eb' }} />
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Operating Hours</div>
                <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  Mon–Sat · {settings.openingTime} – {settings.closingTime} ({settings.timezone})
                </div>
              </div>
            </div>
            {settings.publicPhone && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Phone size={18} style={{ color: '#2563eb' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Phone</div>
                  <div style={{ fontSize: '0.85rem', color: '#64748b' }}>{settings.publicPhone}</div>
                </div>
              </div>
            )}
            {settings.publicEmail && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Mail size={18} style={{ color: '#2563eb' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Email</div>
                  <div style={{ fontSize: '0.85rem', color: '#64748b' }}>{settings.publicEmail}</div>
                </div>
              </div>
            )}
            {settings.publicAddress && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <MapPin size={18} style={{ color: '#2563eb' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Headquarters</div>
                  <div style={{ fontSize: '0.85rem', color: '#64748b' }}>{settings.publicAddress}</div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <footer className="booking-footer">
        <div className="booking-footer-inner">
          <span>© {new Date().getFullYear()} {settings.companyName || 'AutoInspect'}. All rights reserved.</span>
          <span>UAE Automotive Inspection Booking Platform</span>
        </div>
      </footer>
    </div>
  );
};
