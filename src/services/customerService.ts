import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { Customer, Inspection, UserProfile, Vehicle } from '../types/models';
import { logActivity, normalizeDoc } from './firestoreHelpers';

export async function listCustomers(): Promise<Customer[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'customers'), orderBy('createdAt', 'desc')));
  return snap.docs.map((d) => normalizeDoc<Customer>(d.id, d.data()));
}

export async function getCustomerById(customerId: string): Promise<Customer | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'customers', customerId));
  if (!snap.exists()) return null;
  return normalizeDoc<Customer>(snap.id, snap.data());
}

export async function createCustomer(
  data: Omit<Customer, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'customers'), {
    ...data,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'CUSTOMER_CREATED',
    entityType: 'CUSTOMER',
    entityId: ref.id,
    details: `Added customer ${data.fullName} (${data.customerType})`,
  });

  return ref.id;
}

export async function updateCustomer(
  customerId: string,
  updates: Partial<Omit<Customer, 'id' | 'createdBy' | 'createdAt'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'customers', customerId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'CUSTOMER_UPDATED',
    entityType: 'CUSTOMER',
    entityId: customerId,
    details: `Updated customer record (${updates.fullName || customerId})`,
  });
}

export async function getCustomerVehicles(customerId: string): Promise<Vehicle[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'vehicles'), where('customerId', '==', customerId)));
  return snap.docs
    .map((d) => normalizeDoc<Vehicle>(d.id, d.data()))
    .filter((v) => !v.isDeleted)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getCustomerInspections(customerId: string): Promise<Inspection[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'inspections'), where('customerId', '==', customerId)));
  return snap.docs
    .map((d) => normalizeDoc<Inspection>(d.id, d.data()))
    .filter((i) => !(i as Inspection & { isDeleted?: boolean }).isDeleted)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

