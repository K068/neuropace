import { useCallback, useEffect, useState } from 'react';
import {
  getPlatformRuntime,
  initNativeShell,
  notifyNativeBackState,
} from './app/bridge/platformBridge';
import {
  PreviewDeviceSwitcher,
  type PreviewViewportMode,
} from './app/components/PreviewDeviceSwitcher';
import { useAppRouter } from './app/navigation/useAppRouter';
import { OnboardingScreen } from './app/screens/OnboardingScreen';
import { DesktopSandboxShell } from './app/shells/DesktopSandboxShell';
import { MobileDecisionShell } from './app/shells/MobileDecisionShell';
import { useNeuroPaceStore } from './app/state/useNeuroPaceStore';
import { useDeviceMode } from './prototype/useDeviceMode';

declare global {
  interface Window {
    __NEUROPACE_HANDLE_BACK__?: () => boolean;
  }
}

export function App() {
  const store = useNeuroPaceStore();
  const router = useAppRouter('today');
  const { device } = useDeviceMode();
  const runtime = getPlatformRuntime();
  const [previewMode, setPreviewMode] = useState<PreviewViewportMode>('auto');
  const [onboardingBack, setOnboardingBack] = useState<{
    canGoBack: boolean;
    handler: (() => void) | null;
  }>({ canGoBack: false, handler: null });

  useEffect(() => {
    void initNativeShell();
  }, []);

  const handleOnboardingBackChange = useCallback(
    (canGoBack: boolean, handler: (() => void) | null) => {
      setOnboardingBack((prev) => {
        if (prev.canGoBack === canGoBack && prev.handler === handler) return prev;
        return { canGoBack, handler };
      });
    },
    []
  );

  const isOnboarding = !store.hasCompletedOnboarding;
  const canGoBackInApp = isOnboarding
    ? onboardingBack.canGoBack
    : router.stack.length > 0 || router.activeTab !== 'today';

  useEffect(() => {
    notifyNativeBackState(canGoBackInApp);

    window.__NEUROPACE_HANDLE_BACK__ = () => {
      if (isOnboarding) {
        if (onboardingBack.canGoBack && onboardingBack.handler) {
          onboardingBack.handler();
          return true;
        }
        return false;
      }
      if (router.stack.length > 0) {
        router.pop();
        return true;
      }
      if (router.activeTab !== 'today') {
        router.switchTab('today');
        return true;
      }
      return false;
    };

    return () => {
      delete window.__NEUROPACE_HANDLE_BACK__;
    };
  }, [canGoBackInApp, isOnboarding, onboardingBack, router]);

  const resolvedDevice =
    runtime === 'capacitor' || runtime === 'harmony'
      ? 'mobile'
      : runtime === 'tauri'
        ? 'desktop'
        : previewMode === 'auto'
          ? device
          : previewMode;

  const mobileScreen = isOnboarding ? (
    <OnboardingScreen
      store={store}
      isMobileViewport={true}
      onBackStateChange={handleOnboardingBackChange}
    />
  ) : (
    <MobileDecisionShell store={store} router={router} />
  );
  const desktopScreen = isOnboarding ? (
    <OnboardingScreen
      store={store}
      isMobileViewport={false}
      onBackStateChange={handleOnboardingBackChange}
    />
  ) : (
    <DesktopSandboxShell store={store} router={router} />
  );

  return (
    <div className="np-ambient-bg min-h-screen text-[#161615]">
      {resolvedDevice === 'mobile' ? (
        runtime === 'web' && previewMode === 'mobile' ? (
          <div className="flex min-h-screen items-start justify-center bg-black/[0.04] py-4">
            <div className="h-[844px] w-[390px] overflow-hidden rounded-[32px] border border-black/[0.12] bg-[#F3F2ED] shadow-2xl">
              {mobileScreen}
            </div>
          </div>
        ) : (
          <div className="np-full-viewport w-full overflow-hidden">{mobileScreen}</div>
        )
      ) : (
        desktopScreen
      )}

      {runtime === 'web' && device === 'desktop' && (
        <PreviewDeviceSwitcher
          mode={previewMode}
          resolvedDevice={resolvedDevice}
          onChangeMode={setPreviewMode}
        />
      )}
    </div>
  );
}

export default App;
