import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ColdStartModal, type ColdStartResultMock } from './ColdStartModal';
import { CoupledChart } from './CoupledChart';
import {
  BENCHMARK_MOCK_DATA,
  type CalibrationMockState,
  DEFAULT_CONTROLS,
  FEELING_LEVELS,
  INITIAL_CALIBRATION,
  type PrototypeControls,
  type ScenarioId,
  WEARABLE_MOCK_SAMPLES,
  buildMockSimulation,
  formatHourClock,
} from './mockData';
import { useSmoothNumber } from './useSmoothValue';

const SCENARIO_OPTIONS: Array<{ id: ScenarioId; label: string }> = [
  { id: 'cramming', label: '熬夜硬扛' },
  { id: 'stoploss', label: '智能重排作息' },
  { id: 'calibrated', label: '校准后的专属预测' },
];

export function NeuroPacePrototype() {
  const [scenario, setScenario] = useState<ScenarioId>('cramming');
  const [controls, setControls] = useState<PrototypeControls>(DEFAULT_CONTROLS);
  const [calibration, setCalibration] = useState<CalibrationMockState>(INITIAL_CALIBRATION);
  const [selectedFeelingIdx, setSelectedFeelingIdx] = useState<number>(2);
  const [coldStartOpen, setColdStartOpen] = useState(false);
  const [scienceOpen, setScienceOpen] = useState(false);

  const sim = useMemo(
    () => buildMockSimulation(controls, calibration),
    [controls, calibration]
  );

  const smoothRetention = useSmoothNumber(sim.kpis.examRetention);
  const smoothEfficiency = useSmoothNumber(sim.kpis.encodingEfficiency);
  const smoothCrash = useSmoothNumber(sim.kpis.crashHours);

  const handleSelectScenario = (next: ScenarioId) => {
    setScenario(next);
    if (next === 'cramming') {
      setControls({ ...DEFAULT_CONTROLS, stopLossEnabled: false });
    } else if (next === 'stoploss') {
      setControls((prev) => ({ ...prev, stopLossEnabled: true }));
    } else {
      setControls((prev) => ({ ...prev, stopLossEnabled: true }));
      setCalibration({
        stage: 3,
        phi: 4.8,
        halfLife: 5.4,
        tauD: 3.9,
        confidenceHalfWidth: 3.0,
        chronotypeLabel: '均衡作息型（已完成 3 步校准）',
        coldStartDone: true,
        wearable: WEARABLE_MOCK_SAMPLES.apple,
        checkIns: [
          { id: 'c1', label: '有点累', score: 6, bandAfter: 4.2 },
          { id: 'c2', label: '很清醒', score: 2, bandAfter: 3.0 },
        ],
      });
    }
  };

  const handleToggleStopLoss = () => {
    setControls((prev) => {
      const next = !prev.stopLossEnabled;
      setScenario(next ? 'stoploss' : 'cramming');
      return { ...prev, stopLossEnabled: next };
    });
  };

  const handleDragCoffeeHour = (hour: number) => {
    setControls((prev) => ({
      ...prev,
      stopLossEnabled: false,
      coffeeHour: hour,
    }));
    setScenario('cramming');
  };

  const handleApplyColdStart = (res: ColdStartResultMock) => {
    setCalibration((prev) => ({
      ...prev,
      stage: Math.max(prev.stage, 1) as 0 | 1 | 2 | 3,
      phi: res.phi,
      halfLife: res.halfLife,
      chronotypeLabel: res.chronotypeLabel,
      coldStartDone: true,
      confidenceHalfWidth: prev.wearable ? Math.min(prev.confidenceHalfWidth, 4.8) : 8.5,
    }));
  };

  const handleImportWearable = (kind: 'apple' | 'huawei') => {
    const sample = WEARABLE_MOCK_SAMPLES[kind];
    setCalibration((prev) => ({
      ...prev,
      stage: Math.max(prev.stage, 2) as 0 | 1 | 2 | 3,
      tauD: sample.estimatedTauD,
      wearable: sample,
      confidenceHalfWidth: prev.checkIns.length > 0 ? Math.min(prev.confidenceHalfWidth, 3.6) : 4.8,
    }));
  };

  const handleFeelingCheckIn = () => {
    const chosen = FEELING_LEVELS[selectedFeelingIdx];
    setCalibration((prev) => {
      const nextBand = Math.max(2.4, Number((prev.confidenceHalfWidth * 0.72).toFixed(1)));
      return {
        ...prev,
        stage: 3,
        confidenceHalfWidth: nextBand,
        checkIns: [
          ...prev.checkIns,
          { id: `f-${Date.now()}`, label: chosen.label, score: chosen.score, bandAfter: nextBand },
        ],
      };
    });
  };

  const scenarioIdx = SCENARIO_OPTIONS.findIndex((s) => s.id === scenario);
  const maxBin = Math.max(...BENCHMARK_MOCK_DATA.bins.flatMap((b) => [b.baseline, b.neuropace]));

  const verdictDot =
    sim.verdict.tone === 'positive'
      ? '#30D158'
      : sim.verdict.tone === 'warning'
        ? '#FF9F0A'
        : '#FF453A';

  return (
    <div className="min-h-screen bg-black text-[#F5F5F7]">
      {/* Slim Apple-style Sticky Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-black/75 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1060px] items-center justify-between px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#F5F5F7]">
            <svg width="22" height="22" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path
                d="M3 16.5C7 16.5 8.5 8 13.5 8C18.5 8 20 18.5 25 18.5"
                stroke="#2997FF"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M3 20.5C8.5 20.5 11.5 14 17 13C21 12.2 23 9.8 25 9"
                stroke="#30D158"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            NeuroPace
          </a>

          <nav className="hidden items-center gap-8 text-[13px] text-[#A1A1A6] md:flex">
            <a href="#simulator" className="transition-colors hover:text-white">
              实时推演
            </a>
            <a href="#calibrate" className="transition-colors hover:text-white">
              越用越准
            </a>
            <a href="#proof" className="transition-colors hover:text-white">
              千人对照
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setColdStartOpen(true)}
            className="btn-primary px-4 py-1.5 text-[13px]"
          >
            测测我的作息
          </button>
        </div>
      </header>

      {/* Chapter 1: Editorial Hero */}
      <section id="top" className="mx-auto max-w-[920px] px-5 pt-20 pb-20 text-center sm:px-8 sm:pt-28 sm:pb-24">
        <h1 className="mx-auto max-w-[760px] text-[36px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#F5F5F7] sm:text-[56px]">
          别再用熬夜，换低效的假努力。
        </h1>

        <p className="mx-auto mt-6 max-w-[580px] text-[16px] leading-[1.65] text-[#A1A1A6] sm:text-[19px]">
          NeuroPace 把你的睡眠规律、咖啡代谢和记忆遗忘合在一起算。什么时候喝咖啡最提神、什么时候停下来睡觉考得更好，一眼看明白。
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <a href="#simulator" className="btn-primary px-7 py-3.5 text-[15px]">
            试算我的 72 小时
          </a>
          <button
            type="button"
            onClick={() => setColdStartOpen(true)}
            className="btn-glass px-7 py-3.5 text-[15px]"
          >
            30 秒测作息类型
          </button>
        </div>

        {/* Quiet Inline Proof Numbers — no card boxes */}
        <div className="mx-auto mt-16 grid max-w-[680px] grid-cols-3 divide-x divide-white/[0.1] border-t border-white/[0.08] pt-8">
          <div className="px-2">
            <div className="text-[24px] font-semibold tracking-tight text-[#F5F5F7] tabular-nums sm:text-[32px]">
              +19.4%
            </div>
            <div className="mt-1 text-[12.5px] text-[#86868B] sm:text-[13.5px]">
              同等复习时长多记住
            </div>
          </div>
          <div className="px-2">
            <div className="text-[24px] font-semibold tracking-tight text-[#F5F5F7] tabular-nums sm:text-[32px]">
              92%
            </div>
            <div className="mt-1 text-[12.5px] text-[#86868B] sm:text-[13.5px]">
              减少考前困到崩溃
            </div>
          </div>
          <div className="px-2">
            <div className="text-[24px] font-semibold tracking-tight text-[#F5F5F7] tabular-nums sm:text-[32px]">
              30 秒
            </div>
            <div className="mt-1 text-[12.5px] text-[#86868B] sm:text-[13.5px]">
              生成专属精力曲线
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 2: Flagship Interactive Showcase */}
      <section id="simulator" className="mx-auto max-w-[1060px] px-5 pb-24 sm:px-8 sm:pb-32">
        <div className="mb-8 text-center">
          <h2 className="text-[28px] font-semibold tracking-[-0.025em] text-[#F5F5F7] sm:text-[40px]">
            拖一拖，看见熬夜和晚喝咖啡的真实代价
          </h2>
          <p className="mt-3 text-[15px] text-[#A1A1A6] sm:text-[17px]">
            切换下方模式，或直接拖动曲线里的咖啡圆点试试看。
          </p>

          {/* Apple-style Sliding Capsule Segmented Control */}
          <div className="mx-auto mt-7 inline-grid w-full max-w-[460px] grid-cols-3 rounded-full bg-[#1D1D1F] p-1">
            <div
              className="pointer-events-none col-start-1 row-start-1 rounded-full bg-[#F5F5F7] transition-transform duration-300"
              style={{
                transform: `translateX(${scenarioIdx * 100}%)`,
                transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            />
            {SCENARIO_OPTIONS.map((opt) => {
              const active = scenario === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectScenario(opt.id)}
                  style={{ gridColumn: SCENARIO_OPTIONS.indexOf(opt) + 1, gridRow: 1 }}
                  className={`relative z-10 cursor-pointer rounded-full py-2.5 text-[13px] font-medium transition-colors duration-200 sm:text-[14px] ${
                    active ? 'text-black' : 'text-[#A1A1A6] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Single Unified Flagship Product Surface (No Nested Card Soup) */}
        <div className="rounded-[28px] border border-white/[0.08] bg-[#141416] p-6 sm:p-9">
          {/* Top Outcome Numbers */}
          <div className="grid grid-cols-1 gap-6 border-b border-white/[0.08] pb-7 sm:grid-cols-3">
            <div>
              <div className="text-[13px] text-[#86868B]">考试时还能记住</div>
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <span className="text-[36px] font-semibold leading-none tracking-tight text-[#F5F5F7] tabular-nums">
                  {smoothRetention.toFixed(0)}%
                </span>
                {controls.stopLossEnabled && sim.kpis.examRetentionDelta > 0.5 && (
                  <span className="rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[13px] font-medium text-[#30D158] tabular-nums">
                    +{sim.kpis.examRetentionDelta.toFixed(0)}%
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-[12.5px] text-[#6E6E73] tabular-nums">
                当前预测误差 ±{calibration.confidenceHalfWidth.toFixed(1)}%
              </div>
            </div>

            <div>
              <div className="text-[13px] text-[#86868B]">看书吸收效率</div>
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <span className="text-[36px] font-semibold leading-none tracking-tight text-[#F5F5F7] tabular-nums">
                  {smoothEfficiency.toFixed(0)}%
                </span>
              </div>
              <div className="mt-1.5 text-[12.5px] text-[#6E6E73]">
                {smoothEfficiency >= 78 ? '大部分复习都在清醒时段' : '深夜硬背拉低了整体吸收'}
              </div>
            </div>

            <div>
              <div className="text-[13px] text-[#86868B]">严重犯困低谷</div>
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <span
                  className={`text-[36px] font-semibold leading-none tracking-tight tabular-nums ${
                    smoothCrash > 1.2
                      ? 'text-[#FF453A]'
                      : smoothCrash > 0.3
                        ? 'text-[#FF9F0A]'
                        : 'text-[#30D158]'
                  }`}
                >
                  {smoothCrash <= 0.3 ? '全程稳' : `${smoothCrash.toFixed(1)} 小时`}
                </span>
              </div>
              <div className="mt-1.5 text-[12.5px] text-[#6E6E73]">
                {smoothCrash <= 0.3 ? '避开了熬夜反噬期' : '容易越背越困、记了就忘'}
              </div>
            </div>
          </div>

          {/* Wide Interactive Curve Stage */}
          <div className="py-7">
            <CoupledChart
              points={sim.points}
              baselinePoints={sim.baselinePoints}
              sleepWindows={sim.sleepWindows}
              studyWindows={sim.studyWindows}
              coffeeEvents={sim.coffeeEvents}
              cutoffHour={sim.cutoffHour}
              examHour={controls.examHour}
              stopLossEnabled={controls.stopLossEnabled}
              onDragCoffeeHour={handleDragCoffeeHour}
            />
          </div>

          {/* Spacious Horizontal Controls Bar */}
          <div className="border-t border-white/[0.08] pt-7">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {/* Control 1: Coffee Time */}
              <div>
                <div className="mb-3 flex items-center justify-between text-[14px]">
                  <span className="text-[#D2D2D7]">喝咖啡时间</span>
                  <span className="font-semibold text-white tabular-nums">
                    {controls.coffeeMg === 0 ? '未喝咖啡' : formatHourClock(controls.coffeeHour)}
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={23.5}
                  step={0.5}
                  value={controls.coffeeHour}
                  disabled={controls.stopLossEnabled || controls.coffeeMg === 0}
                  onChange={(e) =>
                    setControls((prev) => ({
                      ...prev,
                      coffeeHour: parseFloat(e.target.value),
                    }))
                  }
                  className="apple-slider"
                />
                <div className="mt-2 flex justify-between text-[11.5px] text-[#6E6E73] tabular-nums">
                  <span>早上 8:00</span>
                  <span>建议 {formatHourClock(sim.cutoffHour)} 前</span>
                  <span>23:30</span>
                </div>
              </div>

              {/* Control 2: Coffee Strength */}
              <div>
                <div className="mb-3 flex items-center justify-between text-[14px]">
                  <span className="text-[#D2D2D7]">咖啡浓淡</span>
                  <span className="text-[13px] text-[#86868B] tabular-nums">
                    {controls.coffeeMg === 0 ? '0 mg' : `${controls.coffeeMg} mg`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: '不喝', mg: 0 },
                    { label: '一杯美式', mg: 120 },
                    { label: '双份浓萃', mg: 200 },
                  ].map((item) => {
                    const active = controls.coffeeMg === item.mg && !controls.stopLossEnabled;
                    return (
                      <button
                        key={item.mg}
                        type="button"
                        disabled={controls.stopLossEnabled}
                        onClick={() =>
                          setControls((prev) => ({ ...prev, coffeeMg: item.mg }))
                        }
                        className={`cursor-pointer rounded-full py-2 text-[13px] font-medium transition-all active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
                          active
                            ? 'bg-[#F5F5F7] text-black'
                            : 'bg-[#1D1D1F] text-[#A1A1A6] hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Control 3: Sleep Hours */}
              <div>
                <div className="mb-3 flex items-center justify-between text-[14px]">
                  <span className="text-[#D2D2D7]">每晚睡多久</span>
                  <span className="font-semibold text-white tabular-nums">
                    {controls.sleepHours.toFixed(1)} 小时
                  </span>
                </div>
                <input
                  type="range"
                  min={4.0}
                  max={8.5}
                  step={0.5}
                  value={controls.sleepHours}
                  disabled={controls.stopLossEnabled}
                  onChange={(e) =>
                    setControls((prev) => ({
                      ...prev,
                      sleepHours: parseFloat(e.target.value),
                    }))
                  }
                  className="apple-slider"
                />
                <div className="mt-2 flex justify-between text-[11.5px] text-[#6E6E73]">
                  <span>4 小时熬夜</span>
                  <span>6.5 小时</span>
                  <span>8.5 小时睡饱</span>
                </div>
              </div>
            </div>

            {/* Bottom Verdict + One-Click Action Pill */}
            <div className="mt-7 flex flex-col items-start justify-between gap-5 rounded-2xl bg-[#1D1D1F] p-5 md:flex-row md:items-center">
              <div className="flex items-start gap-3">
                <span
                  className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: verdictDot }}
                />
                <div>
                  <div className="text-[15px] font-medium text-[#F5F5F7]">
                    {sim.verdict.headline}
                  </div>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-[#A1A1A6]">
                    {sim.verdict.detail}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleStopLoss}
                className={`shrink-0 px-6 py-3 text-[14px] ${
                  controls.stopLossEnabled ? 'btn-glass' : 'btn-primary'
                }`}
              >
                {controls.stopLossEnabled ? '还原熬夜方案对比' : '帮我重排作息，别白熬夜'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 3: 3-Step Personalization Bento */}
      <section id="calibrate" className="mx-auto max-w-[1060px] px-5 pb-24 sm:px-8 sm:pb-32">
        <div className="mb-12 text-center">
          <h2 className="text-[28px] font-semibold tracking-[-0.025em] text-[#F5F5F7] sm:text-[40px]">
            越用，越懂你的身体节奏
          </h2>
          <p className="mx-auto mt-3 max-w-[580px] text-[15px] text-[#A1A1A6] sm:text-[17px]">
            每个人的生物钟和咖啡耐受度都不一样。下面三件小事，点一点就能看到上方预测误差从 ±14% 缩窄到 ±3% 以内。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* Bento 1: 30s Quiz */}
          <div className="flex flex-col justify-between rounded-[24px] border border-white/[0.08] bg-[#141416] p-7">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-[20px] font-semibold tracking-tight text-[#F5F5F7]">
                  30 秒摸清作息
                </h3>
                {calibration.coldStartDone && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[12px] font-medium text-[#30D158]">
                    <Check className="h-3.5 w-3.5" />
                    已测
                  </span>
                )}
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-[#A1A1A6]">
                看看你是早睡早起还是夜猫子、下午喝咖啡会不会失眠，立刻定制你的专属起点。
              </p>
              <div className="mt-5 text-[13px] text-[#86868B]">
                当前画像：<span className="text-[#F5F5F7]">{calibration.chronotypeLabel}</span>
              </div>
            </div>

            <div className="mt-7">
              <button
                type="button"
                onClick={() => setColdStartOpen(true)}
                className="btn-white w-full py-2.5 text-[14px]"
              >
                {calibration.coldStartDone ? '重新做一次测试' : '开始 30 秒测试'}
              </button>
            </div>
          </div>

          {/* Bento 2: Wearable Local Import */}
          <div className="flex flex-col justify-between rounded-[24px] border border-white/[0.08] bg-[#141416] p-7">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-[20px] font-semibold tracking-tight text-[#F5F5F7]">
                  读取手表睡眠
                </h3>
                {calibration.wearable && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[12px] font-medium text-[#30D158]">
                    <Check className="h-3.5 w-3.5" />
                    已同步
                  </span>
                )}
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-[#A1A1A6]">
                支持读取 Apple Watch 或华为手表导出的睡眠记录，全程只在你的浏览器里计算，隐私数据不上传。
              </p>

              {calibration.wearable && (
                <div className="mt-4 text-[13px] text-[#D2D2D7] tabular-nums">
                  已导入 {calibration.wearable.source} · {calibration.wearable.nights} 晚（深睡占 {calibration.wearable.deepRatioPct}%）
                </div>
              )}
            </div>

            <div className="mt-7 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleImportWearable('apple')}
                className={`w-full py-2.5 text-[13.5px] ${
                  calibration.wearable?.source === 'Apple Watch' ? 'btn-primary' : 'btn-glass'
                }`}
              >
                导入 Apple Watch 样本
              </button>
              <button
                type="button"
                onClick={() => handleImportWearable('huawei')}
                className={`w-full py-2.5 text-[13.5px] ${
                  calibration.wearable?.source === '华为手表' ? 'btn-primary' : 'btn-glass'
                }`}
              >
                导入华为手表样本
              </button>
            </div>
          </div>

          {/* Bento 3: 2-Second Feeling Check-In */}
          <div className="flex flex-col justify-between rounded-[24px] border border-white/[0.08] bg-[#141416] p-7">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-[20px] font-semibold tracking-tight text-[#F5F5F7]">
                  2 秒点一下困不困
                </h3>
                <span className="text-[12.5px] text-[#2997FF] tabular-nums">
                  误差 ±{calibration.confidenceHalfWidth.toFixed(1)}%
                </span>
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-[#A1A1A6]">
                随手点一下此刻的真实感受，模型会不断自我微调，越用越贴合你的真实体感。
              </p>

              <div className="mt-5 flex flex-wrap gap-1.5">
                {FEELING_LEVELS.map((f, idx) => {
                  const active = selectedFeelingIdx === idx;
                  return (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => setSelectedFeelingIdx(idx)}
                      className={`cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all active:scale-[0.96] ${
                        active
                          ? 'bg-[#2997FF] text-white'
                          : 'bg-[#1D1D1F] text-[#A1A1A6] hover:bg-white/[0.12] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 text-[12.5px] text-[#86868B]">
                {FEELING_LEVELS[selectedFeelingIdx].hint}
              </div>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={handleFeelingCheckIn}
                className="btn-primary w-full py-2.5 text-[14px]"
              >
                记录此刻状态{calibration.checkIns.length > 0 ? `（已记录 ${calibration.checkIns.length} 次）` : ''}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 4: 1,000-Subject Proof */}
      <section id="proof" className="mx-auto max-w-[1060px] px-5 pb-20 sm:px-8 sm:pb-28">
        <div className="rounded-[28px] border border-white/[0.08] bg-[#141416] p-7 sm:p-11">
          <div className="mx-auto max-w-[660px] text-center">
            <h2 className="text-[26px] font-semibold tracking-[-0.025em] text-[#F5F5F7] sm:text-[36px]">
              同样的复习时间，少熬夜反而考得更好
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1A6]">
              我们在 1,000 组高压备考模拟中做过对照：同样投入 10 小时复习，把睡眠和咖啡安排顺了，考前记住的内容平均高出近 20%。
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 items-end gap-10 lg:grid-cols-12">
            {/* Key Contrast Numbers */}
            <div className="space-y-6 lg:col-span-4">
              <div>
                <div className="text-[13px] text-[#86868B]">按节律重排 · 平均考前记住</div>
                <div className="mt-1 text-[40px] font-semibold leading-none tracking-tight text-[#30D158] tabular-nums">
                  {BENCHMARK_MOCK_DATA.neuropaceRetention}%
                </div>
              </div>
              <div>
                <div className="text-[13px] text-[#86868B]">传统熬夜硬扛 · 平均考前记住</div>
                <div className="mt-1 text-[32px] font-semibold leading-none tracking-tight text-[#86868B] tabular-nums">
                  {BENCHMARK_MOCK_DATA.baselineRetention}%
                </div>
              </div>
              <div className="border-t border-white/[0.08] pt-4 text-[13.5px] leading-relaxed text-[#A1A1A6]">
                熬夜组有 <span className="text-white tabular-nums">{BENCHMARK_MOCK_DATA.baselineCrashRate}%</span> 的人在考前出现明显犯困崩盘；重排作息后降到了 <span className="text-[#30D158] tabular-nums">{BENCHMARK_MOCK_DATA.neuropaceCrashRate}%</span>。
              </div>
            </div>

            {/* Clean Distribution Bars */}
            <div className="lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#A1A1A6]">
                <span>1,000 组模拟考前记忆保留分布</span>
                <div className="flex items-center gap-5">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
                    传统熬夜
                  </span>
                  <span className="inline-flex items-center gap-2 text-[#30D158]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#30D158]" />
                    NeuroPace 重排
                  </span>
                </div>
              </div>

              <div className="grid h-[196px] grid-cols-10 items-end gap-2 pt-2">
                {BENCHMARK_MOCK_DATA.bins.map((bin) => (
                  <div key={bin.label} className="flex h-full flex-col items-center gap-2">
                    <div className="flex min-h-0 w-full flex-1 items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t-full bg-white/22 sm:w-3"
                        style={{ height: `${Math.max(3, (bin.baseline / maxBin) * 100)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t-full bg-[#30D158] sm:w-3"
                        style={{ height: `${Math.max(3, (bin.neuropace / maxBin) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-[#6E6E73] tabular-nums">{bin.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Optional Expandable Science Note (Hidden by default so ordinary users aren't overwhelmed) */}
          <div className="mt-10 border-t border-white/[0.08] pt-6 text-center">
            <button
              type="button"
              onClick={() => setScienceOpen((v) => !v)}
              className="group inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-medium text-[#2997FF] transition-colors hover:text-[#5AC8FA]"
            >
              <span>想了解背后的科学模型？{scienceOpen ? '收起原理说明' : '查看背后原理'}</span>
              {scienceOpen ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              )}
            </button>

            {scienceOpen && (
              <div className="mx-auto mt-5 grid max-w-[820px] grid-cols-1 gap-4 text-left text-[13.5px] leading-relaxed text-[#A1A1A6] sm:grid-cols-3">
                <div className="rounded-2xl bg-[#1D1D1F] p-4">
                  <div className="font-medium text-[#F5F5F7]">睡眠双过程模型</div>
                  <p className="mt-1.5">
                    结合 Borbély 稳态睡眠压与昼夜节律振荡，估算你在一天中不同时刻的清醒度与恢复速率。
                  </p>
                </div>
                <div className="rounded-2xl bg-[#1D1D1F] p-4">
                  <div className="font-medium text-[#F5F5F7]">咖啡因代谢与睡眠耦合</div>
                  <p className="mt-1.5">
                    按个体半衰期计算血浆残留，过晚摄入会抑制深睡恢复并在次日产生疲劳反噬。
                  </p>
                </div>
                <div className="rounded-2xl bg-[#1D1D1F] p-4">
                  <div className="font-medium text-[#F5F5F7]">FSRS 遗忘与在线校准</div>
                  <p className="mt-1.5">
                    将复习时的清醒度直接耦合进记忆稳定性，再通过问卷、穿戴记录和体感打卡持续收窄误差。
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Minimal Footer */}
      <footer className="border-t border-white/[0.08] py-8 text-center text-[12.5px] text-[#6E6E73]">
        NeuroPace 智律算力台 · 当前为第 1 步交互原型（Mock 演示数据，下一步将接入真实仿真引擎）
      </footer>

      <ColdStartModal
        open={coldStartOpen}
        onClose={() => setColdStartOpen(false)}
        onApply={handleApplyColdStart}
      />
    </div>
  );
}
