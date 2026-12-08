import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { requireDb, useCloudFunctions } from '../config/firebase';
import { dispatchNotification, dispatchNotificationToManagers } from './notificationService';
import { INSPECTION_CHECKLIST_TEMPLATE } from '../constants/inspectionTemplate';
import type {
  ChecklistItemStatus,
  Inspection,
  InspectionItem,
  ReportRecord,
  ScoringWeightsConfig,
  UserProfile,
  Vehicle,
} from '../types/models';
import { calculateVehicleHealthScore } from '../utils/healthScoring';
import { logActivity, normalizeDoc } from './firestoreHelpers';

function generateReportNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `AI-${y}${m}${d}-${rand}`;
}

export async function listInspections(filters?: {
  vehicleId?: string;
  inspectorId?: string;
  status?: string;
}): Promise<Inspection[]> {
  const db = requireDb();
  let q = query(collection(db, 'inspections'), orderBy('createdAt', 'desc'));
  if (filters?.vehicleId) {
    q = query(collection(db, 'inspections'), where('vehicleId', '==', filters.vehicleId));
  } else if (filters?.inspectorId) {
    q = query(collection(db, 'inspections'), where('inspectorId', '==', filters.inspectorId));
  } else if (filters?.status) {
    q = query(collection(db, 'inspections'), where('status', '==', filters.status));
  }
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<Inspection>(d.id, d.data()))
    .filter((i) => !(i as Inspection & { isDeleted?: boolean }).isDeleted)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getInspectionById(inspectionId: string): Promise<Inspection | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'inspections', inspectionId));
  if (!snap.exists()) return null;
  return normalizeDoc<Inspection>(snap.id, snap.data());
}

export async function getInspectionItems(inspectionId: string): Promise<InspectionItem[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'inspectionItems'), where('inspectionId', '==', inspectionId)));
  const items = snap.docs.map((d) => normalizeDoc<InspectionItem>(d.id, d.data()));
  const orderMap = new Map(INSPECTION_CHECKLIST_TEMPLATE.map((t, idx) => [t.key, idx]));
  return items.sort((a, b) => (orderMap.get(a.key) ?? 999) - (orderMap.get(b.key) ?? 999));
}

export async function createInspection(
  params: {
    vehicle: Vehicle;
    inspectorId: string;
    inspectorName: string;
    scheduledDate: string;
    customerName?: string;
    appointmentId?: string;
    bookingReference?: string;
  },
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const batch = writeBatch(db);
  const inspRef = doc(collection(db, 'inspections'));
  const reportNumber = generateReportNumber();
  const vehicleLabel = `${params.vehicle.manufacturer} ${params.vehicle.model} (${params.vehicle.manufacturingYear})`;

  batch.set(inspRef, {
    reportNumber,
    vehicleId: params.vehicle.id,
    vehicleLabel,
    registrationNumber: params.vehicle.registrationNumber,
    customerId: params.vehicle.customerId || '',
    customerName: params.customerName || params.vehicle.ownerName,
    ...(params.appointmentId ? { appointmentId: params.appointmentId } : {}),
    ...(params.bookingReference ? { bookingReference: params.bookingReference } : {}),
    inspectorId: params.inspectorId,
    inspectorName: params.inspectorName,
    scheduledDate: params.scheduledDate,
    status: 'SCHEDULED',
    odometerAtInspection: params.vehicle.mileage,
    generalRemarks: '',
    recommendations: '',
    totalItems: INSPECTION_CHECKLIST_TEMPLATE.length,
    completedItems: 0,
    criticalDefectCount: 0,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const tpl of INSPECTION_CHECKLIST_TEMPLATE) {
    const itemRef = doc(collection(db, 'inspectionItems'));
    batch.set(itemRef, {
      inspectionId: inspRef.id,
      key: tpl.key,
      label: tpl.label,
      category: tpl.category,
      impactDomain: tpl.impactDomain,
      weight: tpl.weight,
      status: 'PENDING' as ChecklistItemStatus,
      remarks: '',
      defectDescription: '',
      photoIds: [],
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'vehicles', params.vehicle.id), {
    status: 'IN_INSPECTION',
    updatedAt: serverTimestamp(),
  });

  await batch.commit();

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'INSPECTION_CREATED',
    entityType: 'INSPECTION',
    entityId: inspRef.id,
    details: `Scheduled inspection ${reportNumber} for ${vehicleLabel} assigned to ${params.inspectorName}`,
  });

  if (!useCloudFunctions && params.inspectorId) {
    await dispatchNotification({
      userId: params.inspectorId,
      type: 'INSPECTION_ASSIGNED',
      title: 'New Inspection Assigned',
      message: `You have been assigned inspection ${reportNumber} for ${vehicleLabel}.`,
      link: `/inspections/${inspRef.id}`,
      entityId: inspRef.id,
    }).catch(() => undefined);
  }

  return inspRef.id;
}

