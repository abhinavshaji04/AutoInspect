import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { requireDb } from '../config/firebase';
import type { AppNotification, NotificationType } from '../types/models';
import { normalizeDoc } from './firestoreHelpers';

export async function dispatchNotification(payload: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  entityId?: string;
}): Promise<void> {
  const db = requireDb();
  await addDoc(collection(db, 'notifications'), {
    ...payload,
    read: false,
    createdAt: serverTimestamp(),
  });
}

export async function dispatchNotificationToManagers(payload: {
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  entityId?: string;
}): Promise<void> {
  const db = requireDb();
  const snap = await getDocs(
    query(
      collection(db, 'employees'),
      where('role', 'in', ['OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER'])
    )
  );
  if (snap.empty) return;
  const batch = writeBatch(db);
  for (const d of snap.docs) {
    if (d.data().active !== true) continue;
    const uid = (d.data().uid as string) || d.id;
    const ref = doc(collection(db, 'notifications'));
    batch.set(ref, {
      ...payload,
      userId: uid,
      read: false,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export function subscribeToNotifications(
  userId: string,
  onData: (items: AppNotification[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const db = requireDb();
  const q = query(collection(db, 'notifications'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => normalizeDoc<AppNotification>(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100);
      onData(items);
    },
    (error) => {
      onError(error);
    }
  );
}

export async function markNotificationRead(notificationId: string, read = true): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'notifications', notificationId), { read });
}

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const db = requireDb();
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'notifications', n.id), { read: true });
  }
  await batch.commit();
}

export async function deleteNotification(notificationId: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, 'notifications', notificationId));
}
