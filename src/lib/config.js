export const LOAN_PERIOD_DAYS = 14;

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const CATEGORIES = [
  'Computer Science',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Engineering',
  'Literature',
  'History',
  'Novels & Fiction',
  'Baloch History & Culture',
  'Poetry',
  'Philosophy',
  'Politics',
  'Biographies',
  'Sociology',
  'Psychology',
  'Economics',
  'Islamic Studies',
  'General Knowledge',
  'Other',
];

export function isFirebaseConfigured() {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY &&
      import.meta.env.VITE_FIREBASE_PROJECT_ID &&
      import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  );
}

export function isCloudinaryConfigured() {
  return Boolean(
    import.meta.env.VITE_CLOUDINARY_CLOUD_NAME &&
      import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET,
  );
}
