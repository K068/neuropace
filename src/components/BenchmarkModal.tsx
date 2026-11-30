import { BarChart3, Download, RefreshCw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { runMonteCarloBenchmark } from '../core/benchmark';
import { BenchmarkChart } from '../viz/BenchmarkChart';

interface BenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function BenchmarkModal({ isOpen, onClose }: BenchmarkModalProps) {
  const [seed, setSeed] = useState(20261130);
  const summary = useMemo(() => runMonteCarloBenchmark(1000, seed), [seed]);

  if (!isOpen) return null;

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(summary, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neuropace_benchmark_1000_seed${seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="biotech-panel max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 md:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-emerald-400" />
              <h2 className="text-base font-bold text-white md:text-lg">
                第四幕实证压测：1,000 组高压备考蒙特卡洛对照仿真（in silico）
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              对 1,000 名具有随机昼夜节律相位 φ、CYP1A2 半衰期 t₁/₂ 与睡眠恢复常数 τ_d 的虚拟被试，实时运行双耦合 ODE/FSRS 对比压测
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* KPI Cards */}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 tabular-nums">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3">
            <div className="text-[11px] text-slate-400">考前平均留存率提升</div>
            <div className="mt-1 text-xl font-extrabold text-emerald-300">
              +{summary.retentionGainPct}%
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">
              {summary.baselineMeanRetention}% → {summary.neuropaceMeanRetention}%
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-3">
            <div className="text-[11px] text-slate-400">凌晨崩溃发生率降幅</div>
            <div className="mt-1 text-xl font-extrabold text-cyan-300">
              -{summary.crashReductionPct}%
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">
              {summary.baselineCrashRatePct}% → {summary.neuropaceCrashRatePct}%
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
            <div className="text-[11px] text-slate-400">复习单位编码效率提升</div>
            <div className="mt-1 text-xl font-extrabold text-amber-300">
              +{summary.efficiencyLiftPct}%
            </div>
            <div className="mt-0.5 text-[10.5px] text-slate-400">
              平均效率 {summary.baselineAvgEfficiency}% → {summary.neuropaceAvgEfficiency}%
            </div>
          </div>

          <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3">
            <div className="text-[11px] text-slate-400">统计效应量 (Cohen's d)</div>
            <div className="mt-1 text-xl font-extrabold text-purple-300">
              d = {summary.cohensD}
            </div>
            <div className="mt-0.5 text-[10.5px] text-emerald-300 font-semibold">
              {summary.pValueLabel} · 极显著差异
            </div>
          </div>
        </div>

        {/* Distribution Chart */}
        <div className="rounded-xl border border-slate-800 bg-[#05080f]/80 p-3.5">
          <BenchmarkChart summary={summary} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-400">
            注：该压测为基于 Borbély/UMP 与 FSRS 唯象双耦合模型的计算仿真压测（Seed: {seed}），导出 JSON 可直接驱动 Remotion 第四幕数据动画。
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSeed((s) => s + 7)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新抽样 1,000 组
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              导出 benchmark_1000.json
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
