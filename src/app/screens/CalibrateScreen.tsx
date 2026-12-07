import { Activity, ChevronRight, Zap } from 'lucide-react';
import { useMemo } from 'react';
import { BehavioralCheckIn } from '../components/shared/BehavioralCheckIn';
import { ScienceBadge } from '../components/shared/ScienceBadge';
import type { AppRouter } from '../navigation/useAppRouter';
import type { DialogueEngineContext, DialogueQuickActionKind } from '../nlu/feelingDialogueEngine';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { formatClock } from '../utils/timeFormat';

interface CalibrateScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function CalibrateScreen({ store, router }: CalibrateScreenProps) {
  const { input, output, lastCalibration } = store;
  const params = input.memoryStore.params;
  const maturity = Math.max(0, Math.min(100, input.memoryStore.maturityScore));
  const debtPct = params.chronicDebtL * 100;

  const dialogueContext: DialogueEngineContext = useMemo(() => {
    const firstSleep = input.sleepBlocks[0];
    const lastSleepHours = firstSleep ? Math.max(2, firstSleep.end - firstSleep.start) : 7.5;
    const isSleeping = input.sleepBlocks.some(
      (sb) => input.nowHour >= sb.start && input.nowHour <= sb.end
    );
    const upcoming = output.placements
      .filter((p) => p.end_hour > input.nowHour)
      .sort((a, b) => a.start_hour - b.start_hour)[0];

    return {
      nowHour: input.nowHour,
      currentAlertness: output.immediateDecision.currentAlertness,
      isSleeping,
      lastSleepHours,
      chronicDebtPct: debtPct,
      latestBedHour: output.tonightBedtimeDeadline.latestBedHour,
      recommendedSleepHours: output.tonightBedtimeDeadline.recommendedSleepHours,
      canNapRecommended: output.immediateDecision.canNapNow.recommended,
      napMaxMin: output.immediateDecision.canNapNow.maxDurationMin,
      canDrinkAllowed: output.immediateDecision.canTakeStimulantNow.allowed,
      drinkSleepImpactPct: output.immediateDecision.canTakeStimulantNow.sleepImpactPct,
      stimulantCutoffHour: output.stimulantCutoffHour ?? undefined,
      stimulantEnabled: input.stimulantPlugin.enabled,
      recentDrinkCount: input.stimulantPlugin.drinks.length,
      nextTaskTitle: upcoming?.title,
      maturityScore: maturity,
    };
  }, [input, output, debtPct, maturity]);

  const handleQuickAction = (action: DialogueQuickActionKind) => {
    if (action === 'quick_nap_20') {
      store.addNap(input.nowHour, dialogueContext.napMaxMin);
      return;
    }
    if (action === 'open_nap_editor') {
      router.push({
        kind: 'nap-editor',
        initialStartHour: input.nowHour,
        initialDurationMin: dialogueContext.canNapRecommended ? dialogueContext.napMaxMin : 20,
      });
      return;
    }
    if (action === 'open_sleep_editor') {
      router.push({ kind: 'sleep-editor' });
      return;
    }
    if (action === 'open_stimulant') {
      router.push({ kind: 'stimulant-plugin' });
      return;
    }
    if (action === 'open_oscilloscope') {
      router.push({ kind: 'oscilloscope' });
    }
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 个人作息画像卡片 */}
      <section className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-[#254EDB]" />
            <h2 className="text-[14px] font-bold text-[#161615]">当前对你的了解</h2>
          </div>
          <button
            type="button"
            onClick={() => router.push({ kind: 'oscilloscope' })}
            className="np-press inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#254EDB]"
          >
            查看三天精力曲线
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
            <span className="text-[#6E6C66]">作息习惯贴合度</span>
            <span className="font-bold text-[#161615] tabular-nums">{maturity.toFixed(0)}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.07]">
            <div
              className="h-full rounded-full bg-[#254EDB] transition-all duration-300"
              style={{ width: `${maturity}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">最熟睡时刻</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {formatClock(params.phi)}
            </div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">近期缺觉情况</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {debtPct <= 3 ? '睡眠充足' : debtPct <= 15 ? '略微缺觉' : '缺觉较明显'}
            </div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">咖啡代谢速度</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {params.halfLife <= 4.5 ? '较快' : params.halfLife >= 6.5 ? '偏慢' : '中等'}
            </div>
          </div>
        </div>
      </section>

      <section className="np-glass-card border-[#FF4D00]/25 bg-[#FF4D00]/[0.05] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#FF4D00]" />
              <h3 className="text-[13.5px] font-bold text-[#161615]">
                15 秒微版 PVT × 眼部疲劳盲区听诊
              </h3>
              <ScienceBadge refKey="vandongen" compact />
            </div>
            <p className="mt-1 text-[11.5px] text-[#6E6C66]">
              用毫秒反应时抓包“以为自己还清醒”的主观钝化盲区，并驱动 5×5 EKF 实时收窄误差带。
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push({ kind: 'pvt-lab' })}
            className="np-press inline-flex items-center gap-1 rounded-xl bg-[#FF4D00] px-3.5 py-2 text-[12px] font-bold text-white"
          >
            开始 15s 实测
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      <BehavioralCheckIn
        memoryStore={input.memoryStore}
        lastCalibration={lastCalibration}
        dialogueContext={dialogueContext}
        onRecordAnchor={(kind, hour) => store.recordBehavioralAnchor(kind, hour)}
        onQuickAction={handleQuickAction}
      />
    </div>
  );
}
