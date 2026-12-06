import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { ActivityLog } from '../types/models';
import { normalizeDoc } from './firestoreHelpers';

export async function listActivityLogs(maxCount = 50): Promise<ActivityLog[]> {
  const db = requireDb();
  const snap = await getDocs(
    query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(maxCount))
  );
  return snap.docs.map((d) => normalizeDoc<ActivityLog>(d.id, d.data()));
}

