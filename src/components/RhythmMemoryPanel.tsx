import {
  BatteryCharging,
  CalendarClock,
  CheckCircle2,
  Database,
  Download,
  Flame,
  GitCompare,
  History,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import {
  buildProductMemoryInsights,
  getPersonalProfile,
} from '../core/personalMemory';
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
  onSimulateWatchFree: (days: number) => void;
  onSimulatePrecipitation: (days: number) => void;
  onSimulateChronicDebt: (mode: 'restrict_5d' | 'bank_3d') => void;
  onSimulateScheduleShift: () => void;
  onClearDriftComparison: () => void;
  onImportMemory: (store: RhythmMemoryStore) => void;
  onClearMemory: () => void;
}

const TONE_CLASSES: Record<string, string> = {
  cyan: 'border-cyan-500/30 bg-cyan-950/20 text-cyan-100',
  amber: 'border-amber-500/30 bg-amber-950/20 text-amber-100',
  emerald: 'border-emerald-500/30 bg-emerald-950/20 text-emerald-100',
  purple: 'border-purple-500/30 bg-purple-950/20 text-purple-100',
  rose: 'border-rose-500/35 bg-rose-950/25 text-rose-100',
};

export function RhythmMemoryPanel({
  memoryStore,
  driftComparison,
  onSimulateWatchFree,
  onSimulatePrecipitation,
  onSimulateChronicDebt,
  onSimulateScheduleShift,
  onClearDriftComparison,
  onImportMemory,
  onClearMemory,
}: RhythmMemoryPanelProps) {
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const {
    params,
    totalDays,
    totalObservations,
    maturityScore,
    socialJetlagHours,
    epochs,
    feedbackLogs = [],
    accuracyHistory = [],
  } = memoryStore;

  const profile = getPersonalProfile(params);
  const insights = buildProductMemoryInsights(memoryStore);
  const initMae = accuracyHistory[0]?.maeAlertness ?? 13.8;
  const latestMae = accuracyHistory[accuracyHistory.length - 1]?.maeAlertness ?? 13.8;
  const isWatchFree = memoryStore.usageMode !== 'hybrid_wearable';
  const recentLogs = [...feedbackLogs].reverse().slice(0, 5);

  const handleExport = () => {
    const json = serializeRhythmMemory(memoryStore);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neuropace_product_memory_d${Math.round(totalDays)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseRhythmMemoryJson(text);
    if (!parsed) {
      setImportMsg('记忆库 JSON 格式无效，请确认来自 NeuroPace 导出。');
      return;
    }
    onImportMemory(parsed);
    setImportMsg(`已恢复产品个人记忆：累计 ${parsed.totalDays} 天 · 成熟度 ${parsed.maturityScore}%`);
  };

  const sensitivityBars = [
    { label: '餐后困倦敏感', val: profile.mealDipGain, max: 1.8, color: 'bg-orange-400' },
    { label: '小睡回血效率', val: profile.napEfficiencyGain, max: 1.6, color: 'bg-indigo-400' },
    { label: '运动激活收益', val: profile.exerciseGain, max: 1.6, color: 'bg-emerald-400' },
    { label: '高压应激放大', val: profile.stressSensitivityGain, max: 1.8, color: 'bg-purple-400' },
    { label: '咖啡因伤深睡', val: profile.caffeineSleepSensitivity, max: 1.8, color: 'bg-amber-400' },
  ];

  return (
    <div className="space-y-3">
      {/* Product Memory Maturity & MAE Header */}
      <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 via-slate-950/85 to-cyan-950/30 p-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
            <Database className="h-4 w-4 text-emerald-400" />
            产品长期个人记忆档案
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              isWatchFree
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                : 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
            }`}
          >
            {isWatchFree ? '零手表纯体感' : '穿戴协同'}
          </span>
        </div>

        <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
            style={{ width: `${maturityScore}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] tabular-nums">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 py-1">
            <div className="text-slate-400">沉淀周期</div>
            <div className="font-bold text-cyan-300">
              {totalDays.toFixed(0)} 天 · {totalObservations} 次
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 py-1">
            <div className="text-slate-400">记忆成熟度</div>
            <div className="font-bold text-emerald-300">{maturityScore.toFixed(1)}%</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 py-1">
            <div className="text-slate-400">预测误差 MAE</div>
            <div className="font-bold text-amber-300">
              ±{initMae.toFixed(1)}→±{latestMae.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Natural Language "What Product Remembers About You" Cards */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-0.5 text-[11px] font-bold text-slate-200">
          <span>产品已经记住的关于你的规律（自动矫正体验）</span>
          <span className="text-[10px] font-normal text-slate-400 tabular-nums">
            社交时差 {(socialJetlagHours ?? 1.1).toFixed(1)}h
          </span>
        </div>
        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {insights.map((card) => (
            <div
              key={card.id}
              className={`rounded-xl border p-2.5 text-[10.5px] ${
                TONE_CLASSES[card.tone] ?? TONE_CLASSES.cyan
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{card.title}</span>
                <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[9.5px] opacity-85 tabular-nums">
                  把握 {card.confidence}%
                </span>
              </div>
              <p className="mt-0.5 leading-snug text-slate-300">{card.summary}</p>
              <div className="mt-1 flex items-start gap-1 text-[10px] text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                <span>已自动矫正体验：{card.adaptationAction}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Individual Sensitivity Multipliers & Subjective Bias */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-[10.5px]">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1 font-semibold text-purple-200">
            <Sliders className="h-3.5 w-3.5 text-purple-400" />
            个体事件敏感度 & 主观偏差学习
          </span>
          <span className="font-mono text-[10px] text-rose-300 tabular-nums">
            b_subj = {profile.subjectiveBiasKss >= 0 ? '+' : ''}
            {profile.subjectiveBiasKss.toFixed(2)} KSS
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          {sensitivityBars.map((b) => (
            <div key={b.label}>
              <div className="flex justify-between text-[9.5px] text-slate-300 tabular-nums">
                <span>{b.label}</span>
                <span className="font-mono font-semibold">{b.val.toFixed(2)}×</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${b.color}`}
                  style={{ width: `${Math.min(100, (b.val / b.max) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Predicted vs Observed Feedback Review Logs */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-cyan-200">
            <History className="h-3.5 w-3.5 text-cyan-400" />
            预测 vs 实际体感复盘记录
          </span>
          <span className="text-[10px] text-slate-400 tabular-nums">
            共 {feedbackLogs.length} 条
          </span>
        </div>
        {recentLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-2 text-center text-[10px] text-slate-400">
            暂无体感复盘，试试点击上方「智能轻追问」或下方「+14天零手表纯体感沉淀」
          </div>
        ) : (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-[10px]">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-lg border border-slate-800/90 bg-slate-900/65 px-2 py-1.5"
              >
                <div className="flex items-center justify-between font-medium text-slate-200 tabular-nums">
                  <span>{log.timeLabel}</span>
                  <span className="text-cyan-300">
                    预测 {log.predictedAlertness}% vs 体感 {log.observedAlertness}% · 误差{' '}
                    {log.absError}%
                  </span>
                </div>
                <div className="mt-0.5 text-[9.5px] text-emerald-300/90">
                  → {log.learnedNote}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Long-Term Precipitation or Drift Tracking Curve */}
      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/75 p-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-cyan-200">
            <CalendarClock className="h-3.5 w-3.5 text-cyan-400" />
            {driftComparison ? '作息突变追踪：漂移 Q vs 静态均值' : '跨天 5×5 EKF 贝叶斯收敛曲线'}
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

      {/* Watch-Free & Multi-Day Scenario Simulators */}
      <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/65 p-2.5">
        <button
          type="button"
          onClick={() => onSimulateWatchFree(14)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 py-1.5 text-[11px] font-bold text-cyan-100 transition hover:brightness-115 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
          +14 天零手表纯体感沉浸沉淀（无穿戴演进 MAE）
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSimulatePrecipitation(30)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            +30 天长期沉淀
          </button>
          <button
            type="button"
            onClick={onSimulateScheduleShift}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/12 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/22 cursor-pointer"
          >
            <GitCompare className="h-3 w-3 text-amber-400" />
            作息突变漂移追踪
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSimulateChronicDebt('restrict_5d')}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/12 py-1.5 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/22 cursor-pointer"
          >
            <Flame className="h-3 w-3 text-rose-400" />
            连熬5天慢性欠觉
          </button>
          <button
            type="button"
            onClick={() => onSimulateChronicDebt('bank_3d')}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-500/35 bg-indigo-500/12 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/22 cursor-pointer"
          >
            <BatteryCharging className="h-3 w-3 text-indigo-400" />
            考前3天存觉修复
          </button>
        </div>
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
