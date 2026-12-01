import { Brain, Check, Gauge, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { BlindSpotAlert, PvtSummary } from '../core/pvt';
import { formatSimTime } from '../core/simulator';
import type {
  ParameterUncertainty,
  SubjectiveDrainFeedback,
} from '../core/types';
import { CalibrationConvergenceViz } from '../viz/CalibrationConvergenceViz';
import { MiniPvtWidget } from './MiniPvtWidget';

interface KssCalibrationPanelProps {
  probeTime: number;
  predictedKssAtProbe: number;
  drainRate: number;
  uncertainty: ParameterUncertainty;
  lastPvtResult?: { summary: PvtSummary; blindSpot: BlindSpotAlert } | null;
  onChangeProbeTime: (time: number) => void;
  onSubmitKss: (
    time: number,
    kssScore: number,
    drainFeedback: SubjectiveDrainFeedback
  ) => void;
  onSubmitPvt: (time: number, rtMsList: number[]) => void;
}

const KSS_LABELS: Array<{ score: number; short: string; color: string }> = [
  { score: 1, short: '极度清醒', color: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' },
  { score: 2, short: '非常清醒', color: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' },
  { score: 3, short: '清醒', color: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200' },
  { score: 4, short: '较清醒', color: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200' },
  { score: 5, short: '中性', color: 'border-slate-600 bg-slate-800/70 text-slate-200' },
  { score: 6, short: '微困', color: 'border-amber-500/35 bg-amber-500/10 text-amber-200' },
  { score: 7, short: '明显困倦', color: 'border-amber-500/45 bg-amber-500/15 text-amber-200' },
  { score: 8, short: '非常困', color: 'border-rose-500/40 bg-rose-500/15 text-rose-200' },
  { score: 9, short: '拼命抗睡', color: 'border-rose-500/55 bg-rose-500/25 text-rose-200' },
];

const QUICK_PROBES = [
  { label: '午后低谷 14:00', time: 14.0 },
  { label: '深夜冲刺 24:00', time: 24.0 },
  { label: '凌晨谷底 03:30', time: 27.5 },
  { label: '次日傍晚 18:00', time: 42.0 },
];

export function KssCalibrationPanel({
  probeTime,
  predictedKssAtProbe,
  drainRate,
  uncertainty,
  lastPvtResult,
  onChangeProbeTime,
  onSubmitKss,
  onSubmitPvt,
}: KssCalibrationPanelProps) {
  const [drainFeedback, setDrainFeedback] =
    useState<SubjectiveDrainFeedback>('normal');
  const latest = uncertainty.kssCheckIns[uncertainty.kssCheckIns.length - 1];

  return (
    <div className="space-y-3">
      {/* Probe Time Picker */}
      <div className="rounded-xl border border-purple-500/25 bg-slate-950/65 p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-purple-200">选择校准时刻</span>
          <span className="font-mono text-cyan-300 tabular-nums">
            {formatSimTime(probeTime)} (预估 KSS ≈ {predictedKssAtProbe.toFixed(1)})
          </span>
        </div>

        <input
          type="range"
          min={1}
          max={70}
          step={0.5}
          value={probeTime}
          onChange={(e) => onChangeProbeTime(Number(e.target.value))}
          className="mb-2 w-full accent-purple-400 cursor-pointer"
        />

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROBES.map((qp) => (
            <button
              key={qp.time}
              type="button"
              onClick={() => onChangeProbeTime(qp.time)}
              className={`rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
                Math.abs(probeTime - qp.time) < 0.3
                  ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {qp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Subjective Drain Feedback */}
      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/65 p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-cyan-200">
            <Gauge className="h-3.5 w-3.5 text-cyan-400" />
            近期耗能体感（调 κ_drain）
          </span>
          <span className="font-mono text-purple-300 tabular-nums">
            κ_drain = {drainRate.toFixed(2)}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          {[
            { val: 'lighter' as const, label: '比预想轻松' },
            { val: 'normal' as const, label: '符合预期' },
            { val: 'heavier' as const, label: '比预想更耗神' },
          ].map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setDrainFeedback(opt.val)}
              className={`rounded-lg border py-1.5 text-center transition cursor-pointer ${
                drainFeedback === opt.val
                  ? 'border-cyan-400 bg-cyan-500/20 font-semibold text-cyan-100'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2-second KSS 1-9 Grid */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Brain className="h-4 w-4 text-purple-400" />
            2 秒主观 KSS（5×5 Joseph EKF）
          </span>
          <span className="text-[10px] text-slate-400">全协方差联动更新</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {KSS_LABELS.map((item) => (
            <button
              key={item.score}
              type="button"
              onClick={() => onSubmitKss(probeTime, item.score, drainFeedback)}
              className={`flex flex-col items-center rounded-lg border px-2 py-1 transition hover:brightness-125 active:scale-95 cursor-pointer ${item.color}`}
            >
              <span className="text-xs font-bold tabular-nums">{item.score} 级</span>
              <span className="text-[9.5px] opacity-90">{item.short}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 15s Objective Mini-PVT Anchor */}
      <MiniPvtWidget
        probeTime={probeTime}
        lastResult={lastPvtResult}
        onSubmitPvt={onSubmitPvt}
      />

      {/* Convergence Trajectory */}
      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/75 p-3">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-cyan-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            95% 预测置信区间收敛轨迹
          </span>
          <span className="text-[10px] text-emerald-300 tabular-nums">
            KSS {uncertainty.kssCheckIns.length} · PVT {uncertainty.pvtCheckIns?.length ?? 0}
          </span>
        </div>
        <CalibrationConvergenceViz history={uncertainty.uncertaintyHistory} />
      </div>

      {latest && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-2 text-[10.5px] text-emerald-200">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <div className="tabular-nums">
            最新 KSS ({latest.timestampLabel})：体感={latest.observedKss}，{latest.predictedBefore} → {latest.predictedAfter}。
          </div>
        </div>
      )}
    </div>
  );
}
