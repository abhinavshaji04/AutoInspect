import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { requireDb, requireFunctions, useCloudFunctions } from '../config/firebase';
import type {
  Appointment,
  AppointmentHistoryEntry,
  AppointmentSlot,
  BlockedDateRecord,
  BookingSettings,
  EmployeeRecord,
  FuelType,
  TransmissionType,
  UserProfile,
  Vehicle,
} from '../types/models';
import {
  DEFAULT_BOOKING_SETTINGS,
  generateTimeSlotsForDay,
  getBookableDateRange,
  getDubaiNow,
  isSlotInPastDubai,
  isWorkingDay,
  makeSlotId,
  minutesToTime,
  normalizePhoneNumber,
  timeToMinutes,
} from '../utils/bookingTime';
import { logActivity, normalizeDoc } from './firestoreHelpers';
import { createInspection } from './inspectionService';
import { dispatchNotification } from './notificationService';

export interface DateAvailabilitySummary {
  date: string;
  availableCount: number;
  totalCount: number;
  status: 'available' | 'full' | 'closed' | 'blocked';
  reason?: string;
}

export interface TimeSlotAvailability {
  slotId: string;
  date: string;
  startTime: string;
  endTime: string;
  label: string;
  capacity: number;
  bookedCount: number;
  remaining: number;
  available: boolean;
  reason?: string;
}

export interface PublicBookingInput {
  serviceId: string;
  locationId: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  vehicleRegistration: string;
  fuelType: FuelType;
  transmission: TransmissionType;
  mileage: number;
  vehicleNotes?: string;
  area: string;
  building: string;
  inspectionAddress: string;
  locationInstructions?: string;
  appointmentDate: string;
  appointmentStartTime: string;
  customerName: string;
  customerPhone: string;
  whatsappNumber: string;
  customerEmail: string;
  customerNotes?: string;
}

export interface PublicBookingResult {
  appointmentId: string;
  bookingReference: string;
  appointmentDate: string;
  appointmentStartTime: string;
  appointmentEndTime: string;
  serviceName: string;
  servicePrice: number | null;
  serviceCurrency: string;
}

function generateClientBookingReference(year: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `AI-${year}-${suffix}`;
}

export async function listAppointmentSlotsInRange(
  minDate: string,
  maxDate: string
): Promise<AppointmentSlot[]> {
  const db = requireDb();
  const snap = await getDocs(
    query(
      collection(db, 'appointmentSlots'),
      where('date', '>=', minDate),
      where('date', '<=', maxDate)
    )
  );
  return snap.docs.map((d) => normalizeDoc<AppointmentSlot>(d.id, d.data()));
}

export async function listAppointmentSlotsForDate(date: string): Promise<AppointmentSlot[]> {
  const db = requireDb();
  const snap = await getDocs(
    query(collection(db, 'appointmentSlots'), where('date', '==', date))
  );
  return snap.docs.map((d) => normalizeDoc<AppointmentSlot>(d.id, d.data()));
}

export function computeDateAvailabilitySummary(
  settings: BookingSettings,
  blockedDates: BlockedDateRecord[],
  slotsInRange: AppointmentSlot[],
  referenceDate: Date = new Date()
): DateAvailabilitySummary[] {
  const { dates } = getBookableDateRange(settings, referenceDate);
  const blockedMap = new Map(blockedDates.map((b) => [b.date, b]));
  const slotMap = new Map(slotsInRange.map((s) => [s.id, s]));
  const daySlots = generateTimeSlotsForDay(settings);

  return dates.map((date) => {
    if (!isWorkingDay(date, settings)) {
      return {
        date,
        availableCount: 0,
        totalCount: daySlots.length,
        status: 'closed',
        reason: 'Closed (Non-working day)',
      };
    }

    const blocked = blockedMap.get(date);
    if (blocked) {
      return {
        date,
        availableCount: 0,
        totalCount: daySlots.length,
        status: 'blocked',
        reason: blocked.reason || 'Unavailable due to business closure',
      };
    }

    let availableCount = 0;
    for (const slot of daySlots) {
      if (isSlotInPastDubai(date, slot.startTime, referenceDate)) continue;
      const slotId = makeSlotId(date, slot.startTime);
      const existing = slotMap.get(slotId);
      const cap = existing?.capacity ?? settings.defaultSlotCapacity ?? 1;
      const booked = existing?.bookedCount ?? 0;
      if (booked < cap) {
        availableCount += 1;
      }
    }

    return {
      date,
      availableCount,
      totalCount: daySlots.length,
      status: availableCount > 0 ? 'available' : 'full',
      reason: availableCount === 0 ? 'All appointment slots are booked' : undefined,
    };
  });
}

