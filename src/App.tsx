import { useEffect, useState } from 'react';
import { getPlatformRuntime, initNativeShell } from './app/bridge/platformBridge';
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

export function App() {
  const store = useNeuroPaceStore();
  const router = useAppRouter('today');
  const { device } = useDeviceMode();
  const runtime = getPlatformRuntime();
  const [previewMode, setPreviewMode] = useState<PreviewViewportMode>('auto');

  useEffect(() => {
    void initNativeShell();
  }, []);

  const resolvedDevice =
    runtime === 'capacitor' || runtime === 'harmony'
      ? 'mobile'
      : runtime === 'tauri'
        ? 'desktop'
        : previewMode === 'auto'
          ? device
          : previewMode;

  const isOnboarding = !store.hasCompletedOnboarding;
  const mobileScreen = isOnboarding ? (
    <OnboardingScreen store={store} isMobileViewport={true} />
  ) : (
    <MobileDecisionShell store={store} router={router} />
  );
  const desktopScreen = isOnboarding ? (
    <OnboardingScreen store={store} isMobileViewport={false} />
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

      {runtime === 'web' && (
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
