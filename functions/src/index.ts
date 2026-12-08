import { randomBytes } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();
const adminAuth = getAuth();

const TIMEZONE = 'Asia/Dubai';

interface BookingSettingsDoc {
  timezone: string;
  workingDays: number[];
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  advanceBookingDays: number;
  defaultSlotCapacity: number;
  enabled: boolean;
}

const DEFAULT_SETTINGS: BookingSettingsDoc = {
  timezone: TIMEZONE,
  workingDays: [1, 2, 3, 4, 5, 6],
  openingTime: '10:00',
  closingTime: '18:00',
  slotDurationMinutes: 60,
  advanceBookingDays: 14,
  defaultSlotCapacity: 1,
  enabled: true,
};

function getDubaiNowParts(): { date: string; time: string; year: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const y = get('year');
  const m = get('month');
  const d = get('day');
  const hh = get('hour') === '24' ? '00' : get('hour');
  const mm = get('minute');
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}`, year: Number(y) };
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getDayOfWeekFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function makeSlotId(date: string, startTime: string): string {
  return `${date}_${startTime.replace(':', '')}`;
}

function generateBookingReference(year: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `AI-${year}-${suffix}`;
}

function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2).replace(/\D/g, '')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.startsWith('971')) return `+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    return `+971${digits.slice(1)}`;
  }
  return `+${digits}`;
}

async function assertAppointmentManager(uid?: string): Promise<{ uid: string; displayName: string; role: string }> {
  if (!uid) throw new HttpsError('unauthenticated', 'Employee authentication required.');
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) throw new HttpsError('permission-denied', 'Employee profile not found.');
  const user = userSnap.data()!;
  if (user.active !== true) throw new HttpsError('permission-denied', 'Account is deactivated.');
  const allowedRoles = ['OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER'];
  if (!allowedRoles.includes(user.role) && user.permissions?.manageInspections !== true) {
    throw new HttpsError('permission-denied', 'Insufficient permissions to manage appointments.');
  }
  return { uid, displayName: user.displayName || 'Staff', role: user.role };
}