export async function getDateAvailabilitySummary(
  settings: BookingSettings,
  blockedDates: BlockedDateRecord[]
): Promise<DateAvailabilitySummary[]> {
  const { minDate, maxDate } = getBookableDateRange(settings);
  const slots = await listAppointmentSlotsInRange(minDate, maxDate);
  return computeDateAvailabilitySummary(settings, blockedDates, slots);
}

export function computeSlotsForDate(
  date: string,
  settings: BookingSettings,
  blockedDates: BlockedDateRecord[],
  existingSlots: AppointmentSlot[],
  referenceDate: Date = new Date()
): TimeSlotAvailability[] {
  const blocked = blockedDates.find((b) => b.date === date);
  const working = isWorkingDay(date, settings);
  const slotMap = new Map(existingSlots.map((s) => [s.id, s]));
  const generated = generateTimeSlotsForDay(settings);

  return generated.map((slot) => {
    const slotId = makeSlotId(date, slot.startTime);
    const existing = slotMap.get(slotId);
    const capacity = existing?.capacity ?? settings.defaultSlotCapacity ?? 1;
    const bookedCount = existing?.bookedCount ?? 0;
    const remaining = Math.max(0, capacity - bookedCount);

    let available = true;
    let reason: string | undefined;

    if (!settings.enabled) {
      available = false;
      reason = 'Online booking is temporarily paused';
    } else if (!working) {
      available = false;
      reason = 'Business closed on this day';
    } else if (blocked) {
      available = false;
      reason = blocked.reason || 'Date blocked';
    } else if (isSlotInPastDubai(date, slot.startTime, referenceDate)) {
      available = false;
      reason = 'Time slot has already passed';
    } else if (remaining <= 0) {
      available = false;
      reason = 'Fully booked';
    }

    return {
      slotId,
      date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      label: slot.label,
      capacity,
      bookedCount,
      remaining,
      available,
      reason,
    };
  });
}

export async function getSlotsForDate(
  date: string,
  settings: BookingSettings,
  blockedDates: BlockedDateRecord[]
): Promise<TimeSlotAvailability[]> {
  const existingSlots = await listAppointmentSlotsForDate(date);
  return computeSlotsForDate(date, settings, blockedDates, existingSlots);
}

