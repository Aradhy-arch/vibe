import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { VibeLogo } from './VibeLogo';

const INSTALL_DISMISSED_KEY = 'vibe_web_install_prompt_dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports MacIntel with multi-touch points
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export const InstallPromptBanner: React.FC = () => {
  const { christmasTheme } = usePlayer();
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => wasDismissed());

  useEffect(() => {
    if (dismissed || isStandaloneMode()) return;

    if (isIosDevice()) {
      setShowIosBanner(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosBanner(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [dismissed]);

  const handleDismiss = () => {
    setDismissed(true);
    setShowIosBanner(false);
    setDeferredPrompt(null);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, 'true');
    } catch {}
  };

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
    } else {
      handleDismiss();
    }
  };

  if (dismissed || isStandaloneMode() || (!showIosBanner && !deferredPrompt)) {
    return null;
  }

  return (
    <div className="install-banner" role="region" aria-label="Install Vibe App">
      <div className="install-banner-top">
        <div className="install-banner-brand">
          <VibeLogo size={26} santaHat={christmasTheme} />
          <div className="install-banner-text">
            {showIosBanner ? (
              <>
                <div className="install-banner-title">
                  Looks like you're on iOS — install Vibe to your Home Screen for the full app experience.
                </div>
                <div className="install-ios-steps">
                  <span className="install-step">
                    1. Tap <Share size={14} className="accent-icon" /> <strong>Share</strong> (⍐)
                  </span>
                  <span className="install-step-sep">→</span>
                  <span className="install-step">
                    2. <PlusSquare size={14} className="accent-icon" /> <strong>Add to Home Screen</strong>
                  </span>
                </div>
              </>
            ) : (
              <div className="install-banner-title">
                Install Vibe on your device for instant offline-ready launch and lock-screen controls.
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
        >
          <X size={16} />
        </button>
      </div>

      <div className="install-banner-actions">
        {!showIosBanner && deferredPrompt && (
          <button type="button" className="btn-primary btn-sm" onClick={() => void handleNativeInstall()}>
            <Download size={14} />
            <span>Install App</span>
          </button>
        )}
        <button type="button" className="btn-secondary btn-sm" onClick={handleDismiss}>
          Maybe Later
        </button>
      </div>
    </div>
  );
};
