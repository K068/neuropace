import { Activity, CalendarCheck, Compass, User } from 'lucide-react';
import { HardwareFader } from '../../prototype/HardwareFader';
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
import { formatDayClock, formatLocalDateWithWeekday } from '../utils/timeFormat';

interface DesktopSandboxShellProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

const TAB_ICONS: Record<PrimaryTab, typeof Compass> = {
  today: Compass,
  schedule: CalendarCheck,
  calibrate: Activity,
  profile: User,
};

export function DesktopSandboxShell({ store, router }: DesktopSandboxShellProps) {
  const { input, output } = store;
  const mismatchCount = output.mismatchAlerts.length;
  const activeMeta = getPrimaryTabMeta(router.activeTab);
  const activeIndex = Math.max(
    0,
    PRIMARY_TABS.findIndex((t) => t.id === router.activeTab)
  );

  return (
    <div className="np-ambient-bg relative flex min-h-screen overflow-hidden text-[#161615]">
      <AmbientOrbs />

      {/* 左侧毛玻璃导航栏 */}
      <aside className="np-glass-bar sticky top-0 z-20 flex h-screen w-[228px] shrink-0 flex-col justify-between border-r p-4">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 border-b border-black/[0.07] pb-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#161615] text-[12px] font-bold tracking-wider text-[#FAF9F6] shadow-xs">
              NP
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold tracking-tight text-[#161615]">NeuroPace</div>
              <div className="text-[11px] text-[#6E6C66] tabular-nums">
                {formatLocalDateWithWeekday(store.systemClock)}
              </div>
            </div>
          </div>

          <nav aria-label="桌面导航" className="relative space-y-1.5">
            {/* 垂直滑动高亮药丸 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 left-0 h-[40px] rounded-xl bg-[#161615] shadow-sm"
              style={{
                transform: `translateY(${activeIndex * 46}px)`,
                opacity: router.currentSubScreen ? 0.14 : 1,
                transition:
                  'transform 320ms cubic-bezier(0.32, 0.72, 0, 1), opacity 200ms ease',
              }}
            />

            {PRIMARY_TABS.map((tab) => {
              const Icon = TAB_ICONS[tab.id];
              const active = router.activeTab === tab.id && !router.currentSubScreen;
              const isParentActive = router.activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => router.switchTab(tab.id)}
                  className={`np-press relative z-10 flex h-[40px] w-full items-center justify-between rounded-xl px-3 text-left text-[12.5px] ${
                    active
                      ? 'font-semibold text-[#FAF9F6]'
                      : isParentActive
                        ? 'font-semibold text-[#161615]'
                        : 'font-medium text-[#6E6C66] hover:bg-black/[0.04] hover:text-[#161615]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {tab.desktopLabel}
                  </span>
                  {tab.id === 'schedule' && mismatchCount > 0 && (
                    <span className="rounded-full bg-[#FF4D00] px-1.5 py-0.5 text-[9.5px] font-bold text-[#FAF9F6] tabular-nums">
                      {mismatchCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 底部实时状态与时间滑块 */}
        <div className="space-y-3 border-t border-black/[0.07] pt-3.5">
          <div className="np-subcard px-3 py-2.5">
            <div className="flex items-baseline justify-between tabular-nums">
              <span className="text-[11.5px] text-[#6E6C66]">当前精力</span>
              <span className="text-[18px] font-bold text-[#161615]">
                {output.immediateDecision.currentAlertness.toFixed(0)}%
              </span>
            </div>
          </div>

          <HardwareFader
            label={store.isLiveTime ? '时间预览（当前实时同步）' : '时间预览（预演模式）'}
            value={input.nowHour}
            min={0}
            max={71}
            step={0.5}
            displayValue={formatDayClock(input.nowHour)}
            bubbleText={formatDayClock(input.nowHour)}
            activeColor="#254EDB"
            tickCount={8}
            majorEvery={4}
            onChange={store.setNowHour}
          />
          {!store.isLiveTime && (
            <button
              type="button"
              onClick={store.syncToNow}
              className="np-press w-full rounded-xl bg-[#254EDB]/12 py-1.5 text-[11px] font-semibold text-[#254EDB]"
            >
              ↺ 回到当前系统时间
            </button>
          )}
        </div>
      </aside>

      {/* 右侧主舞台 */}
      <div className="relative z-10 min-w-0 flex-1">
        {router.currentSubScreen ? (
          <SubScreenRenderer
            route={router.currentSubScreen}
            store={store}
            router={router}
            variant="desktop"
          />
        ) : (
          <div className="mx-auto max-w-[1160px] p-6 pb-16">
            <header className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="text-[18px] font-bold tracking-tight text-[#161615]">
                  {activeMeta.desktopLabel}
                </h1>
                <p className="mt-0.5 text-[12px] text-[#6E6C66]">{activeMeta.subtitle}</p>
              </div>
              {store.isLiveTime ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-[11px] font-semibold text-[#161615] shadow-xs backdrop-blur-md tabular-nums">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  实时 · {formatDayClock(input.nowHour)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={store.syncToNow}
                  className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-3 py-1 text-[11px] font-semibold text-[#FAF9F6] shadow-xs tabular-nums"
                >
                  预演 {formatDayClock(input.nowHour)} · 回到现在 ↺
                </button>
              )}
            </header>

            <div key={router.activeTab} className="screen-tab-in">
              {router.activeTab === 'today' && (
                <TodayScreen variant="desktop" store={store} router={router} />
              )}
              {router.activeTab === 'schedule' && <ScheduleScreen store={store} router={router} />}
              {router.activeTab === 'calibrate' && (
                <CalibrateScreen store={store} router={router} />
              )}
              {router.activeTab === 'profile' && <ProfileScreen store={store} router={router} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
