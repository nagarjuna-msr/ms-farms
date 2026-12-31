import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __msDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const DISMISS_KEY = 'ms_farms_install_banner_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = window.matchMedia?.('(display-mode: standalone)')?.matches;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const iosStandalone = (window.navigator as any)?.standalone === true;
  return Boolean(mq || iosStandalone);
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isInAppBrowser: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /WhatsApp|FBAN|FBAV|Instagram|Line|MicroMessenger|wv\)/i.test(ua);
  return { isIOS, isAndroid, isInAppBrowser };
}

function isBannerDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__msDeferredInstallPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone);
  const [dismissed, setDismissed] = useState<boolean>(isBannerDismissed);
  const [guideOpen, setGuideOpen] = useState(false);

  const { isIOS, isAndroid, isInAppBrowser } = detectPlatform();

  useEffect(() => {
    const syncEarlyPrompt = () => {
      if (window.__msDeferredInstallPrompt) {
        setDeferredPrompt(window.__msDeferredInstallPrompt);
      }
    };

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const bip = e as BeforeInstallPromptEvent;
      window.__msDeferredInstallPrompt = bip;
      setDeferredPrompt(bip);
    };

    const onInstalled = () => {
      window.__msDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setGuideOpen(false);
    };

    syncEarlyPrompt();
    window.addEventListener('ms-install-ready', syncEarlyPrompt);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMqChange = () => setIsInstalled(detectStandalone());
    mq?.addEventListener?.('change', onMqChange);

    return () => {
      window.removeEventListener('ms-install-ready', syncEarlyPrompt);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      mq?.removeEventListener?.('change', onMqChange);
    };
  }, []);

  const dismissBanner = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  }, []);

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'guide'> => {
    const promptEvent = deferredPrompt || window.__msDeferredInstallPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        window.__msDeferredInstallPrompt = null;
        setDeferredPrompt(null);
        if (choice.outcome === 'accepted') {
          setIsInstalled(true);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        setGuideOpen(true);
        return 'guide';
      }
    }
    setGuideOpen(true);
    return 'guide';
  }, [deferredPrompt]);

  return {
    isInstalled,
    canNativeInstall: Boolean(deferredPrompt),
    showBanner: !isInstalled && !dismissed,
    isIOS,
    isAndroid,
    isInAppBrowser,
    guideOpen,
    setGuideOpen,
    dismissBanner,
    triggerInstall
  };
}
