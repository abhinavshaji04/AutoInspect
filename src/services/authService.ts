import { FirebaseError } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type UserCredential,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { requireAuth, requireDb, requireFunctions, useCloudFunctions } from '../config/firebase';
import { DEFAULT_ROLE_PERMISSIONS } from '../constants/roles';
import type { UserProfile } from '../types/models';
import { normalizeDoc } from './firestoreHelpers';

export async function loginWithEmail(email: string, password: string): Promise<void> {
  const auth = requireAuth();
  await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function logoutUser(): Promise<void> {
  const auth = requireAuth();
  await signOut(auth);
}

export async function sendResetPassword(email: string): Promise<void> {
  const auth = requireAuth();
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const profile = normalizeDoc<UserProfile>(snap.id, snap.data());
  return { ...profile, uid: snap.id };
}

export async function updateOwnProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'phone' | 'avatarUrl' | 'preferredTheme' | 'notificationPreferences'>>
): Promise<void> {
  const auth = requireAuth();
  const db = requireDb();
  if (auth.currentUser && updates.displayName) {
    await updateProfile(auth.currentUser, { displayName: updates.displayName });
  }
  await updateDoc(doc(db, 'users', uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
  const auth = requireAuth();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated user session found.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function checkOwnerBootstrapFromFirestore(): Promise<boolean> {
  const db = requireDb();
  const snap = await getDoc(doc(db, 'settings', 'systemBootstrap'));
  return snap.exists() && snap.data()?.ownerInitialized === true;
}

export async function checkOwnerBootstrapStatus(): Promise<boolean> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable<undefined, { ownerInitialized: boolean }>(functions, 'checkBootstrapStatus');
    const res = await fn();
    return res.data.ownerInitialized;
  }
  return checkOwnerBootstrapFromFirestore();
}

export async function bootstrapInitialOwner(payload: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  setupToken?: string;
}): Promise<{ uid: string; email: string }> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable<typeof payload, { uid: string; email: string }>(functions, 'bootstrapOwner');
    const res = await fn(payload);
    return res.data;
  }

  // Spark-plan path: enforced atomically by Firestore Security Rules (getAfter on settings/systemBootstrap)
  const auth = requireAuth();
  const db = requireDb();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const trimmedName = payload.displayName.trim();

  const alreadyInitialized = await checkOwnerBootstrapFromFirestore();
  if (alreadyInitialized) {
    throw new Error('An Owner account is already initialized. Self-registration as Owner is forbidden.');
  }

  let cred: UserCredential;
  let createdNewAuthUser = false;
  try {
    cred = await createUserWithEmailAndPassword(auth, normalizedEmail, payload.password);
    createdNewAuthUser = true;
  } catch (err) {
    if (err instanceof FirebaseError && err.code === 'auth/email-already-in-use') {
      cred = await signInWithEmailAndPassword(auth, normalizedEmail, payload.password);
    } else {
      throw err;
    }
  }

  const uid = cred.user.uid;
  if (!cred.user.displayName) {
    await updateProfile(cred.user, { displayName: trimmedName });
  }

  try {
    const batch = writeBatch(db);
    const permissions = DEFAULT_ROLE_PERMISSIONS.OWNER;

    batch.set(doc(db, 'settings', 'systemBootstrap'), {
      ownerInitialized: true,
      ownerUid: uid,
      ownerInitializedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', uid), {
      uid,
      email: normalizedEmail,
      displayName: trimmedName,
      phone: payload.phone?.trim() || '',
      role: 'OWNER',
      active: true,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'employees', uid), {
      uid,
      email: normalizedEmail,
      displayName: trimmedName,
      phone: payload.phone?.trim() || '',
      role: 'OWNER',
      department: 'Executive Management',
      designation: 'Platform Owner',
      active: true,
      permissions,
      completedInspectionsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(collection(db, 'activityLogs')), {
      actorId: uid,
      actorName: trimmedName,
      actorRole: 'OWNER',
      action: 'OWNER_BOOTSTRAP',
      entityType: 'USER',
      entityId: uid,
      details: 'Initial platform Owner account initialized',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { uid, email: normalizedEmail };
  } catch (err) {
    if (createdNewAuthUser) {
      await cred.user.delete().catch(() => undefined);
    }
    throw err;
  }
}
