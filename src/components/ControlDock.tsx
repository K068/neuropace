import {
  Activity,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { MODULATOR_CATALOG } from '../core/modulators';
import { formatSimTime } from '../core/simulator';
import type {
  EffortBlock,
  EnergyModulatorEvent,
  SimulationResult,
} from '../core/types';

interface ControlDockProps {
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
  cutoffHour: number;
  drainRate: number;
  examTime: number;
  totalStudyHours: number;
  isStopLossActive: boolean;
  currentResult: SimulationResult;
  baselineResult: SimulationResult;
  onAddModulator: (catalogId: string, time?: number) => void;
  onMoveModulator: (id: string, time: number) => void;
  onRemoveModulator: (id: string) => void;
  onUpdateEffortBlock: (id: string, patch: Partial<EffortBlock>) => void;
  onChangeExamTime: (time: number) => void;
  onChangeStudyHours: (hours: number) => void;
  onToggleStopLoss: () => void;
}

export function ControlDock({
  modulators,
  effortBlocks,
  cutoffHour,
  drainRate,
  examTime,
  totalStudyHours,
  isStopLossActive,
  currentResult,
  baselineResult,
  onAddModulator,
  onMoveModulator,
  onRemoveModulator,
  onUpdateEffortBlock,
  onChangeExamTime,
  onChangeStudyHours,
  onToggleStopLoss,
}: ControlDockProps) {
  const cutH = Math.floor(cutoffHour);
  const cutM = Math.round((cutoffHour - cutH) * 60) % 60;
  const cutoffStr = `${String(cutH).padStart(2, '0')}:${String(cutM).padStart(2, '0')}`;

  const retentionDelta = currentResult.examRetention - baselineResult.examRetention;
  const crashSavedMin = Math.max(0, baselineResult.crashMinutes - currentResult.crashMinutes);

  return (
    <div className="space-y-3.5">
      {/* DDL Stop-Loss Optimizer Card */}
      <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 via-slate-900/80 to-cyan-950/25 p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-bold tracking-wide text-emerald-200">
              DDL 止损重排引擎
            </h3>
          </div>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
            多维节律 × FSRS
          </span>
        </div>

        <div className="mb-2.5 grid grid-cols-2 gap-2.5 text-[11px]">
          <label className="block">
            <div className="mb-1 flex justify-between text-slate-400">
              <span>目标节点 DDL</span>
              <span className="font-semibold text-cyan-300 tabular-nums">
                {formatSimTime(examTime)}
              </span>
            </div>
            <input
              type="range"
              min={48}
              max={70}
              step={0.5}
              value={examTime}
              onChange={(e) => onChangeExamTime(Number(e.target.value))}
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </label>

          <label className="block">
            <div className="mb-1 flex justify-between text-slate-400">
              <span>精力投入总量</span>
              <span className="font-semibold text-cyan-300 tabular-nums">
                {totalStudyHours} h
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={24}
              step={1}
              value={totalStudyHours}
              onChange={(e) => onChangeStudyHours(Number(e.target.value))}
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </label>
        </div>

        <button
          onClick={onToggleStopLoss}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            isStopLossActive
              ? 'border border-emerald-400/60 bg-emerald-500/25 text-emerald-100 glow-emerald'
              : 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 shadow-lg hover:brightness-110'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          {isStopLossActive ? '已开启 DDL 止损重排 (点击退回基线)' : '一键执行 DDL 止损重排'}
        </button>

        {isStopLossActive && (
          <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-emerald-500/25 bg-slate-950/70 p-2 text-center tabular-nums">
            <div>
              <div className="text-[10px] text-slate-400">留存增益</div>
              <div className="text-sm font-bold text-emerald-300">
                {retentionDelta >= 0 ? '+' : ''}
                {retentionDelta.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">深睡效率</div>
              <div className="text-sm font-bold text-cyan-300">
                {currentResult.deepSleepEfficiency.toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">避开崩溃</div>
              <div className="text-sm font-bold text-amber-300">
                {(crashSavedMin / 60).toFixed(1)}h
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Multi-Modal Energy Modulator Palette */}
      <div className="rounded-xl border border-amber-500/25 bg-slate-900/65 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Zap className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-bold text-amber-100">多维精力调节事件投放</h3>
          </div>
          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300 tabular-nums">
            咖啡截断 ≤ {cutoffStr}
          </span>
        </div>

        <p className="mb-2 text-[10.5px] text-slate-400">
          涵盖咖啡因、小睡惰性、强光/蓝光 PRC、重餐、运动与应激；拖拽至时间轴或点击投放：
        </p>

        <div className="mb-2.5 grid grid-cols-3 gap-1.5">
          {MODULATOR_CATALOG.map((item) => (
            <div
              key={item.id}
              draggable
              title={item.effectHint}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/neuropace-modulator', item.id);
              }}
              onClick={() => onAddModulator(item.id, item.defaultTime)}
              className="group flex flex-col items-center rounded-lg border border-slate-700/80 bg-slate-950/75 px-1.5 py-1.5 text-center transition hover:border-cyan-400/60 hover:bg-cyan-500/10 cursor-grab active:cursor-grabbing"
            >
              <div className="text-xs">
                {item.icon} <span className="font-semibold text-slate-100">{item.shortLabel}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-0.5 text-[9px] text-slate-400 group-hover:text-cyan-300">
                <Plus className="h-2.5 w-2.5" /> 拖放/添加
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
          {modulators.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 py-2.5 text-center text-[11px] text-slate-500">
              当前无调节事件
            </div>
          ) : (
            modulators.map((mod) => {
              const hourOfDay = ((mod.time % 24) + 24) % 24;
              const isLateHarm =
                (mod.kind === 'caffeine' && (hourOfDay > cutoffHour || hourOfDay < 5)) ||
                (mod.kind === 'blue_light' && (hourOfDay >= 20 || hourOfDay < 5));
              return (
                <div
                  key={mod.id}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    isLateHarm
                      ? 'border-rose-500/35 bg-rose-950/25'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-semibold text-slate-100">{mod.label}</span>
                      {mod.mg && <span className="text-amber-300 tabular-nums">({mod.mg}mg)</span>}
                      {isLateHarm && (
                        <span className="rounded bg-rose-500/20 px-1 text-[9px] font-semibold text-rose-300">
                          干扰深睡
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] text-cyan-300 tabular-nums">
                        {formatSimTime(mod.time)}
                      </span>
                      <button
                        onClick={() => onRemoveModulator(mod.id)}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="移除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={70}
                    step={0.25}
                    value={mod.time}
                    onChange={(e) => onMoveModulator(mod.id, Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Category-Agnostic Effort Blocks */}
      <div className="rounded-xl border border-purple-500/25 bg-slate-900/65 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-purple-400" />
            <h3 className="text-xs font-bold text-purple-100">通用精力消耗时段（不限类型）</h3>
          </div>
          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300 tabular-nums">
            体感 κ_drain={drainRate.toFixed(2)}
          </span>
        </div>
        <p className="mb-2 text-[10.5px] text-slate-400">
          无论是科研、编程、会议还是运动，系统不预设固定分类，仅按投入强度与「阶3 体感反馈」自动学习你的真实消耗速率。
        </p>

        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
          {effortBlocks.map((b) => (
            <div
              key={b.id}
              className="rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-[11px]"
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={b.label ?? '精力投入时段'}
                  onChange={(e) => onUpdateEffortBlock(b.id, { label: e.target.value })}
                  className="w-28 rounded bg-transparent px-1 py-0.5 text-slate-200 focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                />
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {formatSimTime(b.start)}–{formatSimTime(b.end).split(' ')[1]}
                </span>
                <span className="font-mono text-[10.5px] font-bold text-purple-300 tabular-nums">
                  {b.intensity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={1.6}
                step={0.05}
                value={b.intensity}
                onChange={(e) =>
                  onUpdateEffortBlock(b.id, { intensity: Number(e.target.value) })
                }
                className="w-full accent-purple-400 cursor-pointer"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
