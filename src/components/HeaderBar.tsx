import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  PlayCircle,
  RotateCcw,
  Sigma,
  Sparkles,
} from 'lucide-react';
import type { ChronotypeParams, ParameterUncertainty } from '../core/types';

interface HeaderBarProps {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  currentBandHalfWidth: number;
  memoryDays: number;
  maturityScore: number;
  usageMode?: 'watch_free' | 'hybrid_wearable';
  latestMae?: number;
  isTourActive: boolean;
  onStartTour: () => void;
  onOpenColdStart: () => void;
  onOpenBenchmark: () => void;
  onOpenEquations: () => void;
  onOpenMemoryTab: () => void;
  onResetDemo: () => void;
}

function formatHourClock(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function HeaderBar({
  params,
  uncertainty,
  currentBandHalfWidth,
  memoryDays,
  maturityScore,
  usageMode = 'watch_free',
  latestMae = 13.8,
  isTourActive,
  onStartTour,
  onOpenColdStart,
  onOpenBenchmark,
  onOpenEquations,
  onOpenMemoryTab,
  onResetDemo,
}: HeaderBarProps) {
  const stage = uncertainty.stage;
  const isWatchFree = usageMode !== 'hybrid_wearable';

  return (
    <header className="biotech-instrument rounded-2xl px-4 py-3 md:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Brand + Live Telemetry Beacon */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/45 bg-gradient-to-br from-cyan-500/20 to-emerald-500/15 glow-cyan">
            <BrainCircuit className="h-5 w-5 text-cyan-300" />
            <span className="absolute -right-1 -top-1 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full border border-slate-950 bg-emerald-400" />
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-tight text-white md:text-lg">
                NeuroPace <span className="bg-gradient-to-r from-cyan-300 to-emerald-300 bg-clip-text font-semibold text-transparent">智律算力台</span>
              </h1>
              <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-cyan-300 sm:inline-flex">
                BIOTECH ENGINE v2.4
              </span>
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums">
              φ={formatHourClock(params.phi)} · t₁/₂={params.halfLife.toFixed(1)}h · τ_d={params.tauD.toFixed(1)}h · κ_drain={params.drainRate.toFixed(2)}
            </p>
          </div>
        </div>

        {/* 3-Stage Calibration + Long-Term Memory Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={onOpenColdStart}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
              stage >= 1
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${stage >= 1 ? 'bg-emerald-400' : 'bg-cyan-400 animate-pulse'}`} />
            阶1 冷启动
          </button>

          <div
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              stage >= 2
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                : 'border-cyan-500/25 bg-cyan-950/35 text-cyan-200'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${stage >= 2 ? 'bg-indigo-400' : 'bg-cyan-400'}`} />
            {isWatchFree ? '无手表纯体感' : '穿戴已协同'}
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              stage >= 3
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700/80 bg-slate-900/70 text-slate-400'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${stage >= 3 ? 'bg-emerald-400' : 'bg-slate-500'}`} />
            体感 ({uncertainty.kssCheckIns.length})
          </div>

          <button
            onClick={onOpenMemoryTab}
            className="flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 tabular-nums cursor-pointer"
          >
            <Database className="h-3 w-3 text-emerald-400" />
            产品记忆 {memoryDays.toFixed(0)}天 · MAE ±{latestMae.toFixed(1)}% · {maturityScore.toFixed(0)}%
          </button>

          <div className="flex items-center gap-1 rounded-full border border-cyan-500/30 bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 tabular-nums">
            <Activity className="h-3.5 w-3.5 text-cyan-400" />
            ±{currentBandHalfWidth.toFixed(1)}%
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onStartTour}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              isTourActive
                ? 'border border-cyan-400 bg-cyan-500/25 text-cyan-100'
                : 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-lg hover:brightness-110'
            }`}
          >
            <PlayCircle className="h-3.5 w-3.5" />
            30秒展位导览
          </button>

          <button
            onClick={onOpenColdStart}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/12 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            冷启动
          </button>

          <button
            onClick={onOpenBenchmark}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            1,000组压测
          </button>

          <button
            onClick={onOpenEquations}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 cursor-pointer"
          >
            <Sigma className="h-3.5 w-3.5 text-cyan-400" />
            方程核
          </button>

          <button
            onClick={onResetDemo}
            title="重置当前 72h 场景"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-slate-600 hover:text-slate-200 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
