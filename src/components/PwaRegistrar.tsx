'use client';

import { useEffect } from 'react';

declare global {
  interface Window {
    __bossDeferredPrompt?: Event | null;
  }
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__bossDeferredPrompt = e;
      window.dispatchEvent(new CustomEvent('boss:install-available', { detail: e }));
    };

    const onAppInstalled = () => {
      window.__bossDeferredPrompt = null;
      window.dispatchEvent(new CustomEvent('boss:app-installed'));
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Ignore service worker registration errors on unsupported environments
      });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  return null;
}
