import { useEffect, useState } from 'react';

export type DeviceKind = 'mobile' | 'desktop';

const MOBILE_UA_RE =
  /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS|MicroMessenger/i;

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  const uaMobile =
    nav.userAgentData?.mobile === true ||
    (MOBILE_UA_RE.test(navigator.userAgent) && !/iPad/i.test(navigator.userAgent));
  const narrowViewport = window.innerWidth < 768;
  return uaMobile || narrowViewport;
}

export function useDeviceMode(): { isMobile: boolean; device: DeviceKind } {
  const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileDevice());

  useEffect(() => {
    const sync = () => {
      const next = detectMobileDevice();
      setIsMobile(next);
      document.documentElement.dataset.device = next ? 'mobile' : 'desktop';
    };
    sync();
    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('orientationchange', sync, { passive: true });
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  return { isMobile, device: isMobile ? 'mobile' : 'desktop' };
}