export async function submitPublicBooking(
  input: PublicBookingInput
): Promise<PublicBookingResult> {
  const phoneCheck = normalizePhoneNumber(input.customerPhone);
  if (!phoneCheck.valid) throw new Error(phoneCheck.error || 'Invalid mobile number.');
  const whatsappCheck = normalizePhoneNumber(input.whatsappNumber);
  if (!whatsappCheck.valid) throw new Error(whatsappCheck.error || 'Invalid WhatsApp number.');

  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable<PublicBookingInput, PublicBookingResult>(
      functions,
      'createPublicBooking'
    );
    const res = await fn({
      ...input,
      customerPhone: phoneCheck.normalized,
      whatsappNumber: whatsappCheck.normalized,
    });
    return res.data;
  }

  // Spark-plan atomic reservation via Firestore runTransaction + Security Rules (getAfter)
  const db = requireDb();
  const dubaiNow = getDubaiNow();
  const slotId = makeSlotId(input.appointmentDate, input.appointmentStartTime);

  return await runTransaction(db, async (tx) => {
    const settingsRef = doc(db, 'bookingSettings', 'default');
    const serviceRef = doc(db, 'services', input.serviceId);
    const locationRef = doc(db, 'serviceableLocations', input.locationId);
    const blockedRef = doc(db, 'blockedDates', input.appointmentDate);
    const slotRef = doc(db, 'appointmentSlots', slotId);

    const [settingsSnap, serviceSnap, locationSnap, blockedSnap, slotSnap] = await Promise.all([
      tx.get(settingsRef),
      tx.get(serviceRef),
      tx.get(locationRef),
      tx.get(blockedRef),
      tx.get(slotRef),
    ]);

    const settings: BookingSettings = settingsSnap.exists()
      ? { ...DEFAULT_BOOKING_SETTINGS, ...(settingsSnap.data() as Partial<BookingSettings>) }
      : DEFAULT_BOOKING_SETTINGS;

    if (!settings.enabled) {
      throw new Error('Online appointment booking is currently disabled.');
    }

    const { minDate, maxDate } = getBookableDateRange(settings);
    if (input.appointmentDate < minDate || input.appointmentDate > maxDate) {
      throw new Error('Selected date is outside the advance booking window.');
    }
    if (!isWorkingDay(input.appointmentDate, settings)) {
      throw new Error('The business is closed on the selected day.');
    }
    if (isSlotInPastDubai(input.appointmentDate, input.appointmentStartTime)) {
      throw new Error('The selected time slot has already passed in Dubai time.');
    }
    if (blockedSnap.exists()) {
      throw new Error('The selected date is unavailable due to business closure.');
    }

    const validSlots = generateTimeSlotsForDay(settings);
    const matchedSlot = validSlots.find((s) => s.startTime === input.appointmentStartTime);
    if (!matchedSlot) {
      throw new Error('Selected time slot does not match business operating hours.');
    }

    if (!serviceSnap.exists() || serviceSnap.data().isActive !== true) {
      throw new Error('Selected inspection service is no longer active.');
    }
    if (!locationSnap.exists() || locationSnap.data().isActive !== true) {
      throw new Error('Selected inspection location is not serviceable.');
    }

    const serviceData = serviceSnap.data();
    const locationData = locationSnap.data();

    const existingSlot = slotSnap.exists() ? slotSnap.data() : null;
    const capacity = Number(existingSlot?.capacity ?? settings.defaultSlotCapacity ?? 1);
    const bookedCount = Number(existingSlot?.bookedCount ?? 0);
    const activeIds: string[] = Array.isArray(existingSlot?.activeAppointmentIds)
      ? existingSlot.activeAppointmentIds
      : [];

    if (bookedCount >= capacity) {
      throw new Error(
        'This time slot has just been reserved by another customer. Please choose another available slot.'
      );
    }

    let bookingReference = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateClientBookingReference(dubaiNow.year);
      const refSnap = await tx.get(doc(db, 'bookingReferences', candidate));
      if (!refSnap.exists()) {
        bookingReference = candidate;
        break;
      }
    }
    if (!bookingReference) {
      throw new Error('Unable to generate a unique booking reference. Please try again.');
    }

    const apptRef = doc(collection(db, 'appointments'));
    const refDocRef = doc(db, 'bookingReferences', bookingReference);
    const newBookedCount = bookedCount + 1;
    const newActiveIds = [...activeIds, apptRef.id];

    tx.set(slotRef, {
      slotId,
      date: input.appointmentDate,
      startTime: matchedSlot.startTime,
      endTime: matchedSlot.endTime,
      capacity,
      bookedCount: newBookedCount,
      activeAppointmentIds: newActiveIds,
      status: newBookedCount >= capacity ? 'FULL' : 'AVAILABLE',
      updatedAt: serverTimestamp(),
    });

    tx.set(refDocRef, {
      appointmentId: apptRef.id,
      createdAt: serverTimestamp(),
    });

    const historyEntry: AppointmentHistoryEntry = {
      timestamp: new Date().toISOString(),
      actorId: 'CUSTOMER',
      actorName: input.customerName.trim(),
      action: 'BOOKING_SUBMITTED',
      toStatus: 'pending',
      note: `Requested ${serviceData.name} for ${input.appointmentDate} (${matchedSlot.startTime}–${matchedSlot.endTime} Asia/Dubai)`,
    };

    tx.set(apptRef, {
      bookingReference,
      customerName: input.customerName.trim(),
      customerPhone: phoneCheck.normalized,
      whatsappNumber: whatsappCheck.normalized,
      customerEmail: input.customerEmail.trim().toLowerCase(),
      serviceId: input.serviceId,
      serviceName: serviceData.name,
      servicePrice: serviceData.price ?? null,
      serviceCurrency: serviceData.currency || settings.currency || 'AED',
      serviceDurationMinutes: Number(serviceData.durationMinutes || settings.slotDurationMinutes || 60),
      vehicleMake: input.vehicleMake.trim(),
      vehicleModel: input.vehicleModel.trim(),
      vehicleYear: Math.trunc(Number(input.vehicleYear)),
      vehicleRegistration: input.vehicleRegistration.trim().toUpperCase(),
      fuelType: input.fuelType,
      transmission: input.transmission,
      mileage: Math.trunc(Number(input.mileage)),
      vehicleNotes: input.vehicleNotes?.trim() || '',
      country: locationData.country || 'United Arab Emirates',
      emirate: locationData.emirate,
      city: locationData.city,
      area: input.area.trim() || locationData.area || '',
      building: input.building.trim(),
      inspectionAddress: input.inspectionAddress.trim(),
      locationInstructions: input.locationInstructions?.trim() || '',
      locationId: input.locationId,
      appointmentDate: input.appointmentDate,
      appointmentStartTime: matchedSlot.startTime,
      appointmentEndTime: matchedSlot.endTime,
      timezone: settings.timezone || 'Asia/Dubai',
      slotId,
      status: 'pending',
      customerNotes: input.customerNotes?.trim() || '',
      assignedInspectorId: '',
      assignedInspectorName: '',
      internalNotes: '',
      bookingHistory: [historyEntry],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      appointmentId: apptRef.id,
      bookingReference,
      appointmentDate: input.appointmentDate,
      appointmentStartTime: matchedSlot.startTime,
      appointmentEndTime: matchedSlot.endTime,
      serviceName: String(serviceData.name),
      servicePrice: serviceData.price ?? null,
      serviceCurrency: String(serviceData.currency || settings.currency || 'AED'),
    };
  });
}

