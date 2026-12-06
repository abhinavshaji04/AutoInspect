import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

const REQUIRED_KEYS: Array<keyof typeof firebaseConfig> = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'appId',
];

export const missingFirebaseEnvVars = REQUIRED_KEYS.filter((k) => !firebaseConfig[k]?.trim());
export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;
export const useCloudFunctions = import.meta.env.VITE_USE_CLOUD_FUNCTIONS === 'true';

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let functionsInstance: Functions | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(app);

  try {
    dbInstance = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    dbInstance = getFirestore(app);
  }

  storageInstance = getStorage(app);
  const region = (import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION as string | undefined) || 'us-central1';
  functionsInstance = getFunctions(app, region);

  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    connectAuthEmulator(authInstance, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(dbInstance, '127.0.0.1', 8080);
    connectStorageEmulator(storageInstance, '127.0.0.1', 9199);
    connectFunctionsEmulator(functionsInstance, '127.0.0.1', 5001);
  }
}

export function requireAuth(): Auth {
  if (!authInstance) {
    throw new Error('Firebase Authentication is not configured. Check your .env settings.');
  }
  return authInstance;
}

export function requireDb(): Firestore {
  if (!dbInstance) {
    throw new Error('Cloud Firestore is not configured. Check your .env settings.');
  }
  return dbInstance;
}

export function requireStorage(): FirebaseStorage {
  if (!storageInstance) {
    throw new Error('Firebase Cloud Storage is not configured. Check your .env settings.');
  }
  return storageInstance;
}

export function requireFunctions(): Functions {
  if (!functionsInstance) {
    throw new Error('Firebase Cloud Functions is not configured. Check your .env settings.');
  }
  return functionsInstance;
}

export { app, authInstance as auth, dbInstance as db, storageInstance as storage, functionsInstance as functions };
