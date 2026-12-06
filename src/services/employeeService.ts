import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut, updateProfile } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type UpdateData,
  type DocumentData,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebaseConfig, requireAuth, requireDb, requireFunctions, useCloudFunctions } from '../config/firebase';
import { DEFAULT_ROLE_PERMISSIONS } from '../constants/roles';
import type { EmployeeRecord, PermissionMap, UserProfile, UserRole } from '../types/models';
import { logActivity, normalizeDoc } from './firestoreHelpers';

export async function listEmployees(): Promise<EmployeeRecord[]> {
  const db = requireDb();
  const snap = await getDocs(query(collection(db, 'employees'), orderBy('createdAt', 'desc')));
  return snap.docs.map((d) => normalizeDoc<EmployeeRecord>(d.id, d.data()));
}

export async function createEmployeeAccount(payload: {
  email: string;
  password: string;
  displayName: string;
  phone: string;
  role: UserRole;
  department: string;
  designation: string;
  permissions?: Partial<PermissionMap>;
}): Promise<string> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable<typeof payload, { uid: string }>(functions, 'createEmployeeAccount');
    const res = await fn(payload);
    return res.data.uid;
  }

  // Spark-plan provisioning: use a secondary FirebaseApp so the Admin/Owner stays logged in
  if (payload.role === 'OWNER') {
    throw new Error('Cannot create additional OWNER accounts through employee provisioning.');
  }

  const primaryAuth = requireAuth();
  const db = requireDb();
  const currentUid = primaryAuth.currentUser?.uid;
  if (!currentUid) {
    throw new Error('You must be signed in as an Owner or Administrator.');
  }

  const secondaryName = `provision_${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const normalizedEmail = payload.email.trim().toLowerCase();
    const trimmedName = payload.displayName.trim();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, payload.password);
    await updateProfile(cred.user, { displayName: trimmedName });
    const newUid = cred.user.uid;
    await signOut(secondaryAuth);

    const effectivePermissions: PermissionMap = {
      ...DEFAULT_ROLE_PERMISSIONS[payload.role],
      ...(payload.permissions || {}),
      manageAdmins: false,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', newUid), {
      uid: newUid,
      email: normalizedEmail,
      displayName: trimmedName,
      phone: payload.phone.trim(),
      role: payload.role,
      active: true,
      permissions: effectivePermissions,
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'employees', newUid), {
      uid: newUid,
      email: normalizedEmail,
      displayName: trimmedName,
      phone: payload.phone.trim(),
      role: payload.role,
      department: payload.department.trim() || 'Operations',
      designation: payload.designation.trim() || payload.role.replace(/_/g, ' '),
      active: true,
      permissions: effectivePermissions,
      completedInspectionsCount: 0,
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(collection(db, 'activityLogs')), {
      actorId: currentUid,
      actorName: primaryAuth.currentUser?.displayName || 'Administrator',
      actorRole: 'ADMINISTRATOR',
      action: 'EMPLOYEE_CREATED',
      entityType: 'EMPLOYEE',
      entityId: newUid,
      details: `Provisioned ${payload.role} account for ${trimmedName} (${normalizedEmail})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return newUid;
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}

export async function updateEmployeeMetadata(
  employeeId: string,
  updates: Partial<Pick<EmployeeRecord, 'displayName' | 'phone' | 'department' | 'designation'>>,
  actor: UserProfile
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, 'employees', employeeId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'users', employeeId), {
    ...(updates.displayName ? { displayName: updates.displayName } : {}),
    ...(updates.phone !== undefined ? { phone: updates.phone } : {}),
    updatedAt: serverTimestamp(),
  });

  await logActivity({
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    action: 'EMPLOYEE_UPDATED',
    entityType: 'EMPLOYEE',
    entityId: employeeId,
    details: `Updated employee details for ${updates.displayName || employeeId}`,
  });
}

export async function updateEmployeeAccess(payload: {
  targetUid: string;
  role?: UserRole;
  active?: boolean;
  permissions?: PermissionMap;
}): Promise<void> {
  if (useCloudFunctions) {
    const functions = requireFunctions();
    const fn = httpsCallable<typeof payload, { success: boolean }>(functions, 'updateEmployeeRoleAndStatus');
    await fn(payload);
    return;
  }

  // Spark-plan access update: Firestore rules enforce OWNER/ADMINISTRATOR authority
  // and immediately block deactivated users (active == false) across all collections.
  const primaryAuth = requireAuth();
  const db = requireDb();
  const actorUid = primaryAuth.currentUser?.uid;
  if (!actorUid) throw new Error('Authentication required.');
  if (payload.targetUid === actorUid && payload.active === false) {
    throw new Error('You cannot deactivate your own account.');
  }

  const updates: UpdateData<DocumentData> = {
    updatedAt: serverTimestamp(),
  };
  if (payload.role !== undefined) updates.role = payload.role;
  if (payload.active !== undefined) updates.active = payload.active;
  if (payload.permissions !== undefined) {
    updates.permissions = { ...payload.permissions, manageAdmins: false };
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', payload.targetUid), updates);
  batch.update(doc(db, 'employees', payload.targetUid), updates);
  batch.set(doc(collection(db, 'activityLogs')), {
    actorId: actorUid,
    actorName: primaryAuth.currentUser?.displayName || 'Administrator',
    actorRole: 'ADMINISTRATOR',
    action: 'EMPLOYEE_ACCESS_UPDATED',
    entityType: 'EMPLOYEE',
    entityId: payload.targetUid,
    details: `Updated access: role=${payload.role ?? 'unchanged'}, active=${payload.active ?? 'unchanged'}`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}