// --- Employee Appointment Management ---

export async function listAppointments(): Promise<Appointment[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'appointments'), orderBy('createdAt', 'desc')));
  return snap.docs.map((d) => normalizeDoc<Appointment>(d.id, d.data()));
}

export function subscribeToAppointments(
  onData: (appointments: Appointment[]) => void,
  onError: (err: Error) => void,
  inspectorIdFilter?: string
): Unsubscribe {
  const db = requireDb();
  const q = inspectorIdFilter
    ? query(collection(db, 'appointments'), where('assignedInspectorId', '==', inspectorIdFilter))
    : query(collection(db, 'appointments'), orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeDoc<Appointment>(d.id, d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    onError
  );
}

export async function getAppointmentById(appointmentId: string): Promise<Appointment | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'appointments', appointmentId));
  if (!snap.exists()) return null;
  return normalizeDoc<Appointment>(snap.id, snap.data());
}

async function upsertCustomerFromAppointment(
  appt: Appointment,
  actorId: string
): Promise<string> {
  const db = requireDb();
  const { normalized } = normalizePhoneNumber(appt.customerPhone);
  const existingByNorm = await getDocs(
    query(collection(db, 'customers'), where('normalizedPhone', '==', normalized))
  );

  const addressText = [appt.building, appt.inspectionAddress, appt.area, appt.city, appt.emirate]
    .filter(Boolean)
    .join(', ');

  if (!existingByNorm.empty) {
    const existing = existingByNorm.docs[0];
    await updateDoc(doc(db, 'customers', existing.id), {
      fullName: appt.customerName,
      email: appt.customerEmail || existing.data().email || '',
      whatsappNumber: appt.whatsappNumber,
      address: addressText || existing.data().address || '',
      updatedAt: serverTimestamp(),
    });
    return existing.id;
  }

  // Fallback check against legacy phoneNumber field
  const existingByPhone = await getDocs(
    query(collection(db, 'customers'), where('phoneNumber', '==', appt.customerPhone))
  );
  if (!existingByPhone.empty) {
    const existing = existingByPhone.docs[0];
    await updateDoc(doc(db, 'customers', existing.id), {
      normalizedPhone: normalized,
      whatsappNumber: appt.whatsappNumber,
      updatedAt: serverTimestamp(),
    });
    return existing.id;
  }

  const ref = await addDoc(collection(db, 'customers'), {
    fullName: appt.customerName,
    phoneNumber: normalized,
    normalizedPhone: normalized,
    whatsappNumber: appt.whatsappNumber,
    email: appt.customerEmail,
    address: addressText,
    customerType: 'INDIVIDUAL',
    notes: `Created from appointment ${appt.bookingReference}`,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function approveAppointment(
  appointment: Appointment,
  actor: UserProfile,
  inspector?: EmployeeRecord | null
): Promise<void> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable(functions, 'reviewAppointment');
    await fn({ appointmentId: appointment.id, decision: 'confirmed' });
    if (inspector) {
      await assignInspectorToAppointment(appointment, inspector, actor);
    }
    return;
  }

  const db = requireDb();
  const customerId = appointment.linkedCustomerId || (await upsertCustomerFromAppointment(appointment, actor.uid));

  await runTransaction(db, async (tx) => {
    const apptRef = doc(db, 'appointments', appointment.id);
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists()) throw new Error('Appointment record no longer exists.');
    const current = apptSnap.data();

    if (current.status !== 'pending' && current.status !== 'rescheduled') {
      throw new Error('Only pending or rescheduled appointments can be confirmed.');
    }

    const slotRef = doc(db, 'appointmentSlots', current.slotId);
    const slotSnap = await tx.get(slotRef);
    if (!slotSnap.exists() || Number(slotSnap.data().bookedCount || 0) < 1) {
      throw new Error('Slot reservation for this appointment is missing or invalid.');
    }

    const history: AppointmentHistoryEntry[] = Array.isArray(current.bookingHistory)
      ? [...current.bookingHistory]
      : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_CONFIRMED',
      fromStatus: current.status,
      toStatus: 'confirmed',
      note: inspector ? `Confirmed & assigned to ${inspector.displayName}` : 'Approved by team',
    });

    tx.update(apptRef, {
      status: 'confirmed',
      linkedCustomerId: customerId,
      ...(inspector
        ? {
            assignedInspectorId: inspector.uid || inspector.id,
            assignedInspectorName: inspector.displayName,
          }
        : {}),
      reviewedAt: serverTimestamp(),
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName,
      bookingHistory: history,
      updatedAt: serverTimestamp(),
    });
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_CONFIRMED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Confirmed appointment ${appointment.bookingReference} for ${appointment.customerName}`,
  });

  if (inspector) {
    await dispatchNotification({
      userId: inspector.uid || inspector.id,
      type: 'APPOINTMENT_UPDATED',
      title: 'Appointment Assigned',
      message: `You were assigned appointment ${appointment.bookingReference} (${appointment.vehicleMake} ${appointment.vehicleModel}) on ${appointment.appointmentDate} at ${appointment.appointmentStartTime}.`,
      link: '/appointments',
      entityId: appointment.id,
    }).catch(() => undefined);
  }
}

export async function rejectAppointment(
  appointment: Appointment,
  reason: string,
  actor: UserProfile
): Promise<void> {
  if (!reason.trim()) {
    throw new Error('A rejection reason is required.');
  }

  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable(functions, 'reviewAppointment');
    await fn({ appointmentId: appointment.id, decision: 'rejected', reason: reason.trim() });
    return;
  }

  const db = requireDb();
  await runTransaction(db, async (tx) => {
    const apptRef = doc(db, 'appointments', appointment.id);
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists()) throw new Error('Appointment not found.');
    const current = apptSnap.data();

    const slotRef = doc(db, 'appointmentSlots', current.slotId);
    const slotSnap = await tx.get(slotRef);

    if (slotSnap.exists()) {
      const slot = slotSnap.data();
      const activeIds: string[] = Array.isArray(slot.activeAppointmentIds)
        ? slot.activeAppointmentIds
        : [];
      const updatedIds = activeIds.filter((id) => id !== appointment.id);
      const updatedCount = Math.max(
        0,
        activeIds.includes(appointment.id) ? updatedIds.length : Number(slot.bookedCount || 1) - 1
      );
      tx.update(slotRef, {
        activeAppointmentIds: updatedIds,
        bookedCount: updatedCount,
        status: updatedCount >= Number(slot.capacity || 1) ? 'FULL' : 'AVAILABLE',
        updatedAt: serverTimestamp(),
      });
    }

    const history: AppointmentHistoryEntry[] = Array.isArray(current.bookingHistory)
      ? [...current.bookingHistory]
      : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_REJECTED',
      fromStatus: current.status,
      toStatus: 'rejected',
      note: reason.trim(),
    });

    tx.update(apptRef, {
      status: 'rejected',
      rejectionReason: reason.trim(),
      reviewedAt: serverTimestamp(),
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName,
      bookingHistory: history,
      updatedAt: serverTimestamp(),
    });
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_REJECTED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Rejected appointment ${appointment.bookingReference}: ${reason.trim()}`,
  });
}

