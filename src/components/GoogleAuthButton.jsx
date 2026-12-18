// Google Identity's multicolor G, kept inline so it requires no external request.
// https://developers.google.com/identity/branding-guidelines
export function GoogleAuthButton({ children, disabled, onClick }) {
  return (
    <button type="button" className="btn btn-ghost google-auth" disabled={disabled} onClick={onClick}>
      <svg className="google-auth-icon" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.24 5.48-4.75 7.18l7.79 6.04C44.52 38.06 46.98 31.91 46.98 24.55z" />
        <path fill="#FBBC05" d="M10.53 28.59C10.05 27.14 9.78 25.6 9.78 24s.27-3.14.76-4.59l-7.98-6.19C.93 16.46 0 20.12 0 24s.93 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.79l-7.72-6.01c-2.16 1.45-4.94 2.3-8.19 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>{children}</span>
    </button>
  );
}
