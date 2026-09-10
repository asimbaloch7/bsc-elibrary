import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, isCloudinaryConfigured } from './config';

export function validateImageFile(file) {
  if (!file) return 'Please choose a cover image.';
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Cover image must be a JPG, PNG, or WEBP file.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Cover image must be 2MB or smaller.';
  }
  return null;
}

export function uploadImageToCloudinary(file, onProgress) {
  if (!isCloudinaryConfigured()) {
    return Promise.reject(
      new Error('Cloudinary is not configured. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET.'),
    );
  }

  const typeError = validateImageFile(file);
  if (typeError) return Promise.reject(new Error(typeError));

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const preset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', preset);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            url: data.secure_url,
            publicId: data.public_id,
          });
          return;
        }
        reject(new Error(data.error?.message || 'Image upload failed.'));
      } catch {
        reject(new Error('Image upload failed.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading the cover image.'));
    xhr.send(formData);
  });
}
