import React, { useState } from 'react';
import { Camera, Trash2, Upload } from 'lucide-react';
import { INSPECTION_CATEGORY_LABELS, INSPECTION_CATEGORY_ORDER } from '../../constants/inspectionTemplate';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { deleteInspectionPhoto, uploadInspectionPhoto } from '../../services/photoService';
import type { InspectionCategory, InspectionPhoto } from '../../types/models';
import { getFriendlyErrorMessage } from '../../utils/errorHandling';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';

interface PhotoUploaderProps {
  inspectionId: string;
  vehicleId: string;
  photos: InspectionPhoto[];
  readOnly: boolean;
  onPhotosChanged: () => void;
}

export const PhotoUploader: React.FC<PhotoUploaderProps> = ({
  inspectionId,
  vehicleId,
  photos,
  readOnly,
  onPhotosChanged,
}) => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [category, setCategory] = useState<InspectionCategory | 'GENERAL' | 'DAMAGE'>('EXTERIOR');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InspectionPhoto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !profile) return;

    setUploading(true);
    setUploadError(null);
    let successCount = 0;

    try {
      for (const file of Array.from(files)) {
        await uploadInspectionPhoto({
          file,
          inspectionId,
          vehicleId,
          category,
          caption: caption || file.name,
          actor: profile,
          onProgress: setProgress,
        });
        successCount += 1;
      }
      showToast('success', 'Photos uploaded', `${successCount} compressed photo(s) uploaded to Firebase Storage.`);
      setCaption('');
      onPhotosChanged();
    } catch (err) {
      const msg = getFriendlyErrorMessage(err, 'Failed to upload one or more photos.');
      setUploadError(msg);
      showToast('error', 'Upload failed', msg);
    } finally {
      setUploading(false);
      setProgress(0);
      e.target.value = '';
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteInspectionPhoto(deleteTarget);
      showToast('success', 'Photo deleted', 'Photograph removed from Cloud Storage.');
      setDeleteTarget(null);
      onPhotosChanged();
    } catch (err) {
      showToast('error', 'Delete failed', getFriendlyErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Inspection Photographs ({photos.length})</h2>
          <p className="card-subtitle">Compressed JPEG/PNG/WebP evidence stored in Firebase Cloud Storage</p>
        </div>
      </div>

      {!readOnly && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-color)',
            marginBottom: 18,
          }}
        >
          {uploadError && (
            <div className="alert alert-danger" style={{ marginBottom: 12 }}>
              <span>{uploadError}</span>
            </div>
          )}
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Photo Category</label>
              <select
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as InspectionCategory | 'GENERAL' | 'DAMAGE')}
              >
                <option value="GENERAL">General Overview</option>
                <option value="DAMAGE">Damage Documentation</option>
                {INSPECTION_CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {INSPECTION_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Caption / Defect Reference</label>
              <input
                className="form-input"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="e.g., Front left tyre tread wear"
              />
            </div>
            <div className="form-field full" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <label className="btn btn-primary" style={{ cursor: uploading ? 'not-allowed' : 'pointer' }}>
                <Upload size={16} />
                {uploading ? `Uploading (${progress}%)...` : 'Select & Upload Photos'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={uploading}
                  hidden
                  onChange={handleUploadFiles}
                />
              </label>
              {uploading && (
                <div style={{ flex: 1, maxWidth: 240 }}>
                  <div style={{ height: 8, borderRadius: 9999, background: 'var(--border-color)', overflow: 'hidden' }}>
                    <div style={{ width: `${progress}%`, height: '100%', background: 'var(--blue-600)' }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {photos.length === 0 ? (
        <EmptyState
          icon={<Camera size={24} />}
          title="No inspection photos uploaded"
          description="Upload category-specific or damage photographs to attach visual evidence to this report."
        />
      ) : (
        <div className="photo-grid">
          {photos.map((photo) => (
            <div key={photo.id} className="photo-card">
              <img
                src={photo.downloadUrl}
                alt={photo.caption}
                style={{ cursor: 'pointer' }}
                onClick={() => setPreviewUrl(photo.downloadUrl)}
              />
              <div className="photo-card-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>
                    {photo.category}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 3, color: 'var(--danger-text)' }}
                      onClick={() => setDeleteTarget(photo)}
                      title="Delete photo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <div style={{ marginTop: 6, fontWeight: 500 }}>{photo.caption}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  By {photo.uploadedByName} · {(photo.fileSizeBytes / 1024).toFixed(0)} KB
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewUrl && (
        <div className="modal-backdrop" onClick={() => setPreviewUrl(null)}>
          <div style={{ maxWidth: '90vw', maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
            <img
              src={previewUrl}
              alt="Inspection full preview"
              style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: 10, boxShadow: 'var(--shadow-lg)' }}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Inspection Photograph"
        message="This will permanently delete the image from Firebase Cloud Storage and remove it from this inspection."
        confirmLabel="Delete Photo"
        danger
        loading={deleting}
      />
    </div>
  );
};

