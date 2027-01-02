let installPrompt;

export function startPwa() {
  if (!import.meta.env.PROD || !window.isSecureContext) return;

  // Capture the event even while React is starting or the user is signing in.
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => { installPrompt = null; });

  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .catch(() => console.warn('Offline library page unavailable. You can still use the site online.'));
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

// The browser grants one use per event, including when the person cancels.
export function takeInstallPrompt() {
  const event = installPrompt;
  installPrompt = null;
  return event;
}
