import { CheckCircle2, Clock, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { calibrateColdStart } from '../core/calibration';
import type {
  ChronotypeParams,
  ColdStartInput,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  SleepBlock,
} from '../core/types';

interface ColdStartModalProps {
  isOpen: boolean;
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
  onClose: () => void;
  onApply: (nextParams: ChronotypeParams, nextUncertainty: ParameterUncertainty) => void;
}

function formatHour(h: number): string {
  const norm = ((h % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function ColdStartModal({
  isOpen,
  params,
  uncertainty,
  sleepBlocks,
  modulators,
  effortBlocks,
  onClose,
  onApply,
}: ColdStartModalProps) {
  const [input, setInput] = useState<ColdStartInput>({
    workBedHour: 1.0,
    workWakeHour: 7.5,
    freeBedHour: 2.0,
    freeWakeHour: 10.5,
    rMeqScore: 11,
    dailyCups: 2,
    afternoonDisturbance: 1,
    jitterSensitivity: 1,
  });

  const preview = useMemo(
    () =>
      calibrateColdStart(
        input,
        params,
        uncertainty,
        sleepBlocks,
        modulators,
        effortBlocks
      ),
    [input, params, uncertainty, sleepBlocks, modulators, effortBlocks]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="biotech-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 md:p-6">
        <div className="mb-4 flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-cyan-400" />
              <h2 className="text-base font-bold text-white">
                阶 1：30 秒生理节律冷启动（MCTQ + rMEQ + CYP1A2 初筛）
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              基于慕尼黑作息问卷（扣除周末补觉睡眠债）与简版早晚型量表，推算初始相位 φ 与咖啡因半衰期 t₁/₂
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* MCTQ Section */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <h3 className="text-xs font-bold text-cyan-300">1. MCTQ 作息规律（区分工作日与休息日）</h3>

            <label className="block text-[11px]">
              <div className="mb-1 flex justify-between text-slate-300">
                <span>工作日入睡</span>
                <span className="font-mono text-cyan-300 tabular-nums">{formatHour(input.workBedHour)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={4}
                step={0.25}
                value={input.workBedHour > 12 ? input.workBedHour - 24 : input.workBedHour}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setInput({ ...input, workBedHour: v < 0 ? v + 24 : v });
                }}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block text-[11px]">
              <div className="mb-1 flex justify-between text-slate-300">
                <span>工作日醒来</span>
                <span className="font-mono text-cyan-300 tabular-nums">{formatHour(input.workWakeHour)}</span>
              </div>
              <input
                type="range"
                min={5.5}
                max={10.5}
                step={0.25}
                value={input.workWakeHour}
                onChange={(e) => setInput({ ...input, workWakeHour: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block text-[11px]">
              <div className="mb-1 flex justify-between text-slate-300">
                <span>休息日入睡（无闹钟）</span>
                <span className="font-mono text-cyan-300 tabular-nums">{formatHour(input.freeBedHour)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={5}
                step={0.25}
                value={input.freeBedHour > 12 ? input.freeBedHour - 24 : input.freeBedHour}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setInput({ ...input, freeBedHour: v < 0 ? v + 24 : v });
                }}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block text-[11px]">
              <div className="mb-1 flex justify-between text-slate-300">
                <span>休息日自然醒</span>
                <span className="font-mono text-cyan-300 tabular-nums">{formatHour(input.freeWakeHour)}</span>
              </div>
              <input
                type="range"
                min={6.5}
                max={13.5}
                step={0.25}
                value={input.freeWakeHour}
                onChange={(e) => setInput({ ...input, freeWakeHour: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </label>
          </div>

          {/* rMEQ & Caffeine Tolerance Section */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <h3 className="text-xs font-bold text-amber-300">2. rMEQ 偏好与咖啡因耐受初筛</h3>

            <label className="block text-[11px]">
              <div className="mb-1 flex justify-between text-slate-300">
                <span>rMEQ 简版晨昏偏好分 (4夜猫 - 25早鸟)</span>
                <span className="font-mono text-amber-300 tabular-nums">{input.rMeqScore} 分</span>
              </div>
              <input
                type="range"
                min={4}
                max={25}
                step={1}
                value={input.rMeqScore}
                onChange={(e) => setInput({ ...input, rMeqScore: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </label>

            <div className="text-[11px]">
              <div className="mb-1 text-slate-300">日常日均咖啡/浓茶摄入量</div>
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((cups) => (
                  <button
                    key={cups}
                    type="button"
                    onClick={() => setInput({ ...input, dailyCups: cups })}
                    className={`rounded-md border py-1 text-center transition cursor-pointer ${
                      input.dailyCups === cups
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {cups === 3 ? '3+ 杯' : `${cups} 杯`}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-[11px]">
              <div className="mb-1 text-slate-300">下午 15:00 后喝咖啡是否影响夜里入睡？</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { val: 0 as const, label: '几乎不影响' },
                  { val: 1 as const, label: '轻微推迟' },
                  { val: 2 as const, label: '明显失眠' },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setInput({ ...input, afternoonDisturbance: opt.val })}
                    className={`rounded-md border py-1 text-center transition cursor-pointer ${
                      input.afternoonDisturbance === opt.val
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-[11px]">
              <div className="mb-1 text-slate-300">饮用高浓度咖啡是否易心悸/手抖？</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { val: 0 as const, label: '耐受强' },
                  { val: 1 as const, label: '偶尔' },
                  { val: 2 as const, label: '敏感' },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setInput({ ...input, jitterSensitivity: opt.val })}
                    className={`rounded-md border py-1 text-center transition cursor-pointer ${
                      input.jitterSensitivity === opt.val
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Live Calculation Preview */}
        <div className="mt-4 rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-200">实时推算个体先验画像</span>
            <span className="text-emerald-300">{preview.chronotypeLabel} · {preview.caffeineGenotypeLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4 tabular-nums">
            <div className="rounded-lg bg-slate-950/75 p-2">
              <div className="text-[10px] text-slate-400">校正睡眠中点 MSFsc</div>
              <div className="text-sm font-bold text-white">{formatHour(preview.msfScHour)}</div>
            </div>
            <div className="rounded-lg bg-slate-950/75 p-2">
              <div className="text-[10px] text-slate-400">昼夜节律最低谷 φ</div>
              <div className="text-sm font-bold text-cyan-300">{formatHour(preview.params.phi)}</div>
            </div>
            <div className="rounded-lg bg-slate-950/75 p-2">
              <div className="text-[10px] text-slate-400">咖啡因半衰期 t₁/₂</div>
              <div className="text-sm font-bold text-amber-300">{preview.params.halfLife.toFixed(1)} h</div>
            </div>
            <div className="rounded-lg bg-slate-950/75 p-2">
              <div className="text-[10px] text-slate-400">工作日 / 休息日睡眠</div>
              <div className="text-sm font-bold text-slate-200">
                {preview.sdWork.toFixed(1)}h / {preview.sdFree.toFixed(1)}h
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            取消
          </button>
          <button
            onClick={() => {
              onApply(preview.params, preview.uncertainty);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            写入初值并更新仿真曲线
          </button>
        </div>
      </div>
    </div>
  );
}