export async function cancelAppointment(
  appointment: Appointment,
  reason: string,
  actor: UserProfile,
  releaseSlot = true
): Promise<void> {
  if (!reason.trim()) {
    throw new Error('Please provide a cancellation reason.');
  }

  if (useCloudFunctions && releaseSlot) {
    const functions = requireFunctions();
    const fn = httpsCallable(functions, 'reviewAppointment');
    await fn({ appointmentId: appointment.id, decision: 'cancelled', reason: reason.trim() });
    return;
  }

  const db = requireDb();
  await runTransaction(db, async (tx) => {
    const apptRef = doc(db, 'appointments', appointment.id);
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists()) throw new Error('Appointment not found.');
    const current = apptSnap.data();

    if (releaseSlot) {
      const slotRef = doc(db, 'appointmentSlots', current.slotId);
      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists()) {
        const slot = slotSnap.data();
        const activeIds: string[] = Array.isArray(slot.activeAppointmentIds)
          ? slot.activeAppointmentIds
          : [];
        const updatedIds = activeIds.filter((id) => id !== appointment.id);
        const updatedCount = Math.max(
          0,
          activeIds.includes(appointment.id) ? updatedIds.length : Number(slot.bookedCount || 1) - 1
        );
        tx.update(slotRef, {
          activeAppointmentIds: updatedIds,
          bookedCount: updatedCount,
          status: updatedCount >= Number(slot.capacity || 1) ? 'FULL' : 'AVAILABLE',
          updatedAt: serverTimestamp(),
        });
      }
    }

    const history: AppointmentHistoryEntry[] = Array.isArray(current.bookingHistory)
      ? [...current.bookingHistory]
      : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_CANCELLED',
      fromStatus: current.status,
      toStatus: 'cancelled',
      note: `${reason.trim()}${releaseSlot ? ' (slot released)' : ' (slot held)'}`,
    });

    tx.update(apptRef, {
      status: 'cancelled',
      cancellationReason: reason.trim(),
      reviewedAt: serverTimestamp(),
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName,
      bookingHistory: history,
      updatedAt: serverTimestamp(),
    });
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_CANCELLED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Cancelled appointment ${appointment.bookingReference}: ${reason.trim()}`,
  });
}

export async function rescheduleAppointment(
  appointment: Appointment,
  newDate: string,
  newStartTime: string,
  reason: string,
  actor: UserProfile
): Promise<void> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable(functions, 'rescheduleAppointment');
    await fn({ appointmentId: appointment.id, newDate, newStartTime, reason });
    return;
  }

  const db = requireDb();
  const newSlotId = makeSlotId(newDate, newStartTime);
  if (newSlotId === appointment.slotId) {
    throw new Error('Please choose a different date or time slot.');
  }

  await runTransaction(db, async (tx) => {
    const apptRef = doc(db, 'appointments', appointment.id);
    const settingsRef = doc(db, 'bookingSettings', 'default');
    const blockedRef = doc(db, 'blockedDates', newDate);
    const newSlotRef = doc(db, 'appointmentSlots', newSlotId);
    const oldSlotRef = doc(db, 'appointmentSlots', appointment.slotId);

    const [apptSnap, settingsSnap, blockedSnap, newSlotSnap, oldSlotSnap] = await Promise.all([
      tx.get(apptRef),
      tx.get(settingsRef),
      tx.get(blockedRef),
      tx.get(newSlotRef),
      tx.get(oldSlotRef),
    ]);

    if (!apptSnap.exists()) throw new Error('Appointment not found.');
    const current = apptSnap.data();

    const settings: BookingSettings = settingsSnap.exists()
      ? { ...DEFAULT_BOOKING_SETTINGS, ...(settingsSnap.data() as Partial<BookingSettings>) }
      : DEFAULT_BOOKING_SETTINGS;

    if (!isWorkingDay(newDate, settings)) {
      throw new Error('The selected target date is a non-working day.');
    }
    if (blockedSnap.exists()) {
      throw new Error('The selected target date is blocked.');
    }
    if (isSlotInPastDubai(newDate, newStartTime)) {
      throw new Error('Cannot reschedule to a past time slot.');
    }

    const newCapacity = Number(newSlotSnap.exists() ? newSlotSnap.data().capacity : settings.defaultSlotCapacity);
    const newBooked = Number(newSlotSnap.exists() ? newSlotSnap.data().bookedCount : 0);
    const newIds: string[] = newSlotSnap.exists() && Array.isArray(newSlotSnap.data().activeAppointmentIds)
      ? newSlotSnap.data().activeAppointmentIds
      : [];

    if (newBooked >= newCapacity) {
      throw new Error('The selected new time slot is already full.');
    }

    const duration = Number(settings.slotDurationMinutes || 60);
    const newEndTime = minutesToTime(timeToMinutes(newStartTime) + duration);

    // Reserve new slot first
    tx.set(newSlotRef, {
      slotId: newSlotId,
      date: newDate,
      startTime: newStartTime,
      endTime: newEndTime,
      capacity: newCapacity,
      bookedCount: newBooked + 1,
      activeAppointmentIds: [...newIds, appointment.id],
      status: newBooked + 1 >= newCapacity ? 'FULL' : 'AVAILABLE',
      updatedAt: serverTimestamp(),
    });

    // Release old slot atomically
    if (oldSlotSnap.exists()) {
      const oldData = oldSlotSnap.data();
      const oldIds: string[] = Array.isArray(oldData.activeAppointmentIds)
        ? oldData.activeAppointmentIds
        : [];
      const updatedOldIds = oldIds.filter((id) => id !== appointment.id);
      const updatedOldCount = Math.max(
        0,
        oldIds.includes(appointment.id) ? updatedOldIds.length : Number(oldData.bookedCount || 1) - 1
      );
      tx.update(oldSlotRef, {
        activeAppointmentIds: updatedOldIds,
        bookedCount: updatedOldCount,
        status: updatedOldCount >= Number(oldData.capacity || 1) ? 'FULL' : 'AVAILABLE',
        updatedAt: serverTimestamp(),
      });
    }

    const history: AppointmentHistoryEntry[] = Array.isArray(current.bookingHistory)
      ? [...current.bookingHistory]
      : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_RESCHEDULED',
      fromStatus: current.status,
      toStatus: 'rescheduled',
      note: `Rescheduled from ${current.appointmentDate} ${current.appointmentStartTime} to ${newDate} ${newStartTime}${
        reason.trim() ? ` — ${reason.trim()}` : ''
      }`,
    });

    tx.update(apptRef, {
      appointmentDate: newDate,
      appointmentStartTime: newStartTime,
      appointmentEndTime: newEndTime,
      slotId: newSlotId,
      status: 'rescheduled',
      reviewedAt: serverTimestamp(),
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName,
      bookingHistory: history,
      updatedAt: serverTimestamp(),
    });
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_RESCHEDULED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Rescheduled ${appointment.bookingReference} to ${newDate} ${newStartTime}`,
  });
}

