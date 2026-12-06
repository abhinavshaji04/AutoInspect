import {
  addDoc,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { MaintenanceRecord, UserProfile } from '../types/models';
import { logActivity, normalizeDoc } from './firestoreHelpers';

export async function listMaintenanceRecords(vehicleId?: string): Promise<MaintenanceRecord[]> {
  const db = requireDb();
  const q = vehicleId
    ? query(collection(db, 'maintenanceRecords'), where('vehicleId', '==', vehicleId))
    : query(collection(db, 'maintenanceRecords'), orderBy('scheduledDate', 'desc'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<MaintenanceRecord>(d.id, d.data()))
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
}

export async function createMaintenanceRecord(
  data: Omit<MaintenanceRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'maintenanceRecords'), {
    ...data,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'MAINTENANCE_CREATED',
    entityType: 'MAINTENANCE',
    entityId: ref.id,
    details: `Scheduled ${data.maintenanceType} ("${data.title}") for ${data.vehicleLabel}`,
  });

  return ref.id;
}

export async function updateMaintenanceRecord(
  recordId: string,
  updates: Partial<Omit<MaintenanceRecord, 'id' | 'createdBy' | 'createdAt'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'maintenanceRecords', recordId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'MAINTENANCE_UPDATED',
    entityType: 'MAINTENANCE',
    entityId: recordId,
    details: `Updated maintenance record ${recordId} (${updates.status || 'details updated'})`,
  });
}

