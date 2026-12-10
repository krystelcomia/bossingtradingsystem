'use client';

import { useState, useEffect, useCallback } from 'react';
import { Download, X, Loader2, CheckCircle2, Smartphone, Monitor } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'boss_pwa_dismissed';

export function InstallAppPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installedToast, setInstalledToast] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const nav = window.navigator as Navigator & { standalone?: boolean };
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      nav.standalone === true ||
      document.referrer.startsWith('android-app://');

    if (standalone) {
      setIsStandalone(true);
      return;
    }

    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true);
      }
    } catch {
      // Ignore sessionStorage read errors
    }

    if (window.__bossDeferredPrompt) {
      setDeferredPrompt(
        window.__bossDeferredPrompt as BeforeInstallPromptEvent
      );
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onGlobalPrompt = (e: Event) => {
      const detail = (e as CustomEvent<BeforeInstallPromptEvent>).detail;
      if (detail) setDeferredPrompt(detail);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowGuideModal(false);
      setInstalledToast(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('boss:install-available', onGlobalPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('boss:app-installed', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('boss:install-available', onGlobalPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('boss:app-installed', onAppInstalled);
    };
  }, []);

  const handleDismiss = useCallback(() => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const handleTriggerInstall = useCallback(async () => {
    if (installing) return;

    const promptEvt =
      deferredPrompt ??
      (typeof window !== 'undefined'
        ? (window.__bossDeferredPrompt as BeforeInstallPromptEvent | null)
        : null);

    if (!promptEvt) {
      setShowGuideModal(true);
      return;
    }

    setInstalling(true);
    try {
      await promptEvt.prompt();
      const choice = await promptEvt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        if (typeof window !== 'undefined') {
          window.__bossDeferredPrompt = null;
        }
        setInstalledToast(true);
      }
    } catch {
      // Keep banner accessible if canceled or errored
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, installing]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenDialog = () => {
      void handleTriggerInstall();
    };
    window.addEventListener('open-pwa-install-dialog', onOpenDialog);
    return () =>
      window.removeEventListener('open-pwa-install-dialog', onOpenDialog);
  }, [handleTriggerInstall]);

  if (isStandalone) return null;

  return (
    <>
      {!dismissed && !installedToast && (
        <div className="fixed bottom-4 left-4 right-4 z-40 rounded-2xl border border-orange-400/35 bg-gradient-to-br from-[#171b26]/95 via-[#11151e]/95 to-[#0b0e14]/98 p-4 text-white shadow-[0_24px_60px_rgba(0,0,0,0.75),0_0_30px_rgba(249,115,22,0.16)] backdrop-blur-xl sm:bottom-6 sm:left-6 sm:right-auto sm:w-[390px]">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-orange-400/30 bg-black/45 p-1.5 shadow-inner">
              <img
                src="/images/boss-logo.png"
                alt="BOSS Trading App Icon"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <span className="inline-block rounded-md border border-orange-400/30 bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300">
                  App Available
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDismiss();
                  }}
                  aria-label="Dismiss install prompt"
                  className="relative z-10 rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <h2 className="mt-1.5 text-sm font-bold tracking-tight text-white sm:text-base">
                Install BOSS Trading App
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                Download to your home screen or desktop for fast, app-ready access anytime.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleTriggerInstall}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ff7a00] to-[#f25c05] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(249,115,22,0.35)] transition hover:from-[#ff8c1a] hover:to-[#ff6b14] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {installing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {installing ? 'Installing...' : 'Install App'}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDismiss();
                  }}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {installedToast && (
        <div className="fixed bottom-4 left-4 right-4 z-40 flex items-center justify-between gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-950/90 px-4 py-3 text-xs font-medium text-emerald-200 shadow-xl backdrop-blur-md sm:bottom-6 sm:left-6 sm:right-auto sm:max-w-[390px]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>BOSS Trading App installed!</span>
          </div>
          <button
            type="button"
            onClick={() => setInstalledToast(false)}
            aria-label="Close installed notice"
            className="rounded p-0.5 text-emerald-300 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Fallback Manual Install Guide Modal (only shown when native prompt is unavailable) */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-orange-400/35 bg-gradient-to-b from-[#1a1f2b] to-[#0f131b] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
                  <Download className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Install BOSS Trading App
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Manual browser installation steps
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs leading-relaxed text-slate-300">
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-orange-300">
                  <Monitor className="h-3.5 w-3.5" /> Desktop (Chrome / Edge)
                </div>
                <p>
                  Click the <strong>Install</strong> icon in the right side of the address bar, or open <strong>Menu (&vellip;) &rarr; Cast, save, and share &rarr; Install BOSS TRADING</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-orange-300">
                  <Smartphone className="h-3.5 w-3.5" /> Mobile (iOS Safari / Android)
                </div>
                <p>
                  On <strong>iPhone/iPad Safari</strong>, tap <strong>Share</strong> and choose <strong>Add to Home Screen</strong>. On <strong>Android Chrome</strong>, tap <strong>Menu (&vellip;) &rarr; Install app</strong>.
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-white/10 bg-black/20 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-gradient-to-r from-[#ff7a00] to-[#f25c05] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
