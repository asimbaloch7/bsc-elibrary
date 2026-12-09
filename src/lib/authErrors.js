export function friendlyAuthError(error) {
  const code = error?.code || '';
  if(code==='auth/popup-blocked')return 'Allow popups for this site and try Google sign-in again.';
  if(code==='auth/unauthorized-domain')return 'Authorize this domain in Firebase Authentication.';
  if(code==='auth/operation-not-allowed')return 'Enable this provider in Firebase Authentication.';
  if(code==='auth/popup-closed-by-user')return 'Google sign-in cancelled.';
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return 'Email or password is incorrect.';
  }
  if (code.includes('email-already-in-use')) {
    return 'That email already has an account. Sign in instead.';
  }
  if (code.includes('weak-password')) {
    return 'Use a password with at least 6 characters.';
  }
  if (code.includes('invalid-email')) {
    return 'Enter a valid email address.';
  }
  return error.message || 'Something went wrong. Please try again.';
}
