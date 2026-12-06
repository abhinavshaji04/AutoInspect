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
  type UpdateData,
  type DocumentData,
} from 'firebase/firestore';
import { requireDb, useCloudFunctions } from '../config/firebase';
import { dispatchNotification, dispatchNotificationToManagers } from './notificationService';
import type { Defect, DefectAuditEntry, DefectStatus, UserProfile } from '../types/models';
import { logActivity, normalizeDoc } from './firestoreHelpers';

export async function listDefects(filters?: { vehicleId?: string; inspectionId?: string }): Promise<Defect[]> {
  const db = requireDb();
  let q = query(collection(db, 'defects'), orderBy('createdAt', 'desc'));
  if (filters?.vehicleId) {
    q = query(collection(db, 'defects'), where('vehicleId', '==', filters.vehicleId));
  } else if (filters?.inspectionId) {
    q = query(collection(db, 'defects'), where('inspectionId', '==', filters.inspectionId));
  }
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<Defect>(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createDefect(
  data: Omit<Defect, 'id' | 'reportedBy' | 'reportedByName' | 'auditTrail' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const initialAudit: DefectAuditEntry = {
    timestamp: new Date().toISOString(),
    actorId: actor.uid,
    actorName: actor.displayName,
    action: 'DEFECT_CREATED',
    toStatus: data.status,
    note: `Reported with severity ${data.severity}`,
  };

  const ref = await addDoc(collection(db, 'defects'), {
    ...data,
    photoUrls: data.photoUrls || [],
    reportedBy: actor.uid,
    reportedByName: actor.displayName,
    auditTrail: [initialAudit],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'DEFECT_CREATED',
    entityType: 'DEFECT',
    entityId: ref.id,
    details: `Logged ${data.severity} defect "${data.title}" for ${data.vehicleLabel}`,
  });

  if (!useCloudFunctions && data.severity === 'CRITICAL') {
    await dispatchNotificationToManagers({
      type: 'CRITICAL_DEFECT',
      title: 'Critical Defect Identified',
      message: `Critical defect "${data.title}" reported on ${data.vehicleLabel}.`,
      link: '/defects',
      entityId: ref.id,
    }).catch(() => undefined);
  }

  return ref.id;
}

export async function updateDefect(
  defect: Defect,
  updates: Partial<
    Pick<
      Defect,
      | 'status'
      | 'priority'
      | 'severity'
      | 'assignedTechnicianId'
      | 'assignedTechnicianName'
      | 'remarks'
      | 'estimatedCost'
      | 'actualRepairCost'
      | 'photoUrls'
    >
  >,
  actor: UserProfile,
  auditNote?: string
): Promise<void> {
  const db = requireDb();
  const nextStatus: DefectStatus = updates.status ?? defect.status;
  const auditEntry: DefectAuditEntry = {
    timestamp: new Date().toISOString(),
    actorId: actor.uid,
    actorName: actor.displayName,
    action: nextStatus !== defect.status ? 'STATUS_CHANGED' : 'DEFECT_UPDATED',
    fromStatus: defect.status,
    toStatus: nextStatus,
    note: auditNote || updates.remarks || 'Updated defect details',
  };

  const payload: UpdateData<DocumentData> = {
    ...updates,
    auditTrail: [...(defect.auditTrail || []), auditEntry],
    updatedAt: serverTimestamp(),
  };

  if (nextStatus === 'RESOLVED' && !defect.completedAt) {
    payload.completedAt = new Date().toISOString();
  }
  if (nextStatus === 'VERIFIED') {
    payload.verifiedBy = actor.displayName;
    payload.verifiedAt = new Date().toISOString();
  }

  await updateDoc(doc(db, 'defects', defect.id), payload);

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'DEFECT_UPDATED',
    entityType: 'DEFECT',
    entityId: defect.id,
    details: `Updated defect "${defect.title}" (${defect.status} -> ${nextStatus})`,
  });

  if (!useCloudFunctions) {
    if (updates.assignedTechnicianId && updates.assignedTechnicianId !== defect.assignedTechnicianId) {
      await dispatchNotification({
        userId: updates.assignedTechnicianId,
        type: 'REPAIR_ASSIGNED',
        title: 'Repair Task Assigned',
        message: `You were assigned defect "${defect.title}" on ${defect.vehicleLabel}.`,
        link: '/defects',
        entityId: defect.id,
      }).catch(() => undefined);
    }
    if ((nextStatus === 'RESOLVED' || nextStatus === 'VERIFIED') && nextStatus !== defect.status) {
      await dispatchNotificationToManagers({
        type: 'REPAIR_COMPLETED',
        title: 'Defect Repair Completed',
        message: `Defect "${defect.title}" on ${defect.vehicleLabel} is now ${nextStatus.toLowerCase()}.`,
        link: '/defects',
        entityId: defect.id,
      }).catch(() => undefined);
    }
  }
}