export const createPublicBooking = onCall(
  { enforceAppCheck: false },
  async (request) => {
    const data = request.data as Record<string, unknown>;
    if (!data || typeof data !== 'object') {
      throw new HttpsError('invalid-argument', 'Invalid booking payload.');
    }

    const serviceId = String(data.serviceId || '').trim();
    const locationId = String(data.locationId || '').trim();
    const appointmentDate = String(data.appointmentDate || '').trim();
    const appointmentStartTime = String(data.appointmentStartTime || '').trim();
    const customerName = String(data.customerName || '').trim();
    const customerPhone = normalizePhone(String(data.customerPhone || ''));
    const whatsappNumber = normalizePhone(String(data.whatsappNumber || ''));
    const customerEmail = String(data.customerEmail || '').trim().toLowerCase();
    const vehicleMake = String(data.vehicleMake || '').trim();
    const vehicleModel = String(data.vehicleModel || '').trim();
    const vehicleYear = Number(data.vehicleYear);
    const vehicleRegistration = String(data.vehicleRegistration || '').trim().toUpperCase();
    const fuelType = String(data.fuelType || 'PETROL').trim();
    const transmission = String(data.transmission || 'AUTOMATIC').trim();
    const mileage = Number(data.mileage);
    const vehicleNotes = String(data.vehicleNotes || '').trim();
    const building = String(data.building || '').trim();
    const inspectionAddress = String(data.inspectionAddress || '').trim();
    const locationInstructions = String(data.locationInstructions || '').trim();
    const customerNotes = String(data.customerNotes || '').trim();

    if (
      !serviceId ||
      !locationId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) ||
      !/^\d{2}:\d{2}$/.test(appointmentStartTime) ||
      customerName.length < 2 ||
      customerPhone.length < 8 ||
      whatsappNumber.length < 8 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) ||
      !vehicleMake ||
      !vehicleModel ||
      !vehicleRegistration ||
      !Number.isFinite(vehicleYear) ||
      !Number.isFinite(mileage) ||
      mileage < 0 ||
      !inspectionAddress
    ) {
      throw new HttpsError('invalid-argument', 'Please complete all required booking fields.');
    }

    const dubaiNow = getDubaiNowParts();
    const slotId = makeSlotId(appointmentDate, appointmentStartTime);

    const result = await db.runTransaction(async (tx) => {
      const settingsSnap = await tx.get(db.collection('bookingSettings').doc('default'));
      const settings: BookingSettingsDoc = settingsSnap.exists
        ? { ...DEFAULT_SETTINGS, ...(settingsSnap.data() as Partial<BookingSettingsDoc>) }
        : DEFAULT_SETTINGS;

      if (!settings.enabled) {
        throw new HttpsError('failed-precondition', 'Online booking is currently disabled.');
      }

      const maxDate = addDaysToYmd(dubaiNow.date, settings.advanceBookingDays);
      if (appointmentDate < dubaiNow.date || appointmentDate > maxDate) {
        throw new HttpsError('invalid-argument', 'Selected date is outside the advance booking window.');
      }

      const dow = getDayOfWeekFromYmd(appointmentDate);
      if (!settings.workingDays.includes(dow)) {
        throw new HttpsError('failed-precondition', 'The selected day is closed.');
      }

      if (appointmentDate === dubaiNow.date && appointmentStartTime <= dubaiNow.time) {
        throw new HttpsError('failed-precondition', 'Cannot book a time slot that has already passed.');
      }

      const startMins = timeToMinutes(appointmentStartTime);
      const openMins = timeToMinutes(settings.openingTime);
      const closeMins = timeToMinutes(settings.closingTime);
      if (
        startMins < openMins ||
        startMins + settings.slotDurationMinutes > closeMins ||
        (startMins - openMins) % settings.slotDurationMinutes !== 0
      ) {
        throw new HttpsError('invalid-argument', 'Selected time slot is outside operating hours.');
      }

      const appointmentEndTime = minutesToTime(startMins + settings.slotDurationMinutes);

      const [serviceSnap, locationSnap, blockedSnap, slotSnap] = await Promise.all([
        tx.get(db.collection('services').doc(serviceId)),
        tx.get(db.collection('serviceableLocations').doc(locationId)),
        tx.get(db.collection('blockedDates').doc(appointmentDate)),
        tx.get(db.collection('appointmentSlots').doc(slotId)),
      ]);

      if (!serviceSnap.exists || serviceSnap.data()?.isActive !== true) {
        throw new HttpsError('not-found', 'Selected inspection service is unavailable.');
      }
      if (!locationSnap.exists || locationSnap.data()?.isActive !== true) {
        throw new HttpsError('failed-precondition', 'Selected inspection location is not serviceable.');
      }
      if (blockedSnap.exists) {
        throw new HttpsError('failed-precondition', 'Selected date is unavailable due to closure.');
      }

      const serviceData = serviceSnap.data()!;
      const locationData = locationSnap.data()!;

      const existingSlot = slotSnap.exists ? slotSnap.data()! : null;
      const capacity = existingSlot?.capacity ?? settings.defaultSlotCapacity ?? 1;
      const bookedCount = existingSlot?.bookedCount ?? 0;
      const activeIds: string[] = Array.isArray(existingSlot?.activeAppointmentIds)
        ? existingSlot.activeAppointmentIds
        : [];

      if (bookedCount >= capacity) {
        throw new HttpsError('already-exists', 'This time slot has just been reserved. Please choose another time.');
      }

      let bookingReference = '';
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateBookingReference(dubaiNow.year);
        const refDoc = await tx.get(db.collection('bookingReferences').doc(candidate));
        if (!refDoc.exists) {
          bookingReference = candidate;
          break;
        }
      }
      if (!bookingReference) {
        throw new HttpsError('internal', 'Unable to allocate unique booking reference. Please retry.');
      }

      const custQuery = await tx.get(
        db.collection('customers').where('normalizedPhone', '==', customerPhone).limit(1)
      );
      let linkedCustomerId = '';
      if (!custQuery.empty) {
        const custDoc = custQuery.docs[0];
        linkedCustomerId = custDoc.id;
        tx.update(custDoc.ref, {
          fullName: customerName,
          email: customerEmail || custDoc.data().email || '',
          whatsappNumber,
          address: inspectionAddress,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        const newCustRef = db.collection('customers').doc();
        linkedCustomerId = newCustRef.id;
        tx.set(newCustRef, {
          fullName: customerName,
          phoneNumber: customerPhone,
          normalizedPhone: customerPhone,
          whatsappNumber,
          email: customerEmail,
          address: `${inspectionAddress}, ${locationData.city}, ${locationData.emirate}`,
          customerType: 'INDIVIDUAL',
          notes: 'Created from online appointment booking',
          createdBy: 'PUBLIC_BOOKING',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const apptRef = db.collection('appointments').doc();
      const newBookedCount = bookedCount + 1;
      const newActiveIds = [...activeIds, apptRef.id];

      tx.set(
        db.collection('appointmentSlots').doc(slotId),
        {
          slotId,
          date: appointmentDate,
          startTime: appointmentStartTime,
          endTime: appointmentEndTime,
          capacity,
          bookedCount: newBookedCount,
          activeAppointmentIds: newActiveIds,
          status: newBookedCount >= capacity ? 'FULL' : 'AVAILABLE',
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      tx.set(db.collection('bookingReferences').doc(bookingReference), {
        appointmentId: apptRef.id,
        createdAt: FieldValue.serverTimestamp(),
      });

      const nowIso = new Date().toISOString();
      tx.set(apptRef, {
        bookingReference,
        customerName,
        customerPhone,
        whatsappNumber,
        customerEmail,
        serviceId,
        serviceName: serviceData.name,
        servicePrice: serviceData.price ?? null,
        serviceCurrency: serviceData.currency || 'AED',
        serviceDurationMinutes: serviceData.durationMinutes || settings.slotDurationMinutes,
        vehicleMake,
        vehicleModel,
        vehicleYear,
        vehicleRegistration,
        fuelType,
        transmission,
        mileage,
        vehicleNotes,
        country: locationData.country || 'United Arab Emirates',
        emirate: locationData.emirate,
        city: locationData.city,
        area: String(data.area || locationData.area || '').trim(),
        building,
        inspectionAddress,
        locationInstructions,
        locationId,
        appointmentDate,
        appointmentStartTime,
        appointmentEndTime,
        timezone: TIMEZONE,
        slotId,
        status: 'pending',
        customerNotes,
        assignedInspectorId: '',
        assignedInspectorName: '',
        internalNotes: '',
        linkedCustomerId,
        bookingHistory: [
          {
            timestamp: nowIso,
            actorId: 'CUSTOMER',
            actorName: customerName,
            action: 'BOOKING_SUBMITTED',
            toStatus: 'pending',
            note: `Requested ${serviceData.name} on ${appointmentDate} at ${appointmentStartTime} (${TIMEZONE})`,
          },
        ],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        appointmentId: apptRef.id,
        bookingReference,
        appointmentDate,
        appointmentStartTime,
        appointmentEndTime,
        serviceName: serviceData.name,
        servicePrice: serviceData.price ?? null,
        serviceCurrency: serviceData.currency || 'AED',
      };
    });

    // Notify managers asynchronously
    const managersSnap = await db
      .collection('employees')
      .where('role', 'in', ['OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER'])
      .get();
    if (!managersSnap.empty) {
      const batch = db.batch();
      for (const m of managersSnap.docs) {
        if (m.data().active !== true) continue;
        const nRef = db.collection('notifications').doc();
        batch.set(nRef, {
          userId: m.data().uid || m.id,
          type: 'APPOINTMENT_CREATED',
          title: 'New Appointment Booking',
          message: `${customerName} requested ${result.serviceName} (${result.bookingReference}) for ${appointmentDate} at ${appointmentStartTime}.`,
          link: '/appointments',
          entityId: result.appointmentId,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }

    return result;
  }
);

export const reviewAppointment = onCall(async (request) => {
  const actor = await assertAppointmentManager(request.auth?.uid);
  const data = request.data as {
    appointmentId: string;
    decision: 'confirmed' | 'rejected' | 'cancelled' | 'completed';
    reason?: string;
  };

  if (!data?.appointmentId || !data?.decision) {
    throw new HttpsError('invalid-argument', 'Appointment ID and decision are required.');
  }

  if (data.decision === 'rejected' && !data.reason?.trim()) {
    throw new HttpsError('invalid-argument', 'A rejection reason is required.');
  }

  await db.runTransaction(async (tx) => {
    const apptRef = db.collection('appointments').doc(data.appointmentId);
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists) throw new HttpsError('not-found', 'Appointment not found.');
    const appt = apptSnap.data()!;

    const slotRef = db.collection('appointmentSlots').doc(appt.slotId);
    const slotSnap = await tx.get(slotRef);

    if (data.decision === 'confirmed') {
      if (appt.status !== 'pending' && appt.status !== 'rescheduled') {
        throw new HttpsError('failed-precondition', 'Only pending or rescheduled appointments can be confirmed.');
      }
      if (!slotSnap.exists || (slotSnap.data()?.bookedCount ?? 0) < 1) {
        throw new HttpsError('failed-precondition', 'Slot reservation is no longer valid.');
      }
    }

    if (data.decision === 'rejected' || data.decision === 'cancelled') {
      if (slotSnap.exists) {
        const slot = slotSnap.data()!;
        const activeIds: string[] = Array.isArray(slot.activeAppointmentIds) ? slot.activeAppointmentIds : [];
        const updatedIds = activeIds.filter((id) => id !== data.appointmentId);
        const updatedCount = Math.max(0, updatedIds.length > 0 ? updatedIds.length : (slot.bookedCount || 1) - 1);
        tx.update(slotRef, {
          activeAppointmentIds: updatedIds,
          bookedCount: updatedCount,
          status: updatedCount >= (slot.capacity || 1) ? 'FULL' : 'AVAILABLE',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    const history = Array.isArray(appt.bookingHistory) ? appt.bookingHistory : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: `STATUS_${data.decision.toUpperCase()}`,
      fromStatus: appt.status,
      toStatus: data.decision,
      note: data.reason?.trim() || '',
    });

    tx.update(apptRef, {
      status: data.decision,
      reviewedAt: FieldValue.serverTimestamp(),
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName,
      ...(data.decision === 'rejected' ? { rejectionReason: data.reason?.trim() || '' } : {}),
      ...(data.decision === 'cancelled' ? { cancellationReason: data.reason?.trim() || '' } : {}),
      bookingHistory: history,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { success: true };
});

export const rescheduleAppointment = onCall(async (request) => {
  const actor = await assertAppointmentManager(request.auth?.uid);
  const data = request.data as {
    appointmentId: string;
    newDate: string;
    newStartTime: string;
    reason?: string;
  };

  if (!data?.appointmentId || !/^\d{4}-\d{2}-\d{2}$/.test(data.newDate) || !/^\d{2}:\d{2}$/.test(data.newStartTime)) {
    throw new HttpsError('invalid-argument', 'Valid appointment ID, date, and start time are required.');
  }

  await db.runTransaction(async (tx) => {
    const apptRef = db.collection('appointments').doc(data.appointmentId);
    const apptSnap = await tx.get(apptRef);
    if (!apptSnap.exists) throw new HttpsError('not-found', 'Appointment not found.');
    const appt = apptSnap.data()!;

    const settingsSnap = await tx.get(db.collection('bookingSettings').doc('default'));
    const settings: BookingSettingsDoc = settingsSnap.exists
      ? { ...DEFAULT_SETTINGS, ...(settingsSnap.data() as Partial<BookingSettingsDoc>) }
      : DEFAULT_SETTINGS;

    const blockedSnap = await tx.get(db.collection('blockedDates').doc(data.newDate));
    if (blockedSnap.exists) {
      throw new HttpsError('failed-precondition', 'Target date is blocked.');
    }

    const newSlotId = makeSlotId(data.newDate, data.newStartTime);
    const oldSlotId = appt.slotId;
    if (newSlotId === oldSlotId) {
      throw new HttpsError('invalid-argument', 'New date and time match the existing appointment.');
    }

    const newSlotRef = db.collection('appointmentSlots').doc(newSlotId);
    const oldSlotRef = db.collection('appointmentSlots').doc(oldSlotId);
    const [newSlotSnap, oldSlotSnap] = await Promise.all([tx.get(newSlotRef), tx.get(oldSlotRef)]);

    const newCapacity = newSlotSnap.exists ? newSlotSnap.data()!.capacity : settings.defaultSlotCapacity;
    const newBooked = newSlotSnap.exists ? newSlotSnap.data()!.bookedCount : 0;
    const newIds: string[] = newSlotSnap.exists && Array.isArray(newSlotSnap.data()!.activeAppointmentIds)
      ? newSlotSnap.data()!.activeAppointmentIds
      : [];

    if (newBooked >= newCapacity) {
      throw new HttpsError('already-exists', 'The target slot is already full.');
    }

    const startMins = timeToMinutes(data.newStartTime);
    const newEndTime = minutesToTime(startMins + settings.slotDurationMinutes);

    // Reserve new slot
    tx.set(
      newSlotRef,
      {
        slotId: newSlotId,
        date: data.newDate,
        startTime: data.newStartTime,
        endTime: newEndTime,
        capacity: newCapacity,
        bookedCount: newBooked + 1,
        activeAppointmentIds: [...newIds, data.appointmentId],
        status: newBooked + 1 >= newCapacity ? 'FULL' : 'AVAILABLE',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // Release old slot
    if (oldSlotSnap.exists) {
      const oldData = oldSlotSnap.data()!;
      const oldIds: string[] = Array.isArray(oldData.activeAppointmentIds) ? oldData.activeAppointmentIds : [];
      const updatedOldIds = oldIds.filter((id) => id !== data.appointmentId);
      const updatedOldCount = Math.max(0, updatedOldIds.length > 0 ? updatedOldIds.length : (oldData.bookedCount || 1) - 1);
      tx.update(oldSlotRef, {
        activeAppointmentIds: updatedOldIds,
        bookedCount: updatedOldCount,
        status: updatedOldCount >= (oldData.capacity || 1) ? 'FULL' : 'AVAILABLE',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const history = Array.isArray(appt.bookingHistory) ? appt.bookingHistory : [];
    history.push({
      timestamp: new Date().toISOString(),
      actorId: actor.uid,
      actorName: actor.displayName,
      action: 'APPOINTMENT_RESCHEDULED',
      fromStatus: appt.status,
      toStatus: 'rescheduled',
      note: `Rescheduled from ${appt.appointmentDate} ${appt.appointmentStartTime} to ${data.newDate} ${data.newStartTime}${data.reason ? `: ${data.reason}` : ''}`,
    });

    tx.update(apptRef, {
      appointmentDate: data.newDate,
      appointmentStartTime: data.newStartTime,
      appointmentEndTime: newEndTime,
      slotId: newSlotId,
      status: 'rescheduled',
      bookingHistory: history,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { success: true };
});

// --- Core Auth & Employee Management Cloud Functions ---

const DEFAULT_ROLE_PERMISSIONS: Record<string, Record<string, boolean>> = {
  OWNER: {
    manageAdmins: true,
    manageEmployees: true,
    manageVehicles: true,
    manageInspections: true,
    approveInspections: true,
    conductInspections: true,
    manageDefects: true,
    manageMaintenance: true,
    manageCustomers: true,
    viewAnalytics: true,
    exportReports: true,
    manageSettings: true,
    viewActivityLogs: true,
  },
  ADMINISTRATOR: {
    manageAdmins: false,
    manageEmployees: true,
    manageVehicles: true,
    manageInspections: true,
    approveInspections: true,
    conductInspections: true,
    manageDefects: true,
    manageMaintenance: true,
    manageCustomers: true,
    viewAnalytics: true,
    exportReports: true,
    manageSettings: true,
    viewActivityLogs: true,
  },
  INSPECTION_MANAGER: {
    manageAdmins: false,
    manageEmployees: false,
    manageVehicles: true,
    manageInspections: true,
    approveInspections: true,
    conductInspections: true,
    manageDefects: true,
    manageMaintenance: true,
    manageCustomers: true,
    viewAnalytics: true,
    exportReports: true,
    manageSettings: false,
    viewActivityLogs: true,
  },
  INSPECTION_TECHNICIAN: {
    manageAdmins: false,
    manageEmployees: false,
    manageVehicles: false,
    manageInspections: false,
    approveInspections: false,
    conductInspections: true,
    manageDefects: true,
    manageMaintenance: true,
    manageCustomers: false,
    viewAnalytics: false,
    exportReports: true,
    manageSettings: false,
    viewActivityLogs: false,
  },
  VIEWER: {
    manageAdmins: false,
    manageEmployees: false,
    manageVehicles: false,
    manageInspections: false,
    approveInspections: false,
    conductInspections: false,
    manageDefects: false,
    manageMaintenance: false,
    manageCustomers: false,
    viewAnalytics: true,
    exportReports: false,
    manageSettings: false,
    viewActivityLogs: false,
  },
};

export const checkBootstrapStatus = onCall(async () => {
  const snap = await db.collection('settings').doc('systemBootstrap').get();
  return {
    ownerInitialized: snap.exists && snap.data()?.ownerInitialized === true,
  };
});

export const bootstrapOwner = onCall(async (request) => {
  const data = request.data as {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
    setupToken?: string;
  };

  if (!data?.email || !data?.password || data.password.length < 8 || !data?.displayName?.trim()) {
    throw new HttpsError('invalid-argument', 'Valid email, password (8+ chars), and display name are required.');
  }

  const configuredToken = process.env.OWNER_SETUP_TOKEN;
  if (configuredToken && data.setupToken !== configuredToken) {
    throw new HttpsError('permission-denied', 'Invalid owner setup token.');
  }

  const bootstrapRef = db.collection('settings').doc('systemBootstrap');
  const existing = await bootstrapRef.get();
  if (existing.exists && existing.data()?.ownerInitialized === true) {
    throw new HttpsError('already-exists', 'An Owner account is already initialized.');
  }

  const normalizedEmail = data.email.trim().toLowerCase();
  const trimmedName = data.displayName.trim();
  const userRecord = await adminAuth.createUser({
    email: normalizedEmail,
    password: data.password,
    displayName: trimmedName,
  });

  const uid = userRecord.uid;
  const permissions = DEFAULT_ROLE_PERMISSIONS.OWNER;
  const batch = db.batch();

  batch.set(bootstrapRef, {
    ownerInitialized: true,
    ownerUid: uid,
    ownerInitializedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('users').doc(uid), {
    uid,
    email: normalizedEmail,
    displayName: trimmedName,
    phone: data.phone?.trim() || '',
    role: 'OWNER',
    active: true,
    permissions,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('employees').doc(uid), {
    uid,
    email: normalizedEmail,
    displayName: trimmedName,
    phone: data.phone?.trim() || '',
    role: 'OWNER',
    department: 'Executive Management',
    designation: 'Platform Owner',
    active: true,
    permissions,
    completedInspectionsCount: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('activityLogs').doc(), {
    actorId: uid,
    actorName: trimmedName,
    actorRole: 'OWNER',
    action: 'OWNER_BOOTSTRAP',
    entityType: 'USER',
    entityId: uid,
    details: 'Initial platform Owner account initialized',
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
  return { uid, email: normalizedEmail };
});

export const createEmployeeAccount = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) throw new HttpsError('unauthenticated', 'Authentication required.');
  const callerSnap = await db.collection('users').doc(callerUid).get();
  if (!callerSnap.exists || callerSnap.data()?.active !== true) {
    throw new HttpsError('permission-denied', 'Active employee account required.');
  }
  const caller = callerSnap.data()!;
  if (
    caller.role !== 'OWNER' &&
    caller.role !== 'ADMINISTRATOR' &&
    caller.permissions?.manageEmployees !== true
  ) {
    throw new HttpsError('permission-denied', 'Not authorized to provision employee accounts.');
  }

  const data = request.data as {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
    role: string;
    department?: string;
    designation?: string;
    permissions?: Record<string, boolean>;
  };

  if (!data?.email || !data?.password || data.password.length < 8 || !data?.displayName?.trim()) {
    throw new HttpsError('invalid-argument', 'Valid email, password (8+ chars), and display name are required.');
  }
  if (data.role === 'OWNER') {
    throw new HttpsError('permission-denied', 'Cannot create additional OWNER accounts.');
  }
  if (data.role === 'ADMINISTRATOR' && caller.role !== 'OWNER') {
    throw new HttpsError('permission-denied', 'Only the Owner can create Administrator accounts.');
  }
  if (!DEFAULT_ROLE_PERMISSIONS[data.role]) {
    throw new HttpsError('invalid-argument', 'Invalid employee role.');
  }

  const normalizedEmail = data.email.trim().toLowerCase();
  const trimmedName = data.displayName.trim();
  const userRecord = await adminAuth.createUser({
    email: normalizedEmail,
    password: data.password,
    displayName: trimmedName,
  });

  const newUid = userRecord.uid;
  const effectivePermissions = {
    ...DEFAULT_ROLE_PERMISSIONS[data.role],
    ...(data.permissions || {}),
    manageAdmins: false,
  };

  const batch = db.batch();
  batch.set(db.collection('users').doc(newUid), {
    uid: newUid,
    email: normalizedEmail,
    displayName: trimmedName,
    phone: data.phone?.trim() || '',
    role: data.role,
    active: true,
    permissions: effectivePermissions,
    createdBy: callerUid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('employees').doc(newUid), {
    uid: newUid,
    email: normalizedEmail,
    displayName: trimmedName,
    phone: data.phone?.trim() || '',
    role: data.role,
    department: data.department?.trim() || 'Operations',
    designation: data.designation?.trim() || data.role.replace(/_/g, ' '),
    active: true,
    permissions: effectivePermissions,
    completedInspectionsCount: 0,
    createdBy: callerUid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('activityLogs').doc(), {
    actorId: callerUid,
    actorName: caller.displayName || 'Administrator',
    actorRole: caller.role,
    action: 'EMPLOYEE_CREATED',
    entityType: 'EMPLOYEE',
    entityId: newUid,
    details: `Provisioned ${data.role} account for ${trimmedName} (${normalizedEmail})`,
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
  return { uid: newUid };
});

export const updateEmployeeRoleAndStatus = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) throw new HttpsError('unauthenticated', 'Authentication required.');
  const callerSnap = await db.collection('users').doc(callerUid).get();
  if (!callerSnap.exists || callerSnap.data()?.active !== true) {
    throw new HttpsError('permission-denied', 'Active employee account required.');
  }
  const caller = callerSnap.data()!;
  if (
    caller.role !== 'OWNER' &&
    caller.role !== 'ADMINISTRATOR' &&
    caller.permissions?.manageEmployees !== true
  ) {
    throw new HttpsError('permission-denied', 'Not authorized to update employee access.');
  }

  const data = request.data as {
    targetUid: string;
    role?: string;
    active?: boolean;
    permissions?: Record<string, boolean>;
  };

  if (!data?.targetUid) throw new HttpsError('invalid-argument', 'Target employee UID is required.');
  if (data.targetUid === callerUid && data.active === false) {
    throw new HttpsError('failed-precondition', 'You cannot deactivate your own account.');
  }

  const targetSnap = await db.collection('users').doc(data.targetUid).get();
  if (!targetSnap.exists) throw new HttpsError('not-found', 'Target employee not found.');
  const target = targetSnap.data()!;
  if (target.role === 'OWNER') {
    throw new HttpsError('permission-denied', 'Owner account role/status cannot be modified here.');
  }
  if ((target.role === 'ADMINISTRATOR' || data.role === 'ADMINISTRATOR') && caller.role !== 'OWNER') {
    throw new HttpsError('permission-denied', 'Only the Owner can modify Administrator access.');
  }

  if (data.active !== undefined) {
    await adminAuth.updateUser(data.targetUid, { disabled: !data.active });
  }

  const updates: Record<string, unknown> = {
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (data.role !== undefined) updates.role = data.role;
  if (data.active !== undefined) updates.active = data.active;
  if (data.permissions !== undefined) {
    updates.permissions = { ...data.permissions, manageAdmins: false };
  }

  const batch = db.batch();
  batch.update(db.collection('users').doc(data.targetUid), updates);
  batch.update(db.collection('employees').doc(data.targetUid), updates);
  batch.set(db.collection('activityLogs').doc(), {
    actorId: callerUid,
    actorName: caller.displayName || 'Administrator',
    actorRole: caller.role,
    action: 'EMPLOYEE_ACCESS_UPDATED',
    entityType: 'EMPLOYEE',
    entityId: data.targetUid,
    details: `Updated access: role=${data.role ?? 'unchanged'}, active=${data.active ?? 'unchanged'}`,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { success: true };
});
