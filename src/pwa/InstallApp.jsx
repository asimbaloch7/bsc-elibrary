import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import logo from '../assets/logo-256.webp';
import { takeInstallPrompt } from './client.js';
import { useOnline } from './connection.js';
import './pwa.css';

const InstallContext = createContext(null);

function InstallSteps() {
  const { userAgent, maxTouchPoints } = navigator;
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (ios) return <ol>
    <li>Open this page in <strong>Safari</strong> and tap <strong>Share</strong>.</li>
    <li>Choose <strong>Add to Home Screen</strong>.</li>
    <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
  </ol>;
  if (/Android/i.test(userAgent)) return <ol>
    <li>Open this page in <strong>Chrome</strong> and tap the <strong>⋮</strong> menu.</li>
    <li>Choose <strong>Install and create shortcut</strong> or <strong>Add to Home screen</strong>.</li>
    <li>Tap <strong>Install</strong> or <strong>Add</strong> to confirm.</li>
  </ol>;
  return <ol>
    <li>Open this page in <strong>Chrome</strong> or <strong>Edge</strong>.</li>
    <li>Choose the install icon in the address bar or find <strong>Install</strong> in the browser menu.</li>
    <li>On a Mac with Safari, choose <strong>File → Add to Dock</strong> instead.</li>
  </ol>;
}

export function InstallApp({ className = 'btn btn-ghost' }) {
  const install = useContext(InstallContext);
  if (!install) return null;
  return (
    <button type="button" className={className + ' install-app'} onClick={install}>
      <Download size={17} aria-hidden="true" /> Install app
    </button>
  );
}

export function PwaProvider({ children }) {
  const online = useOnline();
  const dialog = useRef(null);
  const [installed, setInstalled] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const prompting = useRef(false);

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
    const sync = () => setStandalone(mode.matches || navigator.standalone === true);
    const done = () => setInstalled(true);
    sync();
    mode.addEventListener('change', sync);
    window.addEventListener('appinstalled', done);
    return () => {
      mode.removeEventListener('change', sync);
      window.removeEventListener('appinstalled', done);
    };
  }, []);

  async function install() {
    if (prompting.current) return;
    const event = takeInstallPrompt();
    if (!event) return dialog.current.showModal();
    prompting.current = true;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
    } catch {
      dialog.current?.showModal();
    } finally {
      prompting.current = false;
    }
  }

  const offer = import.meta.env.PROD && globalThis.isSecureContext && !installed && !standalone;
  return (
    <InstallContext.Provider value={offer ? install : null}>
      {children}
      {!online && <div className="offline-notice" role="status">
        <WifiOff size={18} aria-hidden="true" />
        You’re offline. Reconnect to check availability or send requests.
      </div>}
      {offer && <dialog className="install-guide" ref={dialog} aria-labelledby="install-title">
        <button type="button" className="install-close" aria-label="Close install guide"
          onClick={() => dialog.current.close()}><X size={21} aria-hidden="true" /></button>
        <img src={logo} alt="" width="58" height="58" />
        <h2 id="install-title">Install BSC Library</h2>
        <p>Open the library from your device without typing the address.</p>
        <InstallSteps />
        <p className="install-note">Already installed? Look for BSC Library on your device.</p>
      </dialog>}
    </InstallContext.Provider>
  );
}
