import { ArrowUpRight, Brain, CheckCircle2, MessageSquareHeart, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  buildActiveCheckInPrompt,
  buildPersonalizedGuidance,
  getPersonalProfile,
} from '../core/personalMemory';
import type {
  ActiveCheckInPrompt,
  EnergyModulatorEvent,
  EventFeelTag,
  RhythmMemoryStore,
  SimulationResult,
  SubjectiveDrainFeedback,
} from '../core/types';

interface PersonalizedMemoryBannerProps {
  memoryStore: RhythmMemoryStore;
  currentResult: SimulationResult;
  modulators: EnergyModulatorEvent[];
  onQuickFeedback: (
    probeTime: number,
    kssScore: number,
    drainFeedback: SubjectiveDrainFeedback,
    eventTag: EventFeelTag
  ) => void;
  onOpenSelfSleepTab: () => void;
  onOpenMemoryTab: () => void;
}

export function PersonalizedMemoryBanner({
  memoryStore,
  currentResult,
  modulators,
  onQuickFeedback,
  onOpenSelfSleepTab,
  onOpenMemoryTab,
}: PersonalizedMemoryBannerProps) {
  const [flashNote, setFlashNote] = useState<string | null>(null);
  const guidance = buildPersonalizedGuidance(memoryStore, currentResult);
  const prompt: ActiveCheckInPrompt = buildActiveCheckInPrompt(memoryStore, modulators);
  const profile = getPersonalProfile(memoryStore.params);

  const accHist = memoryStore.accuracyHistory ?? [];
  const latestMae = accHist.length > 0 ? accHist[accHist.length - 1].maeAlertness : 13.8;
  const initMae = accHist.length > 0 ? accHist[0].maeAlertness : 13.8;
  const isWatchFree = memoryStore.usageMode !== 'hybrid_wearable';

  const handleOptionClick = (opt: ActiveCheckInPrompt['quickOptions'][number]) => {
    if (opt.openSleepSelf) {
      onOpenSelfSleepTab();
      return;
    }
    onQuickFeedback(
      prompt.probeTime,
      opt.kssScore ?? 5,
      opt.drainFeedback ?? 'normal',
      opt.eventTag ?? 'none'
    );
    setFlashNote(`已记住「${opt.label}」，并实时矫正个人预测曲线`);
    setTimeout(() => setFlashNote(null), 3200);
  };

  return (
    <section className="biotech-instrument rounded-2xl border border-emerald-500/25 p-3.5 md:p-4">
      <div className="grid gap-3 md:grid-cols-12">
        {/* Left: Product Personal Memory Portrait & Guidance */}
        <div className="flex flex-col justify-between space-y-2 md:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-white">
                <Brain className="h-3.5 w-3.5 text-emerald-400" />
                产品记住的关于你的规律
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  isWatchFree
                    ? 'border-cyan-500/40 bg-cyan-500/12 text-cyan-200'
                    : 'border-indigo-500/40 bg-indigo-500/12 text-indigo-200'
                }`}
              >
                {isWatchFree ? '零手表纯体感模式' : '穿戴协同模式'}
              </span>
              {Math.abs(profile.subjectiveBiasKss) >= 0.25 && (
                <span className="rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10px] text-rose-200 tabular-nums">
                  自动纠偏 {profile.subjectiveBiasKss > 0 ? '+' : ''}
                  {profile.subjectiveBiasKss.toFixed(2)} KSS
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-[10.5px] tabular-nums">
              <span className="rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2 py-0.5 text-emerald-200">
                预测 MAE: ±{initMae.toFixed(1)}% → <strong>±{latestMae.toFixed(1)}%</strong>
              </span>
              <button
                type="button"
                onClick={onOpenMemoryTab}
                className="inline-flex items-center gap-0.5 font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                记忆档案
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <ul className="space-y-1 text-[11px] leading-relaxed text-slate-300">
            {guidance.map((line, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right: Active Lightweight Check-In */}
        <div className="flex flex-col justify-between rounded-xl border border-purple-500/30 bg-slate-950/75 p-3 md:col-span-5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[10.5px]">
              <span className="inline-flex items-center gap-1 font-bold text-purple-200">
                <MessageSquareHeart className="h-3.5 w-3.5 text-purple-400" />
                智能轻追问（点一下更懂你）
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {memoryStore.totalObservations} 次反馈
              </span>
            </div>
            <p className="text-[11.5px] font-semibold leading-snug text-slate-100">
              {prompt.question}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400">{prompt.reason}</p>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {prompt.quickOptions.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => handleOptionClick(opt)}
                className="rounded-lg border border-purple-400/35 bg-purple-500/15 px-2.5 py-1 text-[10.5px] font-medium text-purple-100 transition hover:border-cyan-400/60 hover:bg-cyan-500/20 active:scale-95 cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
          </div>

          {flashNote && (
            <div className="mt-2 flex items-center gap-1 text-[10px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>{flashNote}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
