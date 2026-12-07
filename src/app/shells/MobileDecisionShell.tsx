import { Activity, CalendarCheck, Compass, User } from 'lucide-react';
import { AmbientOrbs } from '../components/shared/AmbientOrbs';
import {
  PRIMARY_TABS,
  type AppRouter,
  type PrimaryTab,
  getPrimaryTabMeta,
} from '../navigation/useAppRouter';
import { CalibrateScreen } from '../screens/CalibrateScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { ScheduleScreen } from '../screens/ScheduleScreen';
import { TodayScreen } from '../screens/TodayScreen';
import { SubScreenRenderer } from '../screens/sub/SubScreenRenderer';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { formatDayClock } from '../utils/timeFormat';

interface MobileDecisionShellProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

const TAB_ICONS: Record<PrimaryTab, typeof Compass> = {
  today: Compass,
  schedule: CalendarCheck,
  calibrate: Activity,
  profile: User,
};

export function MobileDecisionShell({ store, router }: MobileDecisionShellProps) {
  const { input, output } = store;
  const mismatchCount = output.mismatchAlerts.length;
  const activeMeta = getPrimaryTabMeta(router.activeTab);
  const activeIndex = Math.max(
    0,
    PRIMARY_TABS.findIndex((t) => t.id === router.activeTab)
  );

  if (router.currentSubScreen) {
    return (
      <div className="np-ambient-bg relative flex h-full flex-col overflow-hidden">
        <AmbientOrbs />
        <div className="relative z-10 flex h-full flex-col overflow-hidden">
          <SubScreenRenderer
            route={router.currentSubScreen}
            store={store}
            router={router}
            variant="mobile"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="np-ambient-bg relative flex h-full flex-col overflow-hidden">
      <AmbientOrbs />

      {/* 顶部透明毛玻璃栏 */}
      <header className="np-glass-bar sticky top-0 z-20 shrink-0 border-b px-4 pt-[calc(0.65rem+var(--np-safe-top,env(safe-area-inset-top,0px)))] pb-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#161615] text-[10px] font-bold text-[#FAF9F6] shadow-xs">
              NP
            </span>
            <span className="text-[14px] font-bold text-[#161615]">{activeMeta.mobileLabel}</span>
            <span className="text-[11px] text-[#6E6C66]">· {activeMeta.subtitle}</span>
          </div>
          {store.isLiveTime ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#161615] shadow-xs tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              {formatDayClock(input.nowHour)}
            </span>
          ) : (
            <button
              type="button"
              onClick={store.syncToNow}
              className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FAF9F6] shadow-xs tabular-nums"
            >
              预演 {formatDayClock(input.nowHour)} · 回到现在 ↺
            </button>
          )}
        </div>
      </header>

      {/* 可滚动主屏幕内容区（留足底部距离，让卡片从悬浮毛玻璃底栏下方穿过产生模糊透视） */}
      <main
        key={router.activeTab}
        className="screen-tab-in relative z-10 flex-1 overflow-y-auto pb-[calc(6.5rem+var(--np-safe-bottom,env(safe-area-inset-bottom,0px)))]"
      >
        {router.activeTab === 'today' && (
          <TodayScreen variant="mobile" store={store} router={router} />
        )}
        {router.activeTab === 'schedule' && <ScheduleScreen store={store} router={router} />}
        {router.activeTab === 'calibrate' && <CalibrateScreen store={store} router={router} />}
        {router.activeTab === 'profile' && <ProfileScreen store={store} router={router} />}
      </main>

      {/* 悬浮毛玻璃导航栏 + 滑动指示器 */}
      <nav
        aria-label="主导航栏"
        className="np-apple-dock absolute right-[calc(0.75rem+env(safe-area-inset-right,0px))] bottom-[calc(0.75rem+var(--np-safe-bottom,env(safe-area-inset-bottom,0px)))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-30 box-border overflow-hidden rounded-[28px] p-1.5"
      >
        <div className="relative grid grid-cols-4 overflow-hidden rounded-[22px]">
          {/* 滑动立体白瓷胶囊指示器 */}
          <div
            aria-hidden="true"
            className="np-apple-dock-pill pointer-events-none absolute inset-y-0 left-0 box-border w-1/4 rounded-[22px]"
            style={{
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
              transition: 'transform 340ms cubic-bezier(0.32, 0.72, 0, 1)',
            }}
          />

          {PRIMARY_TABS.map((tab) => {
            const Icon = TAB_ICONS[tab.id];
            const active = router.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => router.switchTab(tab.id)}
                className={`np-press relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[20px] py-1.5 text-[10.5px] font-medium ${
                  active ? 'text-[#161615]' : 'text-[#6E6C66] hover:text-[#161615]'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      active ? 'scale-110 text-[#254EDB]' : ''
                    }`}
                    strokeWidth={active ? 2.25 : 1.75}
                  />
                  {tab.id === 'schedule' && mismatchCount > 0 && (
                    <span className="absolute -top-1 -right-2.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#FF4D00] px-1 text-[8.5px] font-bold text-[#FAF9F6] tabular-nums">
                      {mismatchCount}
                    </span>
                  )}
                </div>
                <span className={active ? 'font-bold' : ''}>{tab.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