export async function startInspection(inspectionId: string, actor: UserProfile): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'inspections', inspectionId), {
    status: 'IN_PROGRESS',
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'INSPECTION_STARTED',
    entityType: 'INSPECTION',
    entityId: inspectionId,
    details: 'Started digital inspection workflow',
  });
}

export async function updateInspectionChecklistItem(
  itemId: string,
  updates: Partial<Pick<InspectionItem, 'status' | 'remarks' | 'defectDescription' | 'photoIds'>>
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'inspectionItems', itemId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function saveInspectionDraft(
  inspectionId: string,
  items: InspectionItem[],
  fields: {
    generalRemarks: string;
    recommendations: string;
    odometerAtInspection?: number;
  },
  scoringConfig?: ScoringWeightsConfig
): Promise<void> {
  const db = requireDb();
  const scoreResult = calculateVehicleHealthScore(items, scoringConfig);

  await updateDoc(doc(db, 'inspections', inspectionId), {
    generalRemarks: fields.generalRemarks,
    recommendations: fields.recommendations,
    ...(fields.odometerAtInspection !== undefined ? { odometerAtInspection: fields.odometerAtInspection } : {}),
    healthScore: scoreResult.overallScore,
    conditionGrade: scoreResult.grade,
    scoreBreakdown: scoreResult,
    completedItems: scoreResult.completedItems,
    totalItems: scoreResult.totalItems,
    criticalDefectCount: scoreResult.safetyCriticalDefects,
    updatedAt: serverTimestamp(),
  });
}

export async function submitCompletedInspection(
  inspection: Inspection,
  items: InspectionItem[],
  fields: {
    generalRemarks: string;
    recommendations: string;
    odometerAtInspection?: number;
  },
  actor: UserProfile,
  scoringConfig?: ScoringWeightsConfig
): Promise<void> {
  const db = requireDb();
  const scoreResult = calculateVehicleHealthScore(items, scoringConfig);

  if (!scoreResult.isComplete) {
    const pendingCount = scoreResult.totalItems - scoreResult.completedItems;
    throw new Error(
      `Cannot submit incomplete inspection. ${pendingCount} checklist item(s) are still marked Pending.`
    );
  }

  // Require defect description for critical items
  const missingDefectDesc = items.filter((i) => i.status === 'CRITICAL' && !i.defectDescription.trim() && !i.remarks.trim());
  if (missingDefectDesc.length > 0) {
    throw new Error(
      `Please enter remarks or defect description for all Critical items (${missingDefectDesc[0].label}).`
    );
  }

  await updateDoc(doc(db, 'inspections', inspection.id), {
    status: 'SUBMITTED',
    submittedAt: serverTimestamp(),
    generalRemarks: fields.generalRemarks,
    recommendations: fields.recommendations,
    ...(fields.odometerAtInspection !== undefined ? { odometerAtInspection: fields.odometerAtInspection } : {}),
    healthScore: scoreResult.overallScore,
    conditionGrade: scoreResult.grade,
    scoreBreakdown: scoreResult,
    completedItems: scoreResult.completedItems,
    totalItems: scoreResult.totalItems,
    criticalDefectCount: scoreResult.safetyCriticalDefects,
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'INSPECTION_SUBMITTED',
    entityType: 'INSPECTION',
    entityId: inspection.id,
    details: `Submitted inspection ${inspection.reportNumber} with score ${scoreResult.overallScore}/100 (${scoreResult.grade})`,
  });

  if (!useCloudFunctions) {
    await dispatchNotificationToManagers({
      type: 'INSPECTION_COMPLETED',
      title: 'Inspection Ready for Review',
      message: `${inspection.inspectorName} submitted inspection ${inspection.reportNumber} for ${inspection.vehicleLabel} (Score: ${scoreResult.overallScore}%).`,
      link: `/inspections/${inspection.id}`,
      entityId: inspection.id,
    }).catch(() => undefined);
  }
}

export async function reviewInspectionReport(
  inspection: Inspection,
  decision: 'APPROVED' | 'REJECTED',
  actor: UserProfile,
  rejectionReason?: string
): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);
  const inspRef = doc(db, 'inspections', inspection.id);

  if (decision === 'APPROVED') {
    batch.update(inspRef, {
      status: 'APPROVED',
      approvedAt: serverTimestamp(),
      approvedBy: actor.uid,
      approvedByName: actor.displayName,
      rejectionReason: '',
      updatedAt: serverTimestamp(),
    });

    const vehicleStatus = inspection.criticalDefectCount > 0 ? 'IN_REPAIR' : 'ACTIVE';
    batch.update(doc(db, 'vehicles', inspection.vehicleId), {
      latestHealthScore: inspection.healthScore ?? 0,
      latestConditionGrade: inspection.conditionGrade ?? 'AVERAGE',
      lastInspectionDate: new Date().toISOString(),
      ...(inspection.odometerAtInspection ? { mileage: inspection.odometerAtInspection } : {}),
      status: vehicleStatus,
      updatedAt: serverTimestamp(),
    });

    if (inspection.inspectorId) {
      batch.update(doc(db, 'employees', inspection.inspectorId), {
        completedInspectionsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    if (inspection.appointmentId) {
      batch.update(doc(db, 'appointments', inspection.appointmentId), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    batch.update(inspRef, {
      status: 'REJECTED',
      rejectionReason: rejectionReason?.trim() || 'Requires additional verification.',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: decision === 'APPROVED' ? 'INSPECTION_APPROVED' : 'INSPECTION_REJECTED',
    entityType: 'INSPECTION',
    entityId: inspection.id,
    details:
      decision === 'APPROVED'
        ? `Approved inspection report ${inspection.reportNumber}`
        : `Rejected inspection report ${inspection.reportNumber}: ${rejectionReason || ''}`,
  });

  if (!useCloudFunctions && decision === 'APPROVED' && inspection.inspectorId) {
    await dispatchNotification({
      userId: inspection.inspectorId,
      type: 'INSPECTION_APPROVED',
      title: 'Inspection Approved',
      message: `Your inspection report ${inspection.reportNumber} for ${inspection.vehicleLabel} has been approved.`,
      link: `/inspections/${inspection.id}`,
      entityId: inspection.id,
    }).catch(() => undefined);
  }
}

export async function recordGeneratedReport(
  inspection: Inspection,
  actor: UserProfile
): Promise<string> {
  const db = requireDb();
  const ref = await addDoc(collection(db, 'reports'), {
    reportNumber: inspection.reportNumber,
    inspectionId: inspection.id,
    vehicleId: inspection.vehicleId,
    vehicleLabel: inspection.vehicleLabel,
    healthScore: inspection.healthScore ?? 0,
    conditionGrade: inspection.conditionGrade ?? 'AVERAGE',
    generatedBy: actor.uid,
    generatedByName: actor.displayName,
    generatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function listReportHistory(inspectionId?: string): Promise<ReportRecord[]> {
  const db = requireDb();
  const q = inspectionId
    ? query(collection(db, 'reports'), where('inspectionId', '==', inspectionId))
    : query(collection(db, 'reports'), orderBy('generatedAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => normalizeDoc<ReportRecord>(d.id, d.data()))
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

/**
 * Deletes an inspection along with its checklist items, photo records, and report history.
 * Resets the linked vehicle's status to ACTIVE if it was IN_INSPECTION and no other active
 * inspections remain for that vehicle.
 */
export async function deleteInspection(
  inspection: Pick<Inspection, 'id' | 'reportNumber' | 'vehicleId' | 'vehicleLabel'>,
  actor: UserProfile,
  options: { skipVehicleStatusReset?: boolean; skipActivityLog?: boolean } = {}
): Promise<void> {
  const db = requireDb();

  const [itemsSnap, photosSnap, reportsSnap] = await Promise.all([
    getDocs(query(collection(db, 'inspectionItems'), where('inspectionId', '==', inspection.id))),
    getDocs(query(collection(db, 'inspectionPhotos'), where('inspectionId', '==', inspection.id))),
    getDocs(query(collection(db, 'reports'), where('inspectionId', '==', inspection.id))),
  ]);

  const relatedDocs = [...itemsSnap.docs, ...photosSnap.docs, ...reportsSnap.docs];
  for (let i = 0; i < relatedDocs.length; i += 400) {
    const chunk = relatedDocs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit().catch(() => undefined);
  }

  const inspRef = doc(db, 'inspections', inspection.id);
  try {
    await deleteDoc(inspRef);
  } catch {
    await updateDoc(inspRef, {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
  }

  if (!options.skipVehicleStatusReset && inspection.vehicleId) {
    const vehSnap = await getDoc(doc(db, 'vehicles', inspection.vehicleId)).catch(() => null);
    if (vehSnap?.exists() && vehSnap.data()?.status === 'IN_INSPECTION') {
      const remaining = await listInspections({ vehicleId: inspection.vehicleId }).catch(() => []);
      const hasOtherActive = remaining.some(
        (r) => r.id !== inspection.id && (r.status === 'SCHEDULED' || r.status === 'IN_PROGRESS')
      );
      if (!hasOtherActive) {
        await updateDoc(doc(db, 'vehicles', inspection.vehicleId), {
          status: 'ACTIVE',
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    }
  }

  if (!options.skipActivityLog) {
    await logActivity({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'INSPECTION_DELETED',
      entityType: 'INSPECTION',
      entityId: inspection.id,
      details: `Deleted inspection ${inspection.reportNumber} for ${inspection.vehicleLabel}`,
    });
  }
}

