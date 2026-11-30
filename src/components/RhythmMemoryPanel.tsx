import {
  CalendarClock,
  Database,
  Download,
  GitCompare,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import {
  type DriftComparisonPoint,
  parseRhythmMemoryJson,
  serializeRhythmMemory,
} from '../core/rhythmMemory';
import type { RhythmMemoryStore } from '../core/types';
import { RhythmHistoryViz } from '../viz/RhythmHistoryViz';

interface RhythmMemoryPanelProps {
  memoryStore: RhythmMemoryStore;
  driftComparison?: DriftComparisonPoint[] | null;
  onSimulatePrecipitation: (days: number) => void;
  onSimulateScheduleShift: () => void;
  onClearDriftComparison: () => void;
  onImportMemory: (store: RhythmMemoryStore) => void;
  onClearMemory: () => void;
}

function formatHourClock(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function RhythmMemoryPanel({
  memoryStore,
  driftComparison,
  onSimulatePrecipitation,
  onSimulateScheduleShift,
  onClearDriftComparison,
  onImportMemory,
  onClearMemory,
}: RhythmMemoryPanelProps) {
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const { params, uncertainty, totalDays, totalObservations, maturityScore, epochs } =
    memoryStore;

  const handleExport = () => {
    const json = serializeRhythmMemory(memoryStore);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neuropace_rhythm_memory_d${Math.round(totalDays)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseRhythmMemoryJson(text);
    if (!parsed) {
      setImportMsg('记忆库 JSON 格式无效，请确认来自 NeuroPace v2 导出。');
      return;
    }
    onImportMemory(parsed);
    setImportMsg(`已恢复长期节律记忆：累计 ${parsed.totalDays} 天 · 成熟度 ${parsed.maturityScore}%`);
  };

  return (
    <div className="space-y-3">
      {/* Maturity Progress Header */}
      <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 via-slate-950/80 to-cyan-950/30 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
            <Database className="h-4 w-4 text-emerald-400" />
            长期节律沉淀记忆库
          </span>
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300 tabular-nums">
            成熟度 {maturityScore.toFixed(1)}%
          </span>
        </div>

        <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
            style={{ width: `${maturityScore}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
          <span>
            已累计沉淀 <strong className="text-cyan-300">{totalDays.toFixed(0)} 天</strong>
          </span>
          <span>
            累计融合观测 <strong className="text-emerald-300">{totalObservations} 次</strong>
          </span>
          <span className="text-[10px] text-slate-400">本地持久化</span>
        </div>
      </div>

      {/* 4-Dimension Stabilized Parameters */}
      <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
        <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5">
          <div className="text-slate-400">内源谷值相位 φ</div>
          <div className="mt-0.5 text-sm font-bold text-cyan-300">
            {formatHourClock(params.phi)}{' '}
            <span className="text-[10px] font-normal text-slate-400">
              ±{uncertainty.sigmaPhi.toFixed(2)}h
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5">
          <div className="text-slate-400">咖啡因半衰期 t₁/₂</div>
          <div className="mt-0.5 text-sm font-bold text-amber-300">
            {params.halfLife.toFixed(2)}h{' '}
            <span className="text-[10px] font-normal text-slate-400">
              ±{uncertainty.sigmaHalfLife.toFixed(2)}h
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5">
          <div className="text-slate-400">深睡恢复常数 τ_d</div>
          <div className="mt-0.5 text-sm font-bold text-indigo-300">
            {params.tauD.toFixed(2)}h{' '}
            <span className="text-[10px] font-normal text-slate-400">
              ±{uncertainty.sigmaTauD.toFixed(2)}h
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5">
          <div className="text-slate-400">主观消耗系数 κ_drain</div>
          <div className="mt-0.5 text-sm font-bold text-purple-300">
            {params.drainRate.toFixed(2)}{' '}
            <span className="text-[10px] font-normal text-slate-400">
              ±{(uncertainty.sigmaDrainRate ?? 0.24).toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Long-Term Precipitation or Drift Tracking Curve */}
      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/75 p-3">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-cyan-200">
            <CalendarClock className="h-3.5 w-3.5 text-cyan-400" />
            {driftComparison ? '作息突变追踪：漂移 Q vs 静态均值' : '跨天增量贝叶斯收敛曲线'}
          </span>
          {driftComparison && (
            <button
              type="button"
              onClick={onClearDriftComparison}
              className="text-[10px] text-cyan-300 hover:underline cursor-pointer"
            >
              返回收敛曲线
            </button>
          )}
        </div>
        <RhythmHistoryViz epochs={epochs} driftComparison={driftComparison} />
      </div>

      {/* Incremental & Drift Simulation Controls */}
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/65 p-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSimulatePrecipitation(7)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            +7 天增量沉淀
          </button>
          <button
            type="button"
            onClick={() => onSimulatePrecipitation(30)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            +30 天长期沉淀
          </button>
        </div>

        <button
          type="button"
          onClick={onSimulateScheduleShift}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/12 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/22 cursor-pointer"
        >
          <GitCompare className="h-3.5 w-3.5 text-amber-400" />
          模拟作息突变（换学期早八 -1.5h 漂移追踪对比）
        </button>
      </div>

      {/* Backup / Restore / Clear */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            导出记忆库
          </button>
          <label className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-cyan-500/40 cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-emerald-400" />
            导入恢复
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportFile(f);
              }}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={onClearMemory}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/20 px-2.5 py-1.5 text-rose-300 hover:bg-rose-950/40 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          清空重置
        </button>
      </div>

      {importMsg && (
        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/25 px-3 py-2 text-[11px] text-cyan-200">
          {importMsg}
        </div>
      )}
    </div>
  );
}
