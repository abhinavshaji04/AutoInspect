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
  type UpdateData,
  type DocumentData,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { UserProfile, Vehicle } from '../types/models';
import { logActivity, normalizeDoc } from './firestoreHelpers';
import { deleteInspection } from './inspectionService';

export async function listVehicles(includeDeleted = false): Promise<Vehicle[]> {
  const db = requireDb();
  const q = includeDeleted
    ? query(collection(db, 'vehicles'), orderBy('createdAt', 'desc'))
    : query(collection(db, 'vehicles'), where('isDeleted', '==', false));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => normalizeDoc<Vehicle>(d.id, d.data()));
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getVehicleById(vehicleId: string): Promise<Vehicle | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'vehicles', vehicleId));
  if (!snap.exists()) return null;
  return normalizeDoc<Vehicle>(snap.id, snap.data());
}

async function assertUniqueVehicleIdentifiers(
  registrationNumber: string,
  vin: string,
  excludeVehicleId?: string
): Promise<void> {
  const db = requireDb();
  const regNorm = registrationNumber.trim().toUpperCase().replace(/\s+/g, '');
  const vinNorm = vin.trim().toUpperCase().replace(/\s+/g, '');

  const regSnap = await getDocs(
    query(collection(db, 'vehicles'), where('registrationNumberNormalized', '==', regNorm))
  );
  const regDup = regSnap.docs.find((d) => d.id !== excludeVehicleId && d.data().isDeleted !== true);
  if (regDup) {
    throw new Error(`A vehicle with registration number "${registrationNumber}" already exists.`);
  }

  if (vinNorm) {
    const vinSnap = await getDocs(
      query(collection(db, 'vehicles'), where('vinNormalized', '==', vinNorm))
    );
    const vinDup = vinSnap.docs.find((d) => d.id !== excludeVehicleId && d.data().isDeleted !== true);
    if (vinDup) {
      throw new Error(`A vehicle with VIN/chassis number "${vin}" already exists.`);
    }
  }
}

export async function createVehicle(
  data: Omit<
    Vehicle,
    'id' | 'registrationNumberNormalized' | 'vinNormalized' | 'isDeleted' | 'createdBy' | 'createdAt' | 'updatedAt'
  >,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  await assertUniqueVehicleIdentifiers(data.registrationNumber, data.vin);

  const regNorm = data.registrationNumber.trim().toUpperCase().replace(/\s+/g, '');
  const vinNorm = data.vin.trim().toUpperCase().replace(/\s+/g, '');

  const docRef = await addDoc(collection(db, 'vehicles'), {
    ...data,
    registrationNumber: data.registrationNumber.trim().toUpperCase(),
    registrationNumberNormalized: regNorm,
    vin: data.vin.trim().toUpperCase(),
    vinNormalized: vinNorm,
    photoUrls: data.photoUrls || [],
    isDeleted: false,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'VEHICLE_CREATED',
    entityType: 'VEHICLE',
    entityId: docRef.id,
    details: `Registered ${data.manufacturer} ${data.model} (${data.registrationNumber.toUpperCase()})`,
  });

  return docRef.id;
}

export async function updateVehicle(
  vehicleId: string,
  updates: Partial<Omit<Vehicle, 'id' | 'createdAt' | 'createdBy'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  if (updates.registrationNumber !== undefined || updates.vin !== undefined) {
    const existing = await getVehicleById(vehicleId);
    if (!existing) throw new Error('Vehicle record not found.');
    await assertUniqueVehicleIdentifiers(
      updates.registrationNumber ?? existing.registrationNumber,
      updates.vin ?? existing.vin,
      vehicleId
    );
  }

  const payload: UpdateData<DocumentData> = {
    ...updates,
    updatedAt: serverTimestamp(),
  };

  if (updates.registrationNumber !== undefined) {
    payload.registrationNumber = updates.registrationNumber.trim().toUpperCase();
    payload.registrationNumberNormalized = updates.registrationNumber.trim().toUpperCase().replace(/\s+/g, '');
  }
  if (updates.vin !== undefined) {
    payload.vin = updates.vin.trim().toUpperCase();
    payload.vinNormalized = updates.vin.trim().toUpperCase().replace(/\s+/g, '');
  }

  await updateDoc(doc(db, 'vehicles', vehicleId), payload);

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'VEHICLE_UPDATED',
    entityType: 'VEHICLE',
    entityId: vehicleId,
    details: `Updated vehicle details (${vehicleId})`,
  });
}

/**
 * Deletes/archives a vehicle and cascades deletion to all inspections
 * (along with their checklist items, photos, and report records) linked to it.
 */
export async function softDeleteVehicle(vehicleId: string, vehicleLabel: string, actor: UserProfile): Promise<void> {
  const db = requireDb();

  // 1. Find all inspections linked to this vehicle
  const inspSnap = await getDocs(query(collection(db, 'inspections'), where('vehicleId', '==', vehicleId)));

  for (const inspDoc of inspSnap.docs) {
    const data = inspDoc.data();
    await deleteInspection(
      {
        id: inspDoc.id,
        reportNumber: (data.reportNumber as string) || inspDoc.id,
        vehicleId,
        vehicleLabel,
      },
      actor,
      { skipVehicleStatusReset: true, skipActivityLog: true }
    );
  }

  // 2. Archive/soft-delete the vehicle
  await updateDoc(doc(db, 'vehicles', vehicleId), {
    isDeleted: true,
    status: 'INACTIVE',
    deletedAt: serverTimestamp(),
    deletedBy: actor.uid,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'VEHICLE_DELETED',
    entityType: 'VEHICLE',
    entityId: vehicleId,
    details: `Deleted vehicle ${vehicleLabel} and ${inspSnap.size} linked inspection(s)`,
  });
}
