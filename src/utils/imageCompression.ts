const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024; // 20 MB pre-compression limit
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB post-compression limit (matches Storage rules)

export interface CompressedImageResult {
  blob: Blob;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export function validateImageFile(file: File): void {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error(`Unsupported file type "${file.type || 'unknown'}". Allowed formats: JPEG, PNG, WebP.`);
  }
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 20 MB maximum selection limit.`);
  }
}

export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  validateImageFile(file);

  const maxDimension = options.maxDimension ?? 1600;
  const quality = options.quality ?? 0.82;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read image "${file.name}".`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Invalid or corrupted image file "${file.name}".`));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context is unavailable for image compression.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error(`Failed to compress "${file.name}".`));
              return;
            }
            if (blob.size > MAX_UPLOAD_BYTES) {
              reject(new Error(`Compressed image "${file.name}" still exceeds 10 MB storage limit.`));
              return;
            }
            const cleanName = file.name.replace(/\.[^/.]+$/, '') + (outputMime === 'image/png' ? '.png' : '.jpg');
            resolve({
              blob,
              fileName: cleanName,
              contentType: outputMime,
              sizeBytes: blob.size,
            });
          },
          outputMime,
          quality
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

