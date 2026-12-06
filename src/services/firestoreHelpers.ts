import {
  addDoc,
  collection,
  serverTimestamp,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { UserRole } from '../types/models';

export function toIsoString(val: unknown): string {
  if (!val) return '';
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return '';
}

export function normalizeDoc<T>(id: string, data: DocumentData): T {
  const converted: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(data)) {
    if (v instanceof Timestamp || (typeof v === 'object' && v !== null && 'toDate' in v)) {
      converted[k] = toIsoString(v);
    } else {
      converted[k] = v;
    }
  }
  return converted as T;
}

export async function logActivity(params: {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): Promise<void> {
  const db = requireDb();
  await addDoc(collection(db, 'activityLogs'), {
    ...params,
    createdAt: serverTimestamp(),
  });
}

