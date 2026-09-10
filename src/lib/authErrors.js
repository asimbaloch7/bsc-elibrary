export function friendlyAuthError(error) {
  const code = error?.code || '';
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
