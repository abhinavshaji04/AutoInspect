import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type {
  BlockedDateRecord,
  BookingSettings,
  InspectionServiceItem,
  ServiceableLocation,
  UserProfile,
} from '../types/models';
import { DEFAULT_BOOKING_SETTINGS } from '../utils/bookingTime';
import { logActivity, normalizeDoc } from './firestoreHelpers';

export async function getBookingSettings(): Promise<BookingSettings> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'bookingSettings', 'default'));
  if (!snap.exists()) return DEFAULT_BOOKING_SETTINGS;
  const data = snap.data() as Partial<BookingSettings>;
  return {
    ...DEFAULT_BOOKING_SETTINGS,
    ...data,
    workingDays: Array.isArray(data.workingDays) && data.workingDays.length > 0
      ? data.workingDays
      : DEFAULT_BOOKING_SETTINGS.workingDays,
  };
}

export async function saveBookingSettings(
  settings: BookingSettings,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await setDoc(
    doc(db, 'bookingSettings', 'default'),
    {
      ...settings,
      timezone: settings.timezone || 'Asia/Dubai',
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'BOOKING_SETTINGS_UPDATED',
    entityType: 'BOOKING_SETTINGS',
    entityId: 'default',
    details: `Updated booking schedule (${settings.openingTime}–${settings.closingTime}, ${settings.advanceBookingDays}d window, capacity ${settings.defaultSlotCapacity})`,
  });
}

// --- Inspection Services ---

export async function listBookingServices(activeOnly = false): Promise<InspectionServiceItem[]> {
  const db = requireDb();
  const q = activeOnly
    ? query(collection(db, 'services'), where('isActive', '==', true))
    : query(collection(db, 'services'), orderBy('name', 'asc'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<InspectionServiceItem>(d.id, d.data()))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createBookingService(
  payload: Omit<InspectionServiceItem, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'services'), {
    name: payload.name.trim(),
    description: payload.description.trim(),
    durationMinutes: Number(payload.durationMinutes) || 60,
    price: payload.price === null || payload.price === undefined ? null : Number(payload.price),
    currency: payload.currency?.trim().toUpperCase() || 'AED',
    isActive: Boolean(payload.isActive),
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'SERVICE_CREATED',
    entityType: 'SERVICE',
    entityId: ref.id,
    details: `Created inspection service ${payload.name}`,
  });

  return ref.id;
}

export async function updateBookingService(
  serviceId: string,
  updates: Partial<Omit<InspectionServiceItem, 'id' | 'createdAt'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'services', serviceId), {
    ...updates,
    ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
    ...(updates.description !== undefined ? { description: updates.description.trim() } : {}),
    ...(updates.currency !== undefined ? { currency: updates.currency.trim().toUpperCase() } : {}),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'SERVICE_UPDATED',
    entityType: 'SERVICE',
    entityId: serviceId,
    details: `Updated inspection service ${updates.name || serviceId}`,
  });
}

// --- Serviceable Locations ---

export async function listServiceableLocations(activeOnly = false): Promise<ServiceableLocation[]> {
  const db = requireDb();
  const q = activeOnly
    ? query(collection(db, 'serviceableLocations'), where('isActive', '==', true))
    : query(collection(db, 'serviceableLocations'), orderBy('emirate', 'asc'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<ServiceableLocation>(d.id, d.data()))
    .sort((a, b) => `${a.emirate} ${a.city} ${a.area}`.localeCompare(`${b.emirate} ${b.city} ${b.area}`));
}

export async function createServiceableLocation(
  payload: Omit<ServiceableLocation, 'id' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'serviceableLocations'), {
    country: payload.country.trim() || 'United Arab Emirates',
    emirate: payload.emirate.trim(),
    city: payload.city.trim(),
    area: payload.area.trim(),
    isActive: Boolean(payload.isActive),
    notes: payload.notes?.trim() || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'LOCATION_CREATED',
    entityType: 'LOCATION',
    entityId: ref.id,
    details: `Added serviceable location ${payload.emirate} — ${payload.city}`,
  });

  return ref.id;
}

export async function updateServiceableLocation(
  locationId: string,
  updates: Partial<Omit<ServiceableLocation, 'id' | 'createdAt'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'serviceableLocations', locationId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'LOCATION_UPDATED',
    entityType: 'LOCATION',
    entityId: locationId,
    details: `Updated serviceable location ${locationId}`,
  });
}

export async function deleteServiceableLocation(
  locationId: string,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'serviceableLocations', locationId));
  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'LOCATION_DELETED',
    entityType: 'LOCATION',
    entityId: locationId,
    details: `Deleted serviceable location ${locationId}`,
  });
}

// --- Blocked Dates / Holidays / Closures ---

export async function listBlockedDates(): Promise<BlockedDateRecord[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'blockedDates'), orderBy('date', 'asc')));
  return snap.docs.map((d) => normalizeDoc<BlockedDateRecord>(d.id, d.data()));
}

export async function blockDate(
  payload: { date: string; reason: string; type: 'BLOCKED' | 'HOLIDAY' | 'CLOSURE' },
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await setDoc(doc(db, 'blockedDates', payload.date), {
    date: payload.date,
    reason: payload.reason.trim() || 'Business closed',
    type: payload.type,
    createdBy: actor.uid,
    createdByName: actor.displayName,
    createdAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'DATE_BLOCKED',
    entityType: 'BLOCKED_DATE',
    entityId: payload.date,
    details: `Blocked date ${payload.date} (${payload.type}): ${payload.reason}`,
  });
}

export async function unblockDate(date: string, actor: UserProfile): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'blockedDates', date));

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'DATE_UNBLOCKED',
    entityType: 'BLOCKED_DATE',
    entityId: date,
    details: `Removed date block for ${date}`,
  });
}
