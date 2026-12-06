import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { requireDb, requireStorage } from '../config/firebase';
import type { InspectionCategory, InspectionPhoto, UserProfile } from '../types/models';
import { compressImageFile } from '../utils/imageCompression';
import { normalizeDoc } from './firestoreHelpers';

const CLOUDINARY_CLOUD_NAME = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined)?.trim();
const CLOUDINARY_UPLOAD_PRESET = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined)?.trim();
const STORAGE_PROVIDER =
  (import.meta.env.VITE_STORAGE_PROVIDER as string | undefined)?.trim().toLowerCase() ||
  (CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET ? 'cloudinary' : 'firebase');

export const isCloudinaryConfigured = Boolean(CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET);

function uploadToCloudinaryWithProgress(
  folder: string,
  blob: Blob,
  fileName: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
    throw new Error(
      'Cloudinary is not configured. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in .env for free image storage.'
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;
  const formData = new FormData();
  formData.append('file', blob, fileName);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('folder', `autoinspect/${folder}`);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
          resolve(parsed.secure_url);
        } else {
          reject(new Error(parsed.error?.message || `Image upload failed (HTTP ${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Image upload failed with unexpected response (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading image to Cloudinary.'));
    xhr.send(formData);
  });
}

function uploadToFirebaseStorageWithProgress(
  storagePath: string,
  blob: Blob,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  const storage = requireStorage();
  const storageRef = ref(storage, storagePath);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, { contentType });
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => reject(error),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

async function uploadImageAsset(
  folder: string,
  fileName: string,
  blob: Blob,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<{ downloadUrl: string; storagePath: string }> {
  if (STORAGE_PROVIDER === 'cloudinary' || isCloudinaryConfigured) {
    const downloadUrl = await uploadToCloudinaryWithProgress(folder, blob, fileName, onProgress);
    return { downloadUrl, storagePath: '' };
  }

  const storagePath = `${folder}/${fileName}`;
  const downloadUrl = await uploadToFirebaseStorageWithProgress(storagePath, blob, contentType, onProgress);
  return { downloadUrl, storagePath };
}

export async function uploadInspectionPhoto(params: {
  file: File;
  inspectionId: string;
  vehicleId: string;
  category: InspectionCategory | 'GENERAL' | 'DAMAGE';
  itemKey?: string;
  caption: string;
  actor: UserProfile;
  onProgress?: (percent: number) => void;
}): Promise<InspectionPhoto> {
  const db = requireDb();
  const compressed = await compressImageFile(params.file);
  const safeName = `${Date.now()}_${compressed.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

  const { downloadUrl, storagePath } = await uploadImageAsset(
    `inspections/${params.inspectionId}`,
    safeName,
    compressed.blob,
    compressed.contentType,
    params.onProgress
  );

  const docRef = await addDoc(collection(db, 'inspectionPhotos'), {
    inspectionId: params.inspectionId,
    vehicleId: params.vehicleId,
    category: params.category,
    itemKey: params.itemKey || '',
    caption: params.caption.trim() || compressed.fileName,
    storagePath,
    downloadUrl,
    fileName: compressed.fileName,
    fileSizeBytes: compressed.sizeBytes,
    uploadedBy: params.actor.uid,
    uploadedByName: params.actor.displayName,
    createdAt: serverTimestamp(),
  });

  return {
    id: docRef.id,
    inspectionId: params.inspectionId,
    vehicleId: params.vehicleId,
    category: params.category,
    itemKey: params.itemKey,
    caption: params.caption.trim() || compressed.fileName,
    storagePath,
    downloadUrl,
    fileName: compressed.fileName,
    fileSizeBytes: compressed.sizeBytes,
    uploadedBy: params.actor.uid,
    uploadedByName: params.actor.displayName,
    createdAt: new Date().toISOString(),
  };
}

export async function listInspectionPhotos(inspectionId: string): Promise<InspectionPhoto[]> {
  const db = requireDb();
  const snap = await getDocs(
    query(collection(db, 'inspectionPhotos'), where('inspectionId', '==', inspectionId))
  );
  return snap.docs
    .map((d) => normalizeDoc<InspectionPhoto>(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listVehicleInspectionPhotos(vehicleId: string): Promise<InspectionPhoto[]> {
  const db = requireDb();
  const snap = await getDocs(
    query(collection(db, 'inspectionPhotos'), where('vehicleId', '==', vehicleId))
  );
  return snap.docs
    .map((d) => normalizeDoc<InspectionPhoto>(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteInspectionPhoto(photo: InspectionPhoto): Promise<void> {
  const db = requireDb();
  if (photo.storagePath) {
    const storage = requireStorage();
    await deleteObject(ref(storage, photo.storagePath)).catch(() => undefined);
  }
  await deleteDoc(doc(db, 'inspectionPhotos', photo.id));
}

export async function uploadVehiclePhoto(
  vehicleId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  const compressed = await compressImageFile(file);
  const safeName = `${Date.now()}_${compressed.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { downloadUrl } = await uploadImageAsset(
    `vehicles/${vehicleId}`,
    safeName,
    compressed.blob,
    compressed.contentType,
    onProgress
  );
  return downloadUrl;
}

export async function uploadDefectPhoto(
  defectId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  const compressed = await compressImageFile(file);
  const safeName = `${Date.now()}_${compressed.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { downloadUrl } = await uploadImageAsset(
    `defects/${defectId}`,
    safeName,
    compressed.blob,
    compressed.contentType,
    onProgress
  );
  return downloadUrl;
}

export async function uploadCompanyLogo(file: File, onProgress?: (percent: number) => void): Promise<string> {
  const compressed = await compressImageFile(file, { maxDimension: 800, quality: 0.9 });
  const safeName = `logo_${Date.now()}_${compressed.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { downloadUrl } = await uploadImageAsset(
    'company',
    safeName,
    compressed.blob,
    compressed.contentType,
    onProgress
  );
  return downloadUrl;
}

export async function uploadUserAvatar(uid: string, file: File): Promise<string> {
  const compressed = await compressImageFile(file, { maxDimension: 512, quality: 0.85 });
  const { downloadUrl } = await uploadImageAsset(
    `avatars/${uid}`,
    `avatar_${Date.now()}.jpg`,
    compressed.blob,
    compressed.contentType
  );
  return downloadUrl;
}