export async function assignInspectorToAppointment(
  appointment: Appointment,
  inspector: EmployeeRecord,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  const inspectorUid = inspector.uid || inspector.id;
  const history: AppointmentHistoryEntry[] = [
    ...(appointment.bookingHistory || []),
    {
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'INSPECTOR_ASSIGNED',
      note: `Assigned to ${inspector.displayName}`,
    },
  ];

  await updateDoc(doc(db, 'appointments', appointment.id), {
    assignedInspectorId: inspectorUid,
    assignedInspectorName: inspector.displayName,
    bookingHistory: history,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_INSPECTOR_ASSIGNED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Assigned ${inspector.displayName} to appointment ${appointment.bookingReference}`,
  });

  await dispatchNotification({
    userId: inspectorUid,
    type: 'APPOINTMENT_UPDATED',
    title: 'Inspection Appointment Assigned',
    message: `Assigned ${appointment.bookingReference} (${appointment.vehicleMake} ${appointment.vehicleModel}) on ${appointment.appointmentDate} at ${appointment.appointmentStartTime}.`,
    link: '/appointments',
    entityId: appointment.id,
  }).catch(() => undefined);
}

export async function updateAppointmentInternalNotes(
  appointment: Appointment,
  internalNotes: string,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'appointments', appointment.id), {
    internalNotes: internalNotes.trim(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_NOTES_UPDATED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Updated internal notes on appointment ${appointment.bookingReference}`,
  });
}

