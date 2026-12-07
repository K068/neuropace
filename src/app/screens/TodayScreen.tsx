import {
  AlertTriangle,
  Camera,
  ChevronRight,
  Coffee,
  Cpu,
  FileText,
  Lock,
  Moon,
  Siren,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { useMemo } from 'react';
import { buildDeterministicTacticalBriefing } from '../../core';
import { CircadianDial } from '../components/shared/CircadianDial';
import { Oscilloscope72h } from '../components/shared/Oscilloscope72h';
import { ScienceBadge } from '../components/shared/ScienceBadge';
import type { AppRouter } from '../navigation/useAppRouter';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { sanitizeUiText } from '../utils/plainCopy';
import {
  formatClock,
  formatDayClock,
  getLocalHourDecimal,
  getStatusGreeting,
} from '../utils/timeFormat';

interface TodayScreenProps {
  variant: 'mobile' | 'desktop';
  store: NeuroPaceStore;
  router: AppRouter;
}

export function TodayScreen({ variant, store, router }: TodayScreenProps) {
  const { input, output } = store;
  const firstSleep = input.sleepBlocks[0];
  const sleepStartHour = firstSleep ? firstSleep.start % 24 : 23.5;
  const sleepHours = firstSleep ? firstSleep.end - firstSleep.start : 7.5;
  const decision = output.immediateDecision;

  const isCurrentlySleeping = useMemo(
    () => input.sleepBlocks.some((sb) => input.nowHour >= sb.start && input.nowHour <= sb.end),
    [input.sleepBlocks, input.nowHour]
  );

  const greeting = getStatusGreeting(decision.currentAlertness, isCurrentlySleeping);

  const briefingSummary = useMemo(
    () => sanitizeUiText(buildDeterministicTacticalBriefing(output.briefingFacts)),
    [output.briefingFacts]
  );

  const highlightTasks = useMemo(() => {
    const sorted = [...output.placements].sort((a, b) => {
      if (a.fitStatus === 'mismatch_risk' && b.fitStatus !== 'mismatch_risk') return -1;
      if (b.fitStatus === 'mismatch_risk' && a.fitStatus !== 'mismatch_risk') return 1;
      return a.start_hour - b.start_hour;
    });
    return sorted.slice(0, variant === 'mobile' ? 2 : 4);
  }, [output.placements, variant]);

  const liveClockText = formatClock(getLocalHourDecimal(store.systemClock));

  const handleDialScrub = (hour24: number) => {
    const dayBase = Math.floor(input.nowHour / 24) * 24;
    store.setNowHour(Math.min(71.5, dayBase + hour24));
  };

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        {/* 一句话白话状态导语 */}
        <div className="np-stagger-1 np-glass-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#254EDB]/12 text-[#254EDB]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[14.5px] font-bold text-[#161615]">{greeting}</div>
              <div className="text-[11.5px] text-[#6E6C66]">
                当前精力 {decision.currentAlertness.toFixed(0)}% · 今晚建议{' '}
                {formatClock(output.tonightBedtimeDeadline.latestBedHour)} 前入睡
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ScienceBadge refKey="borbely" compact />
            <ScienceBadge refKey="ekf_s1" compact />
            <button
              type="button"
              onClick={() => router.switchTab('schedule')}
              className="np-press inline-flex items-center gap-1 rounded-full bg-[#161615] px-4 py-2 text-[12px] font-semibold text-[#FAF9F6]"
            >
              整理我的日程
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* AI 战术决策舱 5 大金奖快捷入口 */}
        <div className="np-stagger-1 grid grid-cols-5 gap-2.5">
          {[
            { kind: 'pvt-lab' as const, icon: Zap, color: '#FF4D00', title: '15s 疲劳听诊', sub: 'PVT 盲区抓包' },
            { kind: 'icu-rescue' as const, icon: Siren, color: '#FF4D00', title: '熬夜破防 ICU', sub: '平行宇宙止损' },
            { kind: 'vlm-scanner' as const, icon: Camera, color: '#254EDB', title: '拍茶咖/课表', sub: '识隐形咖啡因' },
            { kind: 'ai-tactical' as const, icon: Cpu, color: '#161615', title: 'AI 三明治排雷', sub: '5步零幻觉推演' },
            { kind: 'team-resonance' as const, icon: Users, color: '#1F7A5C', title: '赛队脑力共振', sub: '黄金共创合盘' },
          ].map((entry) => {
            const Icon = entry.icon;
            return (
              <button
                key={entry.kind}
                type="button"
                onClick={() => router.push({ kind: entry.kind })}
                className="np-card-interactive np-glass-card flex items-center gap-2.5 p-3 text-left"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/[0.05]"
                  style={{ color: entry.color }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-bold text-[#161615]">{entry.title}</div>
                  <div className="truncate text-[10px] text-[#6E6C66]">{entry.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[62fr_38fr]">
          {/* 左栏：未来三天走势 + 需要留意的安排 */}
          <section className="np-stagger-2 space-y-4">
            <Oscilloscope72h
              points={output.timeline.points}
              sleepBlocks={input.sleepBlocks}
              placements={output.placements}
              naps={input.naps}
              napPatches={output.napPatches}
              nowHour={input.nowHour}
              latestBedHour={output.tonightBedtimeDeadline.latestBedHour}
              anchorDateIso={input.anchorDateIso}
              isLiveTime={store.isLiveTime}
              onScrubNow={store.setNowHour}
              onApplyNapPatch={(np) => store.addNap(np.start_hour, np.duration_min)}
            />

            <div className="np-glass-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-[14px] font-bold text-[#161615]">需要留意的安排</h2>
                  <p className="text-[11px] text-[#6E6C66]">点击任意日程可查看细节或调整时间</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.switchTab('schedule')}
                  className="np-press inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-3 py-1 text-[11.5px] font-semibold text-[#161615] hover:bg-black/[0.1]"
                >
                  全部日程
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                {highlightTasks.map((p) => {
                  const isRisk = p.fitStatus === 'mismatch_risk';
                  return (
                    <button
                      key={p.taskId}
                      type="button"
                      onClick={() => router.push({ kind: 'task-detail', taskId: p.taskId })}
                      className={`np-card-interactive np-subcard group flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left ${
                        isRisk ? 'border-[#FF4D00]/35 bg-[#FF4D00]/[0.07]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isRisk ? (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-[#FF4D00]" />
                        ) : p.is_fixed ? (
                          <Lock className="h-4 w-4 shrink-0 text-[#161615]" />
                        ) : (
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#254EDB]" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-[#161615]">
                            {p.title}
                          </div>
                          <div className="text-[11px] text-[#6E6C66] tabular-nums">
                            {formatDayClock(p.start_hour)}–{formatClock(p.end_hour)} · 预计精力{' '}
                            {p.avgAlertness}%
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isRisk && (
                          <span className="rounded-full bg-[#FF4D00]/12 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FF4D00]">
                            安排太累
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 右栏：大尺寸可拖动全天节律表盘 + 今晚睡觉建议 + 今日总结 */}
          <aside className="np-stagger-3 space-y-4">
            <div className="np-glass-card p-4">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-[14px] font-bold text-[#161615]">全天节律时钟</h2>
                <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#161615] tabular-nums">
                  可拖动指针
                </span>
              </div>
              <CircadianDial
                phi={input.memoryStore.params.phi}
                nowHour={input.nowHour}
                sleepStartHour={sleepStartHour}
                sleepHours={sleepHours}
                latestBedHour={output.tonightBedtimeDeadline.latestBedHour}
                stimulantEnabled={input.stimulantPlugin.enabled}
                stimulantDrinks={input.stimulantPlugin.drinks}
                stimulantCutoffHour={output.stimulantCutoffHour}
                currentAlertness={decision.currentAlertness}
                isLiveTime={store.isLiveTime}
                liveClockText={liveClockText}
                size={244}
                onScrubHour24={handleDialScrub}
                onResetToNow={store.syncToNow}
              />
            </div>

            <button
              type="button"
              onClick={() => router.push({ kind: 'sleep-editor' })}
              className="np-card-interactive np-glass-card group flex w-full items-center justify-between gap-3 border-[#FF4D00]/25 bg-[#FF4D00]/[0.05] p-4 text-left"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#FF4D00]">
                  <Moon className="h-3.5 w-3.5" />
                  今晚建议入睡时间
                </div>
                <div className="mt-1 text-[22px] font-bold text-[#FF4D00] tabular-nums">
                  {formatClock(output.tonightBedtimeDeadline.latestBedHour)} 前
                </div>
                <div className="mt-0.5 truncate text-[11.5px] text-[#6E6C66]">
                  点击调整作息（建议睡足{' '}
                  {output.tonightBedtimeDeadline.recommendedSleepHours.toFixed(1)} 小时）
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#FF4D00] transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => router.push({ kind: 'briefing' })}
              className="np-card-interactive np-glass-card group w-full p-4 text-left"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#161615]">
                  <FileText className="h-4 w-4 text-[#254EDB]" />
                  今日精力总结与复制
                </span>
                <ChevronRight className="h-4 w-4 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="line-clamp-2 text-[12px] leading-relaxed text-[#6E6C66]">
                {briefingSummary}
              </p>
            </button>
          </aside>
        </div>
      </div>
    );
  }

  // Mobile Variant: Apple Clock-App 级别全宽大表盘主舞台 + 级联卡片动效
  return (
    <div className="space-y-3.5 p-3.5">
      {/* 1. 全宽主舞台大表盘 */}
      <section className="np-stagger-1 np-glass-card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-bold text-[#161615]">{greeting}</span>
        </div>

        <CircadianDial
          phi={input.memoryStore.params.phi}
          nowHour={input.nowHour}
          sleepStartHour={sleepStartHour}
          sleepHours={sleepHours}
          latestBedHour={output.tonightBedtimeDeadline.latestBedHour}
          stimulantEnabled={input.stimulantPlugin.enabled}
          stimulantDrinks={input.stimulantPlugin.drinks}
          stimulantCutoffHour={output.stimulantCutoffHour}
          currentAlertness={decision.currentAlertness}
          isLiveTime={store.isLiveTime}
          liveClockText={liveClockText}
          size={268}
          showLegend={true}
          onScrubHour24={handleDialScrub}
          onResetToNow={store.syncToNow}
        />

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => router.push({ kind: 'sleep-editor' })}
            className="np-press np-subcard flex items-center justify-center gap-1.5 px-3 py-2 text-[11.5px] font-semibold text-[#FF4D00]"
          >
            <Moon className="h-3.5 w-3.5" />
            调整睡眠计划
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'oscilloscope' })}
            className="np-press np-subcard flex items-center justify-center gap-1 px-3 py-2 text-[11.5px] font-semibold text-[#254EDB]"
          >
            查看三天曲线
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* 手机端 AI 战术决策快捷舱 */}
      <section className="np-stagger-2 np-glass-card space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="text-[12.5px] font-bold text-[#161615]">AI 战术决策舱</span>
            <ScienceBadge refKey="borbely" compact />
          </div>
          <ScienceBadge refKey="ekf_s1" compact />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => router.push({ kind: 'pvt-lab' })}
            className="np-press np-subcard flex items-center gap-2 border-[#FF4D00]/30 bg-[#FF4D00]/[0.06] p-2.5 text-left"
          >
            <Zap className="h-4 w-4 shrink-0 text-[#FF4D00]" />
            <div className="min-w-0">
              <div className="truncate text-[11.5px] font-bold text-[#161615]">15s 疲劳听诊</div>
              <div className="truncate text-[9.5px] text-[#6E6C66]">抓包隐性盲区</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'icu-rescue' })}
            className="np-press np-subcard flex items-center gap-2 border-[#FF4D00]/25 bg-[#FF4D00]/[0.04] p-2.5 text-left"
          >
            <Siren className="h-4 w-4 shrink-0 text-[#FF4D00]" />
            <div className="min-w-0">
              <div className="truncate text-[11.5px] font-bold text-[#161615]">熬夜破防 ICU</div>
              <div className="truncate text-[9.5px] text-[#6E6C66]">双线止损对比</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'vlm-scanner' })}
            className="np-press np-subcard flex items-center gap-2 p-2.5 text-left"
          >
            <Camera className="h-4 w-4 shrink-0 text-[#254EDB]" />
            <div className="min-w-0">
              <div className="truncate text-[11.5px] font-bold text-[#161615]">拍茶咖/课表</div>
              <div className="truncate text-[9.5px] text-[#6E6C66]">识隐形咖啡因</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'ai-tactical' })}
            className="np-press np-subcard flex items-center gap-2 p-2.5 text-left"
          >
            <Cpu className="h-4 w-4 shrink-0 text-[#161615]" />
            <div className="min-w-0">
              <div className="truncate text-[11.5px] font-bold text-[#161615]">AI 三明治排雷</div>
              <div className="truncate text-[9.5px] text-[#6E6C66]">零幻觉推演</div>
            </div>
          </button>
        </div>
        <button
          type="button"
          onClick={() => router.push({ kind: 'team-resonance' })}
          className="np-press np-subcard flex w-full items-center justify-between px-3 py-2 text-left"
        >
          <span className="inline-flex items-center gap-2 text-[11.5px] font-bold text-[#161615]">
            <Users className="h-4 w-4 text-[#1F7A5C]" />
            赛队 / 寝室脑力共振寻优（48h 黄金共创合盘）
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-[#8C8980]" />
        </button>
      </section>

      {/* 2. 此时此刻该怎么做 */}
      <section className="np-stagger-2 np-glass-card space-y-2.5 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-bold text-[#161615]">此时此刻建议</h2>
          <Zap className="h-4 w-4 text-[#254EDB]" />
        </div>

        <div className="np-subcard p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[#161615]">现在适合小睡吗？</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                decision.canNapNow.recommended
                  ? 'bg-[#1F7A5C]/15 text-[#1F7A5C]'
                  : 'bg-black/[0.06] text-[#6E6C66]'
              }`}
            >
              {decision.canNapNow.recommended
                ? `建议睡 ${decision.canNapNow.maxDurationMin} 分钟`
                : '暂不建议'}
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#6E6C66]">
            {sanitizeUiText(decision.canNapNow.reason)}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {decision.canNapNow.recommended && (
              <button
                type="button"
                onClick={() => store.addNap(input.nowHour, decision.canNapNow.maxDurationMin)}
                className="np-press flex-1 rounded-xl bg-[#1F7A5C] px-3 py-2 text-[12px] font-semibold text-[#FAF9F6]"
              >
                + 立即记 {decision.canNapNow.maxDurationMin} 分钟
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                router.push({
                  kind: 'nap-editor',
                  initialStartHour: input.nowHour,
                  initialDurationMin: decision.canNapNow.recommended
                    ? decision.canNapNow.maxDurationMin
                    : 20,
                })
              }
              className="np-press flex-1 rounded-xl border border-[#1F7A5C]/30 bg-white/85 px-3 py-2 text-[12px] font-semibold text-[#1F7A5C]"
            >
              自定义小睡时间
            </button>
          </div>
          {input.naps.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-black/[0.06] pt-2">
              {input.naps.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => router.push({ kind: 'nap-editor', napId: n.id })}
                  className="np-press rounded-full bg-[#1F7A5C]/12 px-2.5 py-1 text-[10.5px] font-semibold text-[#1F7A5C] tabular-nums"
                >
                  已排 {formatDayClock(n.start_hour)} · {n.duration_min}分 ✎
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => router.push({ kind: 'stimulant-plugin' })}
          className="np-card-interactive np-subcard group w-full p-3 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#161615]">
              <Coffee className="h-4 w-4 text-[#B45309]" />
              现在适合喝咖啡或茶吗？
            </span>
            <div className="flex items-center gap-1">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  decision.canTakeStimulantNow.allowed
                    ? 'bg-[#254EDB]/12 text-[#254EDB]'
                    : 'bg-[#FF4D00]/12 text-[#FF4D00]'
                }`}
              >
                {decision.canTakeStimulantNow.allowed
                  ? '现在喝不影响睡眠'
                  : `可能影响入睡 ${decision.canTakeStimulantNow.sleepImpactPct}%`}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
            </div>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#6E6C66]">
            {sanitizeUiText(decision.canTakeStimulantNow.reason)}
          </p>
        </button>
      </section>

      {/* 3. 未来 12 小时精力变化 */}
      <section className="np-stagger-3 np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[14px] font-bold text-[#161615]">未来 12 小时精力变化</h2>
          <button
            type="button"
            onClick={() => router.push({ kind: 'oscilloscope' })}
            className="np-press inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#254EDB]"
          >
            展开三天曲线
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {decision.next12hTrend
            .filter((_, i) => i % Math.max(1, Math.floor(decision.next12hTrend.length / 6)) === 0)
            .slice(0, 6)
            .map((pt) => (
              <div
                key={pt.t}
                className="np-subcard flex flex-col items-center py-2 tabular-nums"
              >
                <span className="text-[10px] text-[#6E6C66]">{pt.clock}</span>
                <div className="my-1.5 flex h-10 w-2.5 items-end overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="w-full rounded-full transition-all duration-300"
                    style={{
                      height: `${Math.max(10, Math.min(100, pt.alertness))}%`,
                      backgroundColor: pt.isSleeping
                        ? '#254EDB'
                        : pt.alertness < 45
                          ? '#FF4D00'
                          : '#161615',
                    }}
                  />
                </div>
                <span className="text-[10.5px] font-semibold text-[#161615]">
                  {pt.alertness.toFixed(0)}%
                </span>
              </div>
            ))}
        </div>
      </section>

      {/* 4. 需要留意的安排 */}
      {highlightTasks.length > 0 && (
        <section className="np-stagger-4 np-glass-card p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-[#161615]">需要留意的安排</h2>
            <button
              type="button"
              onClick={() => router.switchTab('schedule')}
              className="np-press inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#254EDB]"
            >
              全部日程 <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {highlightTasks.map((p) => {
              const isRisk = p.fitStatus === 'mismatch_risk';
              return (
                <button
                  key={p.taskId}
                  type="button"
                  onClick={() => router.push({ kind: 'task-detail', taskId: p.taskId })}
                  className={`np-card-interactive np-subcard group flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left ${
                    isRisk ? 'border-[#FF4D00]/35 bg-[#FF4D00]/[0.07]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-semibold text-[#161615]">
                      {p.title}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] tabular-nums">
                      {formatDayClock(p.start_hour)} · 预计精力 {p.avgAlertness}%
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. 今日精力总结入口 */}
      <button
        type="button"
        onClick={() => router.push({ kind: 'briefing' })}
        className="np-card-interactive np-glass-card group flex w-full items-center justify-between gap-2 p-4 text-left"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#161615]">
            <FileText className="h-4 w-4 text-[#254EDB]" />
            今日精力总结与复制
          </div>
          <p className="mt-0.5 truncate text-[11.5px] text-[#6E6C66]">{briefingSummary}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}
