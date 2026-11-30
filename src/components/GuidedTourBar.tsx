import { ChevronLeft, ChevronRight, Pause, Play, Sparkles, X } from 'lucide-react';

export interface TourScene {
  step: number;
  title: string;
  subtitle: string;
}

export const TOUR_SCENES: TourScene[] = [
  {
    step: 1,
    title: '① 痛点透视：熬夜 + 深夜咖啡/蓝光反噬',
    subtitle: '午后重餐与深夜能量饮仅掩盖困意，导致夜间深睡抑制与凌晨 03:00 腺苷崩溃红区。',
  },
  {
    step: 2,
    title: '② 多维干预：20分钟小睡 + 晨间强光 PRC',
    subtitle: '插入午后 20 分钟小睡泄除认知疲劳 F(t)，配合晨间强光锚定昼夜谷值前移。',
  },
  {
    step: 3,
    title: '③ 核心高潮：一键 DDL 止损重排',
    subtitle: '自动保护 7.5h 黄金睡眠窗并按高算力窗口重排投入时段，虚线直观看见留存率大幅跃升。',
  },
  {
    step: 4,
    title: '④ 体感自适应：2 秒 KSS 打卡收窄置信带',
    subtitle: '不限定任务分类，仅由 2 秒体感反馈通过 4 维 EKF 动态修正 κ_drain 并收窄 95% 置信区间。',
  },
  {
    step: 5,
    title: '⑤ 长期沉淀与 1,000 组蒙特卡洛实证',
    subtitle: '模拟 +30 天跨天增量记忆沉淀，并弹出 1,000 名虚拟被试的统计分布对照结果。',
  },
];

interface GuidedTourBarProps {
  currentStep: number;
  isAutoPlaying: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleAuto: () => void;
  onExit: () => void;
}

export function GuidedTourBar({
  currentStep,
  isAutoPlaying,
  onPrev,
  onNext,
  onToggleAuto,
  onExit,
}: GuidedTourBarProps) {
  const scene = TOUR_SCENES[currentStep] ?? TOUR_SCENES[0];

  return (
    <div className="biotech-instrument glow-cyan rounded-2xl border border-cyan-400/45 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300 tabular-nums">
                展位 30s 导览 {currentStep + 1} / {TOUR_SCENES.length}
              </span>
              <h3 className="text-xs font-bold text-white md:text-sm">
                {scene.title}
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-300">{scene.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={currentStep === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> 上一幕
          </button>

          <button
            type="button"
            onClick={onToggleAuto}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/45 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
          >
            {isAutoPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" /> 暂停自动
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> 自动演示
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
          >
            {currentStep === TOUR_SCENES.length - 1 ? '查看压测' : '下一幕'}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onExit}
            title="退出导览"
            className="ml-1 rounded-lg border border-slate-800 bg-slate-950/70 p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Step progress bar */}
      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
        {TOUR_SCENES.map((s, idx) => (
          <div
            key={s.step}
            className={`h-1 rounded-full transition-all ${
              idx <= currentStep ? 'bg-gradient-to-r from-cyan-400 to-emerald-400' : 'bg-slate-800'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