export async function markAppointmentCompleted(
  appointment: Appointment,
  actor: UserProfile,
  note = 'Inspection completed'
): Promise<void> {
  const db = requireDb();
  const history: AppointmentHistoryEntry[] = [
    ...(appointment.bookingHistory || []),
    {
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_COMPLETED',
      fromStatus: appointment.status,
      toStatus: 'completed',
      note,
    },
  ];

  await updateDoc(doc(db, 'appointments', appointment.id), {
    status: 'completed',
    bookingHistory: history,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'APPOINTMENT_COMPLETED',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    details: `Marked appointment ${appointment.bookingReference} as completed`,
  });
}

export async function startInspectionFromAppointment(
  appointment: Appointment,
  actor: UserProfile
): Promise<{ inspectionId: string; vehicleId: string; customerId: string }> {
  const db = requireDb();

  if (appointment.linkedInspectionId) {
    return {
      inspectionId: appointment.linkedInspectionId,
      vehicleId: appointment.linkedVehicleId || '',
      customerId: appointment.linkedCustomerId || '',
    };
  }

  // 1. Reuse or create deduplicated customer
  const customerId =
    appointment.linkedCustomerId ||
    (await upsertCustomerFromAppointment(appointment, actor.uid));

  // 2. Reuse existing non-deleted vehicle with same registration, or create one
  const regNorm = appointment.vehicleRegistration.trim().toUpperCase().replace(/\s+/g, '');
  const existingVehSnap = await getDocs(
    query(collection(db, 'vehicles'), where('registrationNumberNormalized', '==', regNorm))
  );
  const existingVehDoc = existingVehSnap.docs.find((d) => d.data().isDeleted !== true);

  let vehicle: Vehicle;
  if (existingVehDoc) {
    vehicle = normalizeDoc<Vehicle>(existingVehDoc.id, existingVehDoc.data());
  } else {
    const newVehPayload = {
      manufacturer: appointment.vehicleMake,
      model: appointment.vehicleModel,
      registrationNumber: appointment.vehicleRegistration.trim().toUpperCase(),
      registrationNumberNormalized: regNorm,
      manufacturingYear: appointment.vehicleYear,
      fuelType: appointment.fuelType,
      transmission: appointment.transmission,
      mileage: appointment.mileage,
      customerId,
      ownerName: appointment.customerName,
      ownerContact: appointment.customerPhone,
      vin: '',
      vinNormalized: '',
      engineNumber: '',
      registrationValidity: '',
      insuranceProvider: '',
      insurancePolicyNumber: '',
      insuranceExpiry: '',
      photoUrls: [],
      status: 'IN_INSPECTION' as const,
      isDeleted: false,
      createdBy: actor.uid,
    };
    const vehRef = await addDoc(collection(db, 'vehicles'), {
      ...newVehPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    vehicle = {
      id: vehRef.id,
      ...newVehPayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  // 3. Create standard 50-point inspection using the existing inspectionService
  const inspectorId = appointment.assignedInspectorId || actor.uid;
  const inspectorName = appointment.assignedInspectorName || actor.displayName;

  const inspectionId = await createInspection(
    {
      vehicle,
      inspectorId,
      inspectorName,
      scheduledDate: appointment.appointmentDate,
      customerName: appointment.customerName,
      appointmentId: appointment.id,
      bookingReference: appointment.bookingReference,
    },
    actor
  );

  const inspSnap = await getDoc(doc(db, 'inspections', inspectionId));
  const reportNumber = inspSnap.exists() ? String(inspSnap.data().reportNumber || '') : '';

  const history: AppointmentHistoryEntry[] = [
    ...(appointment.bookingHistory || []),
    {
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'INSPECTION_STARTED_FROM_APPOINTMENT',
      note: `Created inspection ${reportNumber || inspectionId} for ${vehicle.manufacturer} ${vehicle.model}`,
    },
  ];

  await updateDoc(doc(db, 'appointments', appointment.id), {
    linkedCustomerId: customerId,
    linkedVehicleId: vehicle.id,
    linkedInspectionId: inspectionId,
    linkedInspectionReportNumber: reportNumber,
    bookingHistory: history,
    updatedAt: serverTimestamp(),
  });

  return { inspectionId, vehicleId: vehicle.id, customerId };
}
