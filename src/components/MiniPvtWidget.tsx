import { AlertTriangle, Play, Timer, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  type BlindSpotAlert,
  PVT_PRESET_ALERT,
  PVT_PRESET_BLINDSPOT,
  type PvtSummary,
} from '../core/pvt';

interface MiniPvtWidgetProps {
  probeTime: number;
  lastResult?: { summary: PvtSummary; blindSpot: BlindSpotAlert } | null;
  onSubmitPvt: (time: number, rtMsList: number[]) => void;
}

type PvtPhase = 'idle' | 'waiting' | 'stimulus' | 'done';

const TOTAL_TRIALS = 5;

export function MiniPvtWidget({
  probeTime,
  lastResult,
  onSubmitPvt,
}: MiniPvtWidgetProps) {
  const [phase, setPhase] = useState<PvtPhase>('idle');
  const [trials, setTrials] = useState<number[]>([]);
  const [falseStartMsg, setFalseStartMsg] = useState<string | null>(null);
  const stimStartRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const scheduleNextStimulus = () => {
    clearTimer();
    setPhase('waiting');
    setFalseStartMsg(null);
    const delayMs = 950 + Math.random() * 1450;
    timerRef.current = window.setTimeout(() => {
      stimStartRef.current = performance.now();
      setPhase('stimulus');
    }, delayMs);
  };

  const handleStart = () => {
    setTrials([]);
    scheduleNextStimulus();
  };

  const handleTap = () => {
    if (phase === 'waiting') {
      setFalseStartMsg('抢跑！请等待红点亮起后再点击');
      scheduleNextStimulus();
      return;
    }
    if (phase !== 'stimulus') return;

    const rt = Math.round(performance.now() - stimStartRef.current);
    const nextTrials = [...trials, rt];
    setTrials(nextTrials);

    if (nextTrials.length >= TOTAL_TRIALS) {
      clearTimer();
      setPhase('done');
      onSubmitPvt(probeTime, nextTrials);
    } else {
      scheduleNextStimulus();
    }
  };

  return (
    <div className="rounded-xl border border-rose-500/30 bg-slate-950/75 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold text-rose-200">
          <Timer className="h-4 w-4 text-rose-400" />
          15 秒 Mini-PVT 客观反应时锚点
        </span>
        <span className="text-[10px] text-slate-400">测算隐性疲劳盲区</span>
      </div>

      {/* Interactive Stimulus Arena */}
      {phase === 'idle' || phase === 'done' ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleStart}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {phase === 'done' ? '重新测试 5 轮反应时' : '开始 5 轮客观反应时微测试'}
          </button>

          <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => onSubmitPvt(probeTime, PVT_PRESET_ALERT)}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 py-1.5 text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
            >
              <Zap className="h-3 w-3" /> 模拟清醒 (248ms)
            </button>
            <button
              type="button"
              onClick={() => onSubmitPvt(probeTime, PVT_PRESET_BLINDSPOT)}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 py-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <AlertTriangle className="h-3 w-3" /> 模拟隐性疲劳 (418ms)
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onPointerDown={handleTap}
          className={`flex h-20 w-full flex-col items-center justify-center rounded-xl border-2 text-xs font-bold transition select-none cursor-pointer ${
            phase === 'stimulus'
              ? 'border-rose-400 bg-rose-500/30 text-white shadow-[0_0_24px_rgba(244,63,94,0.6)]'
              : 'border-slate-700 bg-slate-900/90 text-slate-400'
          }`}
        >
          {phase === 'stimulus' ? (
            <span className="text-sm tracking-wide text-rose-100">
              ● 立即点击！(第 {trials.length + 1}/{TOTAL_TRIALS} 轮)
            </span>
          ) : (
            <span>
              等待红色光点出现... ({trials.length}/{TOTAL_TRIALS})
            </span>
          )}
          {falseStartMsg && (
            <span className="mt-1 text-[10px] text-amber-300">{falseStartMsg}</span>
          )}
        </button>
      )}

      {trials.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[10px] tabular-nums">
          {trials.map((rt, idx) => (
            <span
              key={idx}
              className={`rounded px-1.5 py-0.5 ${
                rt > 500
                  ? 'bg-rose-500/25 text-rose-200 font-bold'
                  : 'bg-slate-800 text-cyan-300'
              }`}
            >
              #{idx + 1}: {rt}ms
            </span>
          ))}
        </div>
      )}

      {lastResult && (
        <div
          className={`rounded-lg border p-2.5 text-[11px] tabular-nums ${
            lastResult.blindSpot.isBlindSpot
              ? 'border-rose-500/50 bg-rose-950/40 text-rose-100'
              : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
          }`}
        >
          <div className="mb-1 flex items-center justify-between font-bold">
            <span>
              均值 {lastResult.summary.meanRtMs}ms · Lapse {lastResult.summary.lapses} 次
            </span>
            <span>客观 KSS ≈ {lastResult.summary.equivalentKss}</span>
          </div>
          <div className="text-[10.5px] opacity-90">{lastResult.blindSpot.message}</div>
        </div>
      )}
    </div>
  );
}
