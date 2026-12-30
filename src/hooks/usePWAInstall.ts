import { useState, useEffect, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    const checkStandalone = () => {
      try {
        const displayStandalone = window.matchMedia('(display-mode: standalone)').matches;
        const iosStandalone = Boolean((navigator as { standalone?: boolean }).standalone);
        return displayStandalone || iosStandalone;
      } catch {
        return false;
      }
    };

    setIsInstalled(checkStandalone());

    try {
      const ua = navigator.userAgent || '';
      const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
      const isAppleMobile = (/iphone|ipad|ipod/i.test(ua) || isTouchMac) && !('MSStream' in window);
      setIsIOS(isAppleMobile);
    } catch {
      setIsIOS(false);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowIOSModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    let mediaQuery: MediaQueryList | null = null;
    const handleDisplayChange = () => setIsInstalled(checkStandalone());
    try {
      mediaQuery = window.matchMedia('(display-mode: standalone)');
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleDisplayChange);
      }
    } catch {
      mediaQuery = null;
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayChange);
      }
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredPrompt(null);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        return 'unavailable';
      }
    }
    if (isIOS && !isInstalled) {
      setShowIOSModal(true);
      return 'ios';
    }
    return 'unavailable';
  }, [deferredPrompt, isIOS, isInstalled]);

  return {
    deferredPrompt,
    isInstalled,
    isIOS,
    isInstallable: Boolean(deferredPrompt),
    showIOSModal,
    setShowIOSModal,
    install,
  };
}
