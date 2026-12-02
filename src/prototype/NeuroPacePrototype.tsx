import { BarChart3, Clock, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CircadianDial } from './CircadianDial';
import { ColdStartModal, type ColdStartResultMock } from './ColdStartModal';
import { CoupledChart } from './CoupledChart';
import { HardwareFader } from './HardwareFader';
import { OnboardingExperience, type OnboardingResult } from './OnboardingExperience';
import { useDeviceMode } from './useDeviceMode';
import {
  BENCHMARK_MOCK_DATA,
  CHRONOTYPE_PRESETS,
  COFFEE_PRESETS,
  COGNITIVE_TASKS,
  type CalibrationMockState,
  type ChronotypePreset,
  type CoffeeTypeId,
  type CognitiveTaskBlock,
  DAY_NAMES,
  DAY_TABS,
  FEELING_LEVELS,
  METABOLISM_PRESETS,
  type MetabolismPreset,
  PERSONALIZED_CALIBRATION,
  type ScenarioId,
  type ScheduleState,
  type TimelinePointMock,
  applyRealColdStart,
  applyRealFeelingCheckIn,
  applyRealWearableImport,
  buildDynamicSimulation,
  cloneSchedule,
  createBaselineSchedule,
  createOptimizedSchedule,
  formatBedClock,
  formatDayClock,
  formatHourClock,
  getChronotypePreset,
  getMetabolismPreset,
  getRealBenchmarkData,
  loadPersistedCalibration,
  resetPersistedCalibration,
} from './mockData';
import { useSmoothNumber } from './useSmoothValue';

const SCENARIOS: Array<{ id: ScenarioId; label: string }> = [
  { id: 'current', label: '当前作息' },
  { id: 'optimized', label: '优化建议' },
  { id: 'personal', label: '我的专属节律' },
];

function shortAdvice(hp: TimelinePointMock): string {
  if (hp.isSleeping) return hp.caffeineMg > 35 ? '深睡受咖啡影响' : '深度睡眠恢复中';
  if (hp.isCrash) return '较易犯困 · 建议休息';
  const hod = hp.t % 24;
  if (hp.alertness >= 76) return '精力高峰 · 适合攻坚';
  if (hod >= 13 && hod <= 16 && hp.alertness < 68) return '午后犯困 · 可小睡 20m';
  return '状态平稳 · 常规事务';
}

function CornerCrosshairs() {
  return (
    <>
      <span className="ch-mark top-1 left-1" aria-hidden="true" />
      <span className="ch-mark top-1 right-1" aria-hidden="true" />
      <span className="ch-mark bottom-1 left-1" aria-hidden="true" />
      <span className="ch-mark right-1 bottom-1" aria-hidden="true" />
    </>
  );
}

function MatrixRow({
  label,
  pct,
  color,
  warnHigh = false,
}: {
  label: string;
  pct: number;
  color: string;
  warnHigh?: boolean;
}) {
  const lit = Math.round(Math.max(0, Math.min(100, pct)) / 5);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-[#6E6C66]">{label}</span>
        <strong className="text-[11.5px] tabular-nums" style={{ color }}>
          {Math.round(pct)}%
        </strong>
      </div>
      <div className="grid h-[9px] grid-cols-20 gap-[2.5px]">
        {Array.from({ length: 20 }).map((_, i) => {
          let bg = '#ECEAE3';
          if (i < lit) bg = warnHigh && i >= 14 ? '#FF4D00' : color;
          return (
            <span
              key={i}
              className="rounded-[1.5px] transition-colors duration-140"
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function NeuroPacePrototype() {
  const { isMobile } = useDeviceMode();
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return globalThis.localStorage?.getItem('neuropace_onboarded_v1') !== '1';
    } catch {
      return true;
    }
  });

  // Single Source of Truth: active schedule drives chart, dial, telemetry strip, and per-day deck 100% identically.
  const [scenario, setScenario] = useState<ScenarioId>('current');
  const [schedule, setSchedule] = useState<ScheduleState>(() => createBaselineSchedule());
  const [savedBaseline, setSavedBaseline] = useState<ScheduleState | null>(null);
  const [calibration, setCalibration] = useState<CalibrationMockState>(() =>
    loadPersistedCalibration()
  );

  const [selectedDay, setSelectedDay] = useState<0 | 1 | 2>(0);
  const [selectedCoffeeId, setSelectedCoffeeId] = useState<string | null>('c-d1-1');
  const [showAddMenu, setShowAddMenu] = useState(false);

  const [coldStartOpen, setColdStartOpen] = useState(false);
  const [calibrateOpen, setCalibrateOpen] = useState(false);
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [selectedFeelIdx, setSelectedFeelIdx] = useState(2);

  const [hoverPoint, setHoverPoint] = useState<TimelinePointMock | null>(null);
  const [hoverRange, setHoverRange] = useState<[number, number] | null>(null);
  const [hoveredTask, setHoveredTask] = useState<{
    task: CognitiveTaskBlock;
    start: number;
    end: number;
    centerPct: number;
  } | null>(null);
  const [lockedTaskId, setLockedTaskId] = useState<string | null>(null);

  const sim = useMemo(
    () => buildDynamicSimulation(schedule, calibration, savedBaseline),
    [schedule, calibration, savedBaseline]
  );

  const smoothEnergy = useSmoothNumber(sim.kpis.keyMomentEnergy);
  const smoothFocus = useSmoothNumber(sim.kpis.focusEfficiency);
  const smoothAcc = useSmoothNumber(sim.kpis.accuracyPct);
  const smoothBand = useSmoothNumber(calibration.confidenceHalfWidth);
  const smoothDeep = useSmoothNumber(sim.kpis.deepSleepRate);

  const activeChrono = getChronotypePreset(calibration.phi);
  const activeMetab = getMetabolismPreset(calibration.halfLife);

  const benchmarkData = useMemo(
    () => (benchmarkOpen ? getRealBenchmarkData() : BENCHMARK_MOCK_DATA),
    [benchmarkOpen]
  );

  const scenarioIdx = SCENARIOS.findIndex((s) => s.id === scenario);
  const maxBin = Math.max(...benchmarkData.bins.flatMap((b) => [b.baseline, b.neuropace]));

  const activeRange: [number, number] | null = useMemo(() => {
    if (hoverRange) return hoverRange;
    if (lockedTaskId) {
      const tk = COGNITIVE_TASKS.find((x) => x.id === lockedTaskId);
      if (tk) return schedule.taskMode === 'optimized' ? tk.opt : tk.cram;
    }
    return null;
  }, [hoverRange, lockedTaskId, schedule.taskMode]);

  const sparkCoords = useMemo(() => {
    const samples: number[] = [];
    for (let i = 0; i < sim.points.length; i += 6) {
      samples.push(Math.max(15, Math.min(98, (sim.points[i].alertness - 14) * 1.12)));
    }
    const w = 52;
    const h = 19;
    const p = 2;
    const coords = samples.map((v, i) => [
      p + (i / (samples.length - 1)) * (w - p * 2),
      h - p - ((v - 15) / 83) * (h - p * 2),
    ]);
    const lineD = coords
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`)
      .join(' ');
    const areaD = `${lineD} L ${(w - p).toFixed(1)} ${h} L ${p} ${h} Z`;
    return { lineD, areaD };
  }, [sim.points]);

  const caliperHalf = Math.max(4, Math.min(22, (smoothBand / 15) * 21));
  const ringR = 11.5;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0, Math.min(100, smoothDeep)) / 100);

  const activeMatrixPt = hoverPoint ?? sim.points[76];

  const dayCoffees = useMemo(
    () => sim.coffeeEvents.filter((c) => c.dayIndex === selectedDay),
    [sim.coffeeEvents, selectedDay]
  );

  const activeCoffee = useMemo(() => {
    if (dayCoffees.length === 0) return null;
    return dayCoffees.find((c) => c.id === selectedCoffeeId) ?? dayCoffees[0];
  }, [dayCoffees, selectedCoffeeId]);

  const activeNightIndex: 0 | 1 = selectedDay === 0 ? 0 : 1;
  const activeSleepNight = schedule.sleepNights[activeNightIndex];
  const activeDayCutoff = sim.cutoffHours[selectedDay];
  const dialSleepWindow = sim.sleepWindows[activeNightIndex];

  const isOptimizedView = scenario !== 'current' || savedBaseline !== null;

  const sleepRiskColor =
    !sim.tonightLateCoffee && !sim.tonightShortSleep ? '#1F7A5C' : '#FF4D00';
  const sleepRiskWord = sim.tonightLateCoffee
    ? '咖啡偏晚·影响深睡'
    : sim.tonightShortSleep
      ? '睡得偏少·明早易困'
      : '安心入睡';
  const sleepRiskSub = sim.tonightLateCoffee
    ? `残留 ${Math.round(sim.sleepWindows[0].residualCafMg)}mg`
    : `今晚 ${schedule.sleepNights[0].duration.toFixed(1)}h`;

  // === Handlers ===
  const handleSelectScenario = (next: ScenarioId) => {
    setShowAddMenu(false);
    setScenario(next);
    if (next === 'current') {
      const restored = savedBaseline ? cloneSchedule(savedBaseline) : createBaselineSchedule();
      setSchedule(restored);
      setSavedBaseline(null);
      const firstCup = restored.coffeeEvents.find((c) => c.dayIndex === selectedDay);
      setSelectedCoffeeId(firstCup?.id ?? null);
    } else if (next === 'optimized') {
      if (!savedBaseline) setSavedBaseline(cloneSchedule(schedule));
      const opt = createOptimizedSchedule(calibration);
      setSchedule(opt);
      const firstCup = opt.coffeeEvents.find((c) => c.dayIndex === selectedDay);
      setSelectedCoffeeId(firstCup?.id ?? null);
    } else {
      if (!savedBaseline) setSavedBaseline(cloneSchedule(schedule));
      const nextCal: CalibrationMockState = {
        ...PERSONALIZED_CALIBRATION,
        phi: calibration.phi,
        halfLife: calibration.halfLife,
        chronotypeLabel: activeChrono.label,
      };
      setCalibration(nextCal);
      const opt = createOptimizedSchedule(nextCal);
      setSchedule(opt);
      const firstCup = opt.coffeeEvents.find((c) => c.dayIndex === selectedDay);
      setSelectedCoffeeId(firstCup?.id ?? null);
    }
  };

  const handleToggleOptimizeCta = () => {
    handleSelectScenario(isOptimizedView ? 'current' : 'optimized');
  };

  const handleSwitchChronotype = (preset: ChronotypePreset) => {
    setCalibration((prev) => {
      const nextCal = { ...prev, phi: preset.phi, chronotypeLabel: preset.label };
      if (isOptimizedView) {
        setSchedule(createOptimizedSchedule(nextCal));
      }
      return nextCal;
    });
  };

  const handleSwitchMetabolism = (preset: MetabolismPreset) => {
    setCalibration((prev) => {
      const nextCal = { ...prev, halfLife: preset.halfLife };
      if (isOptimizedView) {
        setSchedule(createOptimizedSchedule(nextCal));
      }
      return nextCal;
    });
  };

  const handleSelectDay = (day: 0 | 1 | 2) => {
    setSelectedDay(day);
    setShowAddMenu(false);
    const first = schedule.coffeeEvents.find((c) => c.dayIndex === day);
    setSelectedCoffeeId(first?.id ?? null);
  };

  const handleSelectCoffeeFromChart = (id: string, dayIndex: 0 | 1 | 2) => {
    setSelectedDay(dayIndex);
    setSelectedCoffeeId(id);
    setShowAddMenu(false);
  };

  const handleUpdateSleep = (field: 'bedHour' | 'duration', val: number) => {
    setSchedule((prev) => {
      const nextNights: [typeof prev.sleepNights[0], typeof prev.sleepNights[1]] = [
        { ...prev.sleepNights[0] },
        { ...prev.sleepNights[1] },
      ];
      nextNights[activeNightIndex] = { ...nextNights[activeNightIndex], [field]: val };
      return { ...prev, sleepNights: nextNights };
    });
  };

  const handleDragOrEditCoffeeHour = (id: string, newHour: number) => {
    setSchedule((prev) => ({
      ...prev,
      coffeeEvents: prev.coffeeEvents.map((ev) => (ev.id === id ? { ...ev, hour: newHour } : ev)),
    }));
  };

  const handleChangeCoffeeType = (id: string, type: CoffeeTypeId) => {
    const preset = COFFEE_PRESETS.find((p) => p.type === type)!;
    setSchedule((prev) => ({
      ...prev,
      coffeeEvents: prev.coffeeEvents.map((ev) =>
        ev.id === id ? { ...ev, type: preset.type, doseMg: preset.doseMg } : ev
      ),
    }));
  };

  const handleAddCoffee = (type: CoffeeTypeId) => {
    const preset = COFFEE_PRESETS.find((p) => p.type === type)!;
    const existing = schedule.coffeeEvents.filter((c) => c.dayIndex === selectedDay);
    const suggestedHour =
      existing.length === 0 ? 10.0 : Math.min(22.0, Math.max(...existing.map((c) => c.hour)) + 3.5);
    const newId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setSchedule((prev) => ({
      ...prev,
      coffeeEvents: [
        ...prev.coffeeEvents,
        {
          id: newId,
          dayIndex: selectedDay,
          hour: Math.round(suggestedHour * 2) / 2,
          doseMg: preset.doseMg,
          type: preset.type,
        },
      ],
    }));
    setSelectedCoffeeId(newId);
    setShowAddMenu(false);
  };

  const handleRemoveCoffee = (id: string) => {
    setSchedule((prev) => {
      const remaining = prev.coffeeEvents.filter((ev) => ev.id !== id);
      if (selectedCoffeeId === id) {
        const nextSameDay = remaining.find((ev) => ev.dayIndex === selectedDay);
        setSelectedCoffeeId(nextSameDay?.id ?? null);
      }
      return { ...prev, coffeeEvents: remaining };
    });
  };

  const handleApplyColdStart = (res: ColdStartResultMock) => {
    setCalibration((prev) => applyRealColdStart(prev, schedule, res));
  };

  const handleImportWearable = (kind: 'apple' | 'huawei') => {
    setCalibration((prev) => applyRealWearableImport(prev, schedule, kind));
  };

  const handleFeelingCheckIn = () => {
    const chosen = FEELING_LEVELS[selectedFeelIdx];
    setCalibration((prev) => applyRealFeelingCheckIn(prev, schedule, chosen));
  };

  const markOnboarded = () => {
    try {
      globalThis.localStorage?.setItem('neuropace_onboarded_v1', '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleCompleteOnboarding = (res: OnboardingResult) => {
    markOnboarded();
    const base = createBaselineSchedule();
    base.sleepNights = [
      {
        id: 'n1',
        nightIndex: 0,
        label: '今晚 (D1→D2)',
        bedHour: res.bedHour,
        duration: res.goal === 'recovery' ? Math.max(5.0, res.sleepDuration - 1.5) : res.sleepDuration,
      },
      {
        id: 'n2',
        nightIndex: 1,
        label: '明晚 (D2→D3)',
        bedHour: res.bedHour,
        duration: res.sleepDuration,
      },
    ];
    const nextCal = applyRealColdStart(calibration, base, {
      phi: res.phi,
      halfLife: res.halfLife,
      chronotypeLabel: res.chronotypeLabel,
    });
    setCalibration(nextCal);
    if (res.goal === 'recovery') {
      setSavedBaseline(cloneSchedule(base));
      const opt = createOptimizedSchedule(nextCal);
      setSchedule(opt);
      setScenario('optimized');
      setSelectedCoffeeId(opt.coffeeEvents[0]?.id ?? null);
    } else {
      setSavedBaseline(null);
      setSchedule(base);
      setScenario('current');
      setSelectedCoffeeId(base.coffeeEvents[0]?.id ?? null);
    }
    setSelectedDay(0);
    setShowOnboarding(false);
    globalThis.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const handleSkipOnboarding = () => {
    markOnboarded();
    setShowOnboarding(false);
  };

  if (showOnboarding) {
    return (
      <OnboardingExperience
        initialPhi={calibration.phi}
        initialHalfLife={calibration.halfLife}
        onComplete={handleCompleteOnboarding}
        onSkip={handleSkipOnboarding}
      />
    );
  }

  return (
    <div className="min-h-screen pb-8 text-[#161615]">
      {/* Flush Swiss Topbar — 1 row on desktop, clean 2-row stack on mobile (< 640px) */}
      <header className="sticky top-0 z-30 w-full border-b border-[#E6E4DC] bg-[#FAF9F6]/94 backdrop-blur-md">
        <div className="mx-auto flex min-h-[46px] max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:h-[46px] sm:flex-nowrap sm:px-4 sm:py-0">
          <button
            type="button"
            title="重新打开初始化引导"
            onClick={() => setShowOnboarding(true)}
            className="flex shrink-0 cursor-pointer items-center gap-2 text-left transition hover:opacity-80"
          >
            <div className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] bg-[#161615]">
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                <path
                  d="M2 12C5 12 6 5.5 10 5.5C14 5.5 15 13.5 18 13.5"
                  stroke="#FAF9F6"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="15.5" cy="5.5" r="2.2" fill="#FF4D00" />
              </svg>
            </div>
            <span className="text-[14px] font-semibold tracking-tight text-[#161615]">
              NeuroPace
            </span>
            <span className="hidden h-3 w-px bg-[#DFDDD4] min-[1220px]:inline-block" />
            <span className="mono-tag hidden tabular-nums min-[1220px]:inline-block">
              SUBJECT · {activeChrono.label} / {activeMetab.label} · 拟合 {calibration.fitPct}%
            </span>
          </button>

          <div className="relative order-3 grid w-full shrink-0 grid-cols-3 rounded-[5px] border border-[#E2E0D8] bg-[#ECEAE3] p-[2px] sm:order-2 sm:w-auto">
            <div
              className="pointer-events-none absolute top-[2px] bottom-[2px] left-[2px] w-[calc((100%-4px)/3)] rounded-[3.5px] bg-[#161615] transition-transform duration-320"
              style={{
                transform: `translateX(${scenarioIdx * 100}%)`,
                transitionTimingFunction: 'cubic-bezier(0.34, 1.24, 0.64, 1)',
              }}
            />
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectScenario(s.id)}
                className={`relative z-10 h-[28px] cursor-pointer rounded-[3.5px] px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors sm:h-[25px] sm:px-3 ${
                  scenario === s.id ? 'text-[#FAF9F6]' : 'text-[#6E6C66] hover:text-[#161615]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="order-2 flex shrink-0 items-center gap-0.5 sm:order-3 sm:gap-1">
            <button
              type="button"
              onClick={() => setColdStartOpen(true)}
              className="inline-flex h-[28px] cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-1.5 text-[11px] font-medium whitespace-nowrap text-[#585650] transition hover:border-[#E2E0D8] hover:bg-[#F2F1EC] hover:text-[#161615] sm:px-2 sm:text-[11.5px]"
            >
              <Clock className="h-3 w-3" />
              <span>作息测评</span>
            </button>
            <button
              type="button"
              onClick={() => setCalibrateOpen(true)}
              className="inline-flex h-[28px] cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-1.5 text-[11px] font-medium whitespace-nowrap text-[#585650] transition hover:border-[#E2E0D8] hover:bg-[#F2F1EC] hover:text-[#161615] sm:px-2 sm:text-[11.5px]"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span className="hidden min-[400px]:inline">记一笔状态</span>
              <span className="min-[400px]:hidden">记状态</span>
              <span className="rounded-[3px] bg-[#254EDB]/10 px-1 py-0.5 text-[9.5px] font-semibold text-[#254EDB] tabular-nums">
                {calibration.stage}/3
              </span>
            </button>
            <button
              type="button"
              onClick={() => setBenchmarkOpen(true)}
              className="inline-flex h-[28px] cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-1.5 text-[11px] font-medium whitespace-nowrap text-[#585650] transition hover:border-[#E2E0D8] hover:bg-[#F2F1EC] hover:text-[#161615] sm:px-2 sm:text-[11.5px]"
            >
              <BarChart3 className="h-3 w-3" />
              <span className="hidden sm:inline">效果对比</span>
            </button>
          </div>
        </div>
      </header>

      {/* Asymmetric 66% / 34% Cockpit (UA-aware: single column on mobile UA, 66/34 on desktop >= 960px) */}
      <main
        className={`mx-auto grid max-w-[1440px] items-start gap-3.5 pb-6 ${
          isMobile
            ? 'grid-cols-1 px-3 pt-3'
            : 'grid-cols-1 px-4 pt-3.5 min-[960px]:grid-cols-[minmax(0,66fr)_minmax(276px,34fr)]'
        }`}
      >
        {/* LEFT 66% — De-noised Main Stage */}
        <section className="relative flex flex-col rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6]">
          <CornerCrosshairs />

          {/* Layer 1: Clean 4-Col Telemetry Strip */}
          <div className="grid grid-cols-2 rounded-t-[6px] border-b border-[#EAE8E0] bg-[#FAF9F6] min-[640px]:grid-cols-4">
            <div className="flex min-w-0 flex-col justify-between gap-1.5 border-r border-b border-[#EAE8E0] px-3.5 py-2.5 min-[640px]:border-b-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-medium whitespace-nowrap text-[#78756E]">
                  重要时刻精力
                </span>
                {sim.kpis.keyMomentEnergyDelta > 0.4 && (
                  <span className="rounded-[3px] bg-[#1F7A5C]/10 px-1 py-0.5 text-[9.5px] font-semibold text-[#1F7A5C] tabular-nums">
                    +{sim.kpis.keyMomentEnergyDelta.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="flex min-h-[26px] items-baseline justify-between gap-1.5">
                <div className="text-[21px] font-medium leading-none tracking-[-0.03em] text-[#161615] tabular-nums">
                  {smoothEnergy.toFixed(1)}
                  <span className="ml-0.5 text-[11px] font-normal text-[#8C8980]">%</span>
                </div>
                <span className="truncate text-[9.5px] text-[#9A978E] tabular-nums">
                  后天 12:00
                </span>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 border-b border-[#EAE8E0] px-3.5 py-2.5 min-[640px]:border-r min-[640px]:border-b-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-medium whitespace-nowrap text-[#78756E]">
                  高效专注度
                </span>
                {sim.kpis.focusEfficiencyDelta > 0.4 && (
                  <span className="rounded-[3px] bg-[#1F7A5C]/10 px-1 py-0.5 text-[9.5px] font-semibold text-[#1F7A5C] tabular-nums">
                    +{sim.kpis.focusEfficiencyDelta.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="flex min-h-[26px] items-center justify-between gap-1.5">
                <div className="text-[21px] font-medium leading-none tracking-[-0.03em] text-[#161615] tabular-nums">
                  {smoothFocus.toFixed(1)}
                  <span className="ml-0.5 text-[11px] font-normal text-[#8C8980]">%</span>
                </div>
                <svg width="52" height="19" viewBox="0 0 52 19" className="shrink-0" aria-hidden="true">
                  <defs>
                    <linearGradient id="np-sp-cobalt" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#254EDB" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="#254EDB" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={sparkCoords.areaD} fill="url(#np-sp-cobalt)" />
                  <path
                    d={sparkCoords.lineD}
                    fill="none"
                    stroke="#254EDB"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 border-r border-[#EAE8E0] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-medium whitespace-nowrap text-[#78756E]">
                  预测准确度
                </span>
                <span className="truncate text-[9.5px] text-[#254EDB] tabular-nums">
                  已学习 {calibration.memoryDays} 天 · ±{smoothBand.toFixed(1)}%
                </span>
              </div>
              <div className="flex min-h-[26px] items-center justify-between gap-1.5">
                <div className="text-[21px] font-medium leading-none tracking-[-0.03em] text-[#161615] tabular-nums">
                  {smoothAcc.toFixed(1)}
                  <span className="ml-0.5 text-[11px] font-normal text-[#8C8980]">%</span>
                </div>
                <svg width="50" height="18" viewBox="0 0 50 18" className="shrink-0" aria-hidden="true">
                  <line x1="2" y1="9" x2="48" y2="9" stroke="#D8D5CC" strokeWidth="1" />
                  <rect
                    x={25 - caliperHalf}
                    y="5.5"
                    width={caliperHalf * 2}
                    height="7"
                    rx="1.5"
                    fill="rgba(37,78,219,0.12)"
                  />
                  <line
                    x1={25 - caliperHalf}
                    y1="2.5"
                    x2={25 - caliperHalf}
                    y2="15.5"
                    stroke="#254EDB"
                    strokeWidth="1.4"
                  />
                  <line
                    x1={25 + caliperHalf}
                    y1="2.5"
                    x2={25 + caliperHalf}
                    y2="15.5"
                    stroke="#254EDB"
                    strokeWidth="1.4"
                  />
                  <circle cx="25" cy="9" r="1.8" fill="#161615" />
                </svg>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-medium whitespace-nowrap text-[#78756E]">
                  今晚睡眠影响
                </span>
                <span className="text-[9.5px] whitespace-nowrap text-[#9A978E]">深睡恢复</span>
              </div>
              <div className="flex min-h-[26px] items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-[7px] w-[7px] shrink-0 rounded-full"
                    style={{ backgroundColor: sleepRiskColor }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[11.5px] font-semibold leading-tight text-[#161615]">
                      {sleepRiskWord}
                    </div>
                    <div className="truncate text-[9.5px] text-[#9A978E] tabular-nums">
                      {sleepRiskSub}
                    </div>
                  </div>
                </div>
                <svg width="28" height="28" viewBox="0 0 30 30" className="shrink-0" aria-hidden="true">
                  <circle cx="15" cy="15" r={ringR} fill="none" stroke="#E8E6DE" strokeWidth="2.1" />
                  <circle
                    cx="15"
                    cy="15"
                    r={ringR}
                    fill="none"
                    stroke={smoothDeep < 72 ? '#FF4D00' : '#1F7A5C'}
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeDasharray={ringC}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 15 15)"
                  />
                  <text
                    x="15"
                    y="18"
                    textAnchor="middle"
                    fill="#161615"
                    fontSize="7.8"
                    fontWeight="600"
                    className="tabular-nums"
                  >
                    {Math.round(smoothDeep)}%
                  </text>
                </svg>
              </div>
            </div>
          </div>

          {/* Layer 2: 72-Hour Dual-Line Oscilloscope (Population Mean vs. My Personalized Fit) */}
          <div className="border-b border-[#EAE8E0] bg-[#FDFCFA] px-4 pt-3 pb-1.5">
            <div className="mb-1.5 flex min-h-[22px] flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h1 className="text-[12.5px] font-semibold text-[#161615]">
                  未来 72 小时精力与状态预测
                </h1>
                <span className="mono-tag">OSC.72H</span>
              </div>

              {hoverPoint ? (
                <div className="inline-flex h-[22px] items-center gap-2 rounded-[4px] border border-[#E2E0D8] bg-[#FAF9F6] px-2 text-[10.5px] whitespace-nowrap text-[#585650] tabular-nums">
                  <strong className="font-semibold text-[#161615]">
                    {formatDayClock(hoverPoint.t)}
                  </strong>
                  <span className="h-[10px] w-px bg-[#E5E3DB]" />
                  <span>
                    我的精力 <strong className="text-[#254EDB]">{hoverPoint.alertness.toFixed(1)}</strong>
                  </span>
                  <span>
                    专注 <strong className="text-[#1F7A5C]">{hoverPoint.focus.toFixed(1)}%</strong>
                  </span>
                  <span>
                    咖啡 <strong className="text-[#FF4D00]">{Math.round(hoverPoint.caffeineMg)}mg</strong>
                  </span>
                  <span className="h-[10px] w-px bg-[#E5E3DB]" />
                  <span className="text-[#78756E]">{shortAdvice(hoverPoint)}</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#78756E]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[2px] w-2.5 bg-[#254EDB]" />
                    我的专属曲线
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 border-t-[1.5px] border-dashed border-[#B5B2A8]" />
                    群体均值
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[2px] w-2.5 bg-[#1F7A5C]" />
                    专注力
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[2px] w-2.5 bg-[#FF4D00]" />
                    咖啡残留
                  </span>
                </div>
              )}
            </div>

            <CoupledChart
              points={sim.points}
              populationPoints={sim.populationPoints}
              sleepWindows={sim.sleepWindows}
              coffeeEvents={sim.coffeeEvents}
              cutoffHours={sim.cutoffHours}
              keyHour={schedule.keyHour}
              keyMomentEnergy={sim.kpis.keyMomentEnergy}
              selectedDay={selectedDay}
              selectedCoffeeId={activeCoffee?.id ?? null}
              highlightRange={activeRange}
              onHoverPoint={setHoverPoint}
              onSelectDay={handleSelectDay}
              onSelectCoffee={handleSelectCoffeeFromChart}
              onDragCoffeeHour={handleDragOrEditCoffeeHour}
            />
          </div>

          {/* Layer 3: 3-Row Staggered Gantt Track */}
          <div className="border-b border-[#EAE8E0] bg-[#F7F6F2] px-4 py-2.5 pb-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#161615]">
                <span>重点事项排程建议</span>
                <span className="mono-tag">SCHED.72H</span>
              </div>
              <span
                className="text-[10.5px] font-medium"
                style={{ color: schedule.taskMode === 'optimized' ? '#1F7A5C' : '#FF4D00' }}
              >
                {schedule.taskMode === 'optimized'
                  ? '已对齐至你的清醒高峰'
                  : '3 项重点落在深夜或低谷段'}
              </span>
            </div>

            <div className="overflow-x-auto pb-1 sm:overflow-visible sm:pb-0">
              <div className="relative min-w-[540px] pr-[2.08%] pl-[4.38%] sm:min-w-0">
              {hoveredTask && (
                <div
                  className="pointer-events-none absolute bottom-[calc(100%+6px)] z-25 -translate-x-1/2 rounded-[5px] bg-[#161615] px-2.5 py-2 text-[11px] whitespace-nowrap text-[#FAF9F6] shadow-[0_8px_24px_rgba(22,22,21,0.22)]"
                  style={{ left: `${hoveredTask.centerPct}%` }}
                >
                  <div className="font-semibold">{hoveredTask.task.full}</div>
                  <div className="mt-0.5 text-[#C8C5BA] tabular-nums">
                    {formatDayClock(hoveredTask.start)} – {formatHourClock(hoveredTask.end)} (
                    {(hoveredTask.end - hoveredTask.start).toFixed(1)}h) ·{' '}
                    <span
                      style={{
                        color:
                          schedule.taskMode !== 'optimized' && hoveredTask.task.loss
                            ? '#FF7A45'
                            : '#6EE7B7',
                      }}
                    >
                      {schedule.taskMode !== 'optimized' && hoveredTask.task.loss
                        ? hoveredTask.task.risk
                        : `高峰期提效 ${hoveredTask.task.fullGain}`}
                    </span>
                  </div>
                </div>
              )}

              <div className="relative h-[82px] overflow-visible rounded-[4px] border border-[#E6E4DC] bg-[#F1F0EA]">
                <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-[#161615]/8" />
                <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-[#161615]/8" />
                <div className="pointer-events-none absolute right-0 left-0 top-[27px] h-px bg-[#161615]/4" />
                <div className="pointer-events-none absolute right-0 left-0 top-[54px] h-px bg-[#161615]/4" />

                {COGNITIVE_TASKS.map((tk) => {
                  const [s, e] = schedule.taskMode === 'optimized' ? tk.opt : tk.cram;
                  const dur = e - s;
                  const leftPct = (s / 72) * 100;
                  const widthPct = Math.max(2.6, (dur / 72) * 100);
                  const isLoss = schedule.taskMode !== 'optimized' && tk.loss;
                  const isSel = lockedTaskId === tk.id;
                  const placeLabelLeft = e > 54;
                  const laneTop = tk.lane * 27 + 4;
                  const barColor = isLoss
                    ? '#FF4D00'
                    : tk.kind === 'moss'
                      ? '#1F7A5C'
                      : '#254EDB';

                  return (
                    <div key={tk.id}>
                      <button
                        type="button"
                        aria-label={`${tk.short} ${dur}h`}
                        onMouseEnter={() => {
                          setHoverRange([s, e]);
                          setHoveredTask({
                            task: tk,
                            start: s,
                            end: e,
                            centerPct: Math.max(18, Math.min(82, leftPct + widthPct / 2)),
                          });
                        }}
                        onMouseLeave={() => {
                          setHoverRange(null);
                          setHoveredTask(null);
                        }}
                        onClick={() => setLockedTaskId((prev) => (prev === tk.id ? null : tk.id))}
                        style={{
                          left: `${leftPct.toFixed(2)}%`,
                          width: `${widthPct.toFixed(2)}%`,
                          top: laneTop + 5,
                          backgroundColor: barColor,
                          opacity: isSel ? 1 : 0.88,
                          transition:
                            'left 480ms cubic-bezier(0.22, 1, 0.36, 1), width 400ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                        className={`absolute h-[9px] cursor-pointer rounded-[2.5px] ${
                          isSel ? 'ring-2 ring-[#161615]/28' : 'hover:opacity-100'
                        }`}
                      />

                      <button
                        type="button"
                        onMouseEnter={() => {
                          setHoverRange([s, e]);
                          setHoveredTask({
                            task: tk,
                            start: s,
                            end: e,
                            centerPct: Math.max(18, Math.min(82, leftPct + widthPct / 2)),
                          });
                        }}
                        onMouseLeave={() => {
                          setHoverRange(null);
                          setHoveredTask(null);
                        }}
                        onClick={() => setLockedTaskId((prev) => (prev === tk.id ? null : tk.id))}
                        style={
                          placeLabelLeft
                            ? {
                                right: `calc(${(100 - leftPct).toFixed(2)}% + 5px)`,
                                top: laneTop,
                                transition: 'right 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                            : {
                                left: `calc(${(leftPct + widthPct).toFixed(2)}% + 5px)`,
                                top: laneTop,
                                transition: 'left 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                        }
                        className={`absolute z-10 inline-flex h-[19px] cursor-pointer items-center gap-1 rounded-[3px] px-1 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                          isSel
                            ? 'bg-[#161615] text-[#FAF9F6]'
                            : 'text-[#161615] hover:bg-[#FAF9F6]/90'
                        }`}
                      >
                        <span>
                          {tk.short} {Number.isInteger(dur) ? `${dur}h` : `${dur.toFixed(1)}h`}
                        </span>
                        <span
                          className="rounded-[2.5px] px-1 text-[9.5px] font-semibold tabular-nums"
                          style={{
                            backgroundColor: isSel
                              ? 'rgba(255,255,255,0.16)'
                              : isLoss
                                ? 'rgba(255,77,0,0.12)'
                                : 'rgba(31,122,92,0.12)',
                            color: isSel ? '#FAF9F6' : isLoss ? '#CC3D00' : '#1F7A5C',
                          }}
                        >
                          {isLoss ? '偏困' : tk.gain}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
              </div>
            </div>
          </div>

          {/* Layer 4: Minimalist Per-Day Control Deck with Dieter Rams Precision Faders */}
          <div className="flex flex-col gap-3.5 rounded-b-[6px] bg-[#FAF9F6] px-4 pt-3.5 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-[5px] bg-[#EFECE5] p-[2px]">
                {DAY_TABS.map((d) => {
                  const active = selectedDay === d.idx;
                  const cupCount = schedule.coffeeEvents.filter((c) => c.dayIndex === d.idx).length;
                  return (
                    <button
                      key={d.idx}
                      type="button"
                      onClick={() => handleSelectDay(d.idx)}
                      className={`inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[3.5px] px-2.5 text-[11px] font-medium whitespace-nowrap transition ${
                        active
                          ? 'bg-[#161615] text-[#FAF9F6]'
                          : 'text-[#6E6C66] hover:text-[#161615]'
                      }`}
                    >
                      <span>{d.label}</span>
                      <span
                        className={`text-[9.5px] tabular-nums ${
                          active ? 'text-[#FAF9F6]/70' : 'text-[#9A978E]'
                        }`}
                      >
                        {cupCount}杯
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleToggleOptimizeCta}
                className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-[4px] border px-4 text-[12px] font-semibold whitespace-nowrap transition active:translate-y-px ${
                  isOptimizedView
                    ? 'border-[#161615] bg-[#161615] text-[#FAF9F6] hover:bg-[#2A2A28]'
                    : 'border-[#DF4300] bg-[#FF4D00] text-white hover:bg-[#E84600]'
                }`}
              >
                {isOptimizedView ? '还原我的安排' : '一键优化排程'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.18fr]">
              {/* Quiet Paper Sleep Section (De-noised border) */}
              <div className="rounded-[5px] bg-[#F5F4EF] px-3.5 py-3">
                <div className="mb-2.5 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#161615]">{activeSleepNight.label} 睡眠</span>
                  <span className="text-[10px] text-[#78756E] tabular-nums">
                    {formatBedClock(activeSleepNight.bedHour)} –{' '}
                    {formatHourClock(activeSleepNight.bedHour + activeSleepNight.duration)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <HardwareFader
                    label="入睡时刻"
                    value={activeSleepNight.bedHour}
                    min={21.0}
                    max={27.5}
                    step={0.5}
                    displayValue={formatBedClock(activeSleepNight.bedHour)}
                    bubbleText={formatHourClock(activeSleepNight.bedHour)}
                    activeColor="#161615"
                    tickCount={13}
                    majorEvery={3}
                    onChange={(v) => handleUpdateSleep('bedHour', v)}
                  />
                  <HardwareFader
                    label="睡眠时长"
                    value={activeSleepNight.duration}
                    min={4.0}
                    max={9.5}
                    step={0.5}
                    displayValue={`${activeSleepNight.duration.toFixed(1)} h`}
                    bubbleText={`${activeSleepNight.duration.toFixed(1)}h`}
                    activeColor="#161615"
                    tickCount={11}
                    majorEvery={2}
                    onChange={(v) => handleUpdateSleep('duration', v)}
                  />
                </div>
              </div>

              {/* Quiet Paper Coffee Section */}
              <div className="rounded-[5px] bg-[#F5F4EF] px-3.5 py-3">
                <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#161615]">
                    {DAY_NAMES[selectedDay]}咖啡
                  </span>
                  <span className="text-[10px] font-medium text-[#FF4D00] tabular-nums">
                    专属截止 {formatHourClock(activeDayCutoff)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {dayCoffees.map((ev) => {
                    const isSel = activeCoffee?.id === ev.id;
                    return (
                      <div
                        key={ev.id}
                        className={`inline-flex h-[25px] items-center rounded-[3.5px] border text-[10.5px] font-medium tabular-nums transition ${
                          isSel
                            ? ev.isLate
                              ? 'border-[#FF4D00] bg-[#FF4D00] text-white'
                              : 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                            : ev.isLate
                              ? 'border-[#FF4D00]/40 bg-[#FF4D00]/8 text-[#9A2E00] hover:bg-[#FF4D00]/15'
                              : 'border-[#E0DDD4] bg-[#FAF9F6] text-[#161615] hover:border-[#161615]/45'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedCoffeeId(ev.id)}
                          className="flex h-full cursor-pointer items-center gap-1 pl-2 pr-1.5 whitespace-nowrap"
                        >
                          <span>{formatHourClock(ev.hour)}</span>
                          <span>{ev.typeLabel}</span>
                          <span className="opacity-70">{ev.doseMg}mg</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`删除 ${formatHourClock(ev.hour)} ${ev.typeLabel}`}
                          onClick={() => handleRemoveCoffee(ev.id)}
                          className={`mr-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-[2px] text-[10px] transition ${
                            isSel
                              ? 'hover:bg-white/20'
                              : 'text-[#78756E] hover:bg-[#161615]/10 hover:text-[#161615]'
                          }`}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setShowAddMenu((v) => !v)}
                    className="inline-flex h-[25px] cursor-pointer items-center gap-1 rounded-[3.5px] border border-dashed border-[#C5C2B8] bg-transparent px-2 text-[10.5px] font-medium whitespace-nowrap text-[#585650] transition hover:border-[#161615] hover:text-[#161615]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>加一杯</span>
                  </button>
                </div>

                {showAddMenu && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-[4px] bg-[#FAF9F6] p-1.5">
                    {COFFEE_PRESETS.map((p) => (
                      <button
                        key={p.type}
                        type="button"
                        onClick={() => handleAddCoffee(p.type)}
                        className="h-[23px] cursor-pointer rounded-[3px] border border-[#E2E0D8] bg-[#F5F4EF] px-2 text-[10px] font-medium whitespace-nowrap text-[#161615] tabular-nums transition hover:border-[#161615] hover:bg-[#161615] hover:text-[#FAF9F6]"
                      >
                        {p.label} {p.doseMg}mg
                      </button>
                    ))}
                  </div>
                )}

                {activeCoffee ? (
                  <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[1.15fr_1fr]">
                    <HardwareFader
                      label={`饮用时刻 (${activeCoffee.typeLabel})`}
                      value={activeCoffee.hour}
                      min={7.0}
                      max={23.5}
                      step={0.5}
                      displayValue={formatHourClock(activeCoffee.hour)}
                      bubbleText={formatHourClock(activeCoffee.hour)}
                      activeColor={activeCoffee.isLate ? '#FF4D00' : '#161615'}
                      tickCount={16}
                      majorEvery={4}
                      cutoffValue={selectedDay < 2 ? activeDayCutoff : undefined}
                      onChange={(v) => handleDragOrEditCoffeeHour(activeCoffee.id, v)}
                    />
                    <div className="flex flex-col gap-1">
                      <span className="text-[10.5px] font-medium text-[#78756E]">杯型剂量</span>
                      <div className="grid grid-cols-4 gap-1">
                        {COFFEE_PRESETS.map((p) => {
                          const on = activeCoffee.type === p.type;
                          return (
                            <button
                              key={p.type}
                              type="button"
                              onClick={() => handleChangeCoffeeType(activeCoffee.id, p.type)}
                              className={`flex h-[28px] cursor-pointer flex-col items-center justify-center rounded-[3.5px] border text-[9.5px] font-medium leading-tight tabular-nums transition ${
                                on
                                  ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                                  : 'border-[#E2E0D8] bg-[#FAF9F6] text-[#585650] hover:border-[#161615]/50 hover:text-[#161615]'
                              }`}
                            >
                              <span>{p.label.slice(0, 2)}</span>
                              <span className="text-[8.5px] opacity-70">{p.doseMg}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2.5 text-[11px] text-[#8C8980]">
                    {DAY_NAMES[selectedDay]}暂未安排咖啡，可点「+ 加一杯」试算。
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE3] pt-2.5 text-[11px] text-[#6E6C66]">
              <div className="flex items-center gap-2">
                <span
                  className="h-[6.5px] w-[6.5px] shrink-0 rounded-full"
                  style={{ backgroundColor: sleepRiskColor }}
                />
                <span>
                  <strong className="mr-1.5 font-semibold text-[#161615]">
                    {sim.verdict.headline}
                  </strong>
                  {sim.verdict.detail}
                </span>
              </div>
              <span className="mono-tag tabular-nums">
                {activeChrono.label} {activeChrono.clock} · t½ {calibration.halfLife.toFixed(1)}H
              </span>
            </div>
          </div>
        </section>

        {/* RIGHT 34% — Subject Biometric ID + Calibrator + Dial + Matrix + Personalized Interventions */}
        <aside className="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[960px]:grid-cols-1">
          {/* Module 0 (HERO PERSONALIZATION): Subject Biometric ID + Chronotype x Metabolism Calibrator */}
          <section className="relative rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] px-4 py-3.5 min-[640px]:col-span-2 min-[960px]:col-span-1">
            <CornerCrosshairs />
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#ECEAE3] pb-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-[#FF4D00]" />
                <span className="truncate font-mono text-[10px] font-semibold tracking-[0.04em] text-[#161615] tabular-nums">
                  SUBJECT · {activeChrono.label} / {activeMetab.label} · 拟合 {calibration.fitPct}%
                </span>
              </div>
              <span className="mono-tag shrink-0">BIO.ID</span>
            </div>

            <div className="flex flex-col gap-2.5">
              {/* Chronotype (MSFsc) Segmented Control */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-medium text-[#78756E]">节律类型（生物钟相位）</span>
                  <span className="font-mono text-[10px] text-[#254EDB] tabular-nums">
                    MSFsc {activeChrono.clock}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-[4px] bg-[#EFECE5] p-[2px]">
                  {CHRONOTYPE_PRESETS.map((c) => {
                    const active = activeChrono.key === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => handleSwitchChronotype(c)}
                        className={`flex h-[26px] cursor-pointer items-center justify-center gap-1 rounded-[3px] text-[10.5px] font-medium whitespace-nowrap tabular-nums transition ${
                          active
                            ? 'bg-[#161615] text-[#FAF9F6]'
                            : 'text-[#6E6C66] hover:text-[#161615]'
                        }`}
                      >
                        <span>{c.short}</span>
                        <span className="text-[9.5px] opacity-70">{c.clock}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Caffeine Metabolism (CYP1A2 t1/2) Segmented Control */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-medium text-[#78756E]">咖啡因代谢率（半衰期）</span>
                  <span className="font-mono text-[10px] text-[#FF4D00] tabular-nums">
                    截止 {formatHourClock(sim.tonightCutoff)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-[4px] bg-[#EFECE5] p-[2px]">
                  {METABOLISM_PRESETS.map((m) => {
                    const active = activeMetab.key === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => handleSwitchMetabolism(m)}
                        className={`flex h-[26px] cursor-pointer items-center justify-center gap-1 rounded-[3px] text-[10.5px] font-medium whitespace-nowrap tabular-nums transition ${
                          active
                            ? 'bg-[#161615] text-[#FAF9F6]'
                            : 'text-[#6E6C66] hover:text-[#161615]'
                        }`}
                      >
                        <span>{m.short}</span>
                        <span className="text-[9.5px] opacity-70">{m.clock}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Module 1: 24-Hour Circadian Phase Dial */}
          <section className="relative rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between">
              <h2 className="text-[12px] font-semibold text-[#161615]">
                24 小时作息节律（{DAY_NAMES[selectedDay]}）
              </h2>
              <span className="mono-tag">DIAL.02</span>
            </div>
            <CircadianDial
              phi={calibration.phi}
              halfLife={calibration.halfLife}
              sleepStartHour={dialSleepWindow.bedHour}
              sleepHours={dialSleepWindow.duration}
              dayCoffees={dayCoffees}
              cutoffHour={activeDayCutoff}
              isLateCoffee={dialSleepWindow.isLateCoffeeImpacted}
              size={188}
            />
            <div className="mt-1.5 grid grid-cols-3 gap-1 border-t border-[#ECEAE3] pt-1.5 text-[10px] text-[#78756E]">
              <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
                <span className="h-[6px] w-[6px] rounded-[1.5px] bg-[#161615]" />
                当晚睡眠
              </span>
              <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
                <span className="h-[6px] w-[6px] rounded-[1.5px] bg-[#254EDB]" />
                清醒高峰
              </span>
              <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
                <span className="h-[6px] w-[6px] rounded-[1.5px] bg-[#FF4D00]" />
                咖啡作用期
              </span>
            </div>
          </section>

          {/* Module 2: Real-Time Energy Breakdown */}
          <section className="rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[12px] font-semibold text-[#161615]">此刻精力拆解</h2>
              <span className="mono-tag tabular-nums">{formatDayClock(activeMatrixPt.t)}</span>
            </div>
            <div className="flex flex-col gap-2">
              <MatrixRow
                label="疲惫累积"
                pct={activeMatrixPt.fatigueLoad}
                color="#161615"
                warnHigh
              />
              <MatrixRow
                label="自然清醒度"
                pct={activeMatrixPt.naturalWake}
                color="#254EDB"
              />
              <MatrixRow
                label="咖啡提神占比"
                pct={activeMatrixPt.caffeineBoostPct}
                color="#FF4D00"
              />
            </div>
          </section>

          {/* Module 3: Dynamic Personalized Interventions */}
          <section className="rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] px-4 py-3 min-[640px]:col-span-2 min-[960px]:col-span-1">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[12px] font-semibold text-[#161615]">专属定制干预建议</h2>
              <span className="mono-tag">ADV.04</span>
            </div>
            <div className="flex flex-col gap-2">
              {sim.interventions.map((item) => {
                const badgeBg =
                  item.tone === 'orange'
                    ? 'rgba(255,77,0,0.11)'
                    : item.tone === 'cobalt'
                      ? 'rgba(37,78,219,0.10)'
                      : 'rgba(31,122,92,0.10)';
                const badgeCol =
                  item.tone === 'orange'
                    ? '#CC3D00'
                    : item.tone === 'cobalt'
                      ? '#254EDB'
                      : '#1F7A5C';
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => item.range && setHoverRange(item.range)}
                    onMouseLeave={() => item.range && setHoverRange(null)}
                    className={`rounded-[5px] bg-[#F5F4EF] px-3 py-2.5 transition ${
                      item.range ? 'cursor-pointer hover:bg-[#EFECE5]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono-tag">{item.tag}</span>
                      <span
                        className="rounded-[3px] px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap tabular-nums"
                        style={{ backgroundColor: badgeBg, color: badgeCol }}
                      >
                        {item.metric}
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] font-semibold text-[#161615]">
                      {item.headline}
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#6E6C66]">
                      {item.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </main>

      {/* Modals */}
      <ColdStartModal
        open={coldStartOpen}
        onClose={() => setColdStartOpen(false)}
        onApply={handleApplyColdStart}
      />

      {calibrateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161615]/45 p-4 backdrop-blur-[4px]"
          onClick={() => setCalibrateOpen(false)}
        >
          <div
            className="modal-panel-in w-full max-w-[520px] rounded-[8px] border border-[#D5D2C8] bg-[#FAF9F6] p-5.5 shadow-[0_24px_60px_rgba(22,22,21,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E6E4DC] pb-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#161615]">记一笔状态 · 越用越准</h2>
                <p className="mt-1 text-[12px] text-[#6E6C66]">
                  导入手表睡眠或点一下此刻体感，系统会持续记住你的作息与咖啡代谢规律，让预测越来越准。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalibrateOpen(false)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] bg-[#EFEEE8] text-[#6E6C66] hover:bg-[#E2E0D8] hover:text-[#161615]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-[6px] bg-[#F2F1EC] px-3.5 py-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#161615] tabular-nums">
                    已学习 {calibration.memoryDays} 天作息记录 · 拟合度 {calibration.fitPct}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6E6C66] tabular-nums">
                    {activeChrono.label} ({activeChrono.clock}) · 咖啡半衰期{' '}
                    {calibration.halfLife.toFixed(1)}h
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="mono-tag">当前误差</div>
                  <strong className="text-[15px] text-[#254EDB] tabular-nums">
                    ±{calibration.confidenceHalfWidth.toFixed(1)}%
                  </strong>
                </div>
              </div>

              <div className="rounded-[6px] bg-[#F2F1EC] p-3.5">
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <strong className="font-semibold text-[#161615]">
                    导入手表历史睡眠（仅本地读取）
                  </strong>
                  {calibration.wearable && (
                    <span className="text-[11px] font-medium text-[#1F7A5C]">
                      已导入 {calibration.wearable.source}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleImportWearable('apple')}
                    className={`h-[34px] cursor-pointer rounded-[4px] border text-[11.5px] font-medium transition ${
                      calibration.wearable?.source === 'Apple Watch'
                        ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                        : 'border-[#DCD9CF] bg-[#FAF9F6] text-[#4F4E49] hover:bg-[#E8E6DE]'
                    }`}
                  >
                    Apple Watch（14 天）
                  </button>
                  <button
                    type="button"
                    onClick={() => handleImportWearable('huawei')}
                    className={`h-[34px] cursor-pointer rounded-[4px] border text-[11.5px] font-medium transition ${
                      calibration.wearable?.source === '华为手表'
                        ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                        : 'border-[#DCD9CF] bg-[#FAF9F6] text-[#4F4E49] hover:bg-[#E8E6DE]'
                    }`}
                  >
                    华为手表（10 天）
                  </button>
                </div>
              </div>

              <div className="rounded-[6px] bg-[#F2F1EC] p-3.5">
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <strong className="font-semibold text-[#161615]">此刻感觉怎么样？</strong>
                  <span className="text-[11px] text-[#8C8980] tabular-nums">
                    已记录 {calibration.checkIns.length} 次
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {FEELING_LEVELS.map((f, i) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => setSelectedFeelIdx(i)}
                      className={`h-[30px] cursor-pointer rounded-[4px] border text-[11px] font-medium transition ${
                        selectedFeelIdx === i
                          ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                          : 'border-[#DCD9CF] bg-[#FAF9F6] text-[#4F4E49] hover:bg-[#E8E6DE]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-[11px] text-[#6E6C66]">
                  {FEELING_LEVELS[selectedFeelIdx].hint}
                </div>
                <button
                  type="button"
                  onClick={handleFeelingCheckIn}
                  className="mt-2.5 h-[34px] w-full cursor-pointer rounded-[4px] border border-[#DF4300] bg-[#FF4D00] text-[12px] font-semibold text-white hover:bg-[#E84600]"
                >
                  记一笔，让预测更准
                </button>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCalibration(resetPersistedCalibration())}
                className="h-8 cursor-pointer rounded-[4px] px-3 text-[12px] text-[#6E6C66] hover:bg-[#F0EFE9]"
              >
                恢复默认档案
              </button>
              <button
                type="button"
                onClick={() => setCalibrateOpen(false)}
                className="h-8 cursor-pointer rounded-[4px] border border-[#DCD9CF] bg-[#FAF9F6] px-3.5 text-[12px] font-medium text-[#161615] hover:bg-[#F0EFE9]"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {benchmarkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161615]/45 p-4 backdrop-blur-[4px]"
          onClick={() => setBenchmarkOpen(false)}
        >
          <div
            className="modal-panel-in w-full max-w-[640px] rounded-[8px] border border-[#D5D2C8] bg-[#FAF9F6] p-5.5 shadow-[0_24px_60px_rgba(22,22,21,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E6E4DC] pb-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#161615]">千人实测效果对比</h2>
                <p className="mt-1 text-[12px] text-[#6E6C66]">
                  相同工作时长下，对比熬夜硬扛与按节律优化排程在关键节点的精力表现。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBenchmarkOpen(false)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] bg-[#EFEEE8] text-[#6E6C66] hover:bg-[#E2E0D8] hover:text-[#161615]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-[6px] bg-[#F2F1EC] p-3">
                <div className="mono-tag">重要时刻精力提升</div>
                <div className="mt-1 text-[22px] font-medium text-[#1F7A5C] tabular-nums">
                  +{benchmarkData.retentionLift}%
                </div>
                <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                  {benchmarkData.baselineRetention}% → {benchmarkData.neuropaceRetention}%
                </div>
              </div>
              <div className="rounded-[6px] bg-[#F2F1EC] p-3">
                <div className="mono-tag">严重犯困比例</div>
                <div className="mt-1 text-[22px] font-medium text-[#254EDB] tabular-nums">
                  {benchmarkData.neuropaceCrashRate}%
                </div>
                <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                  熬夜组 {benchmarkData.baselineCrashRate}%
                </div>
              </div>
              <div className="rounded-[6px] bg-[#F2F1EC] p-3">
                <div className="mono-tag">对比样本数</div>
                <div className="mt-1 text-[22px] font-medium text-[#161615] tabular-nums">
                  {benchmarkData.sampleCount.toLocaleString()}
                </div>
                <div className="text-[10.5px] text-[#6E6C66]">高压工作模拟组</div>
              </div>
            </div>

            <div className="mt-3.5 rounded-[6px] bg-[#F2F1EC] p-3.5">
              <div className="mb-2 flex items-center justify-between text-[11.5px] text-[#6E6C66]">
                <span>关键节点精力分布</span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-[2px] bg-[#C8C5BA]" />
                    熬夜硬扛
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#1F7A5C]">
                    <span className="h-2 w-2 rounded-[2px] bg-[#1F7A5C]" />
                    优化排程
                  </span>
                </div>
              </div>
              <div className="grid h-[160px] grid-cols-10 items-end gap-2 pt-2">
                {benchmarkData.bins.map((bin) => (
                  <div key={bin.label} className="flex h-full flex-col items-center gap-1.5">
                    <div className="flex min-h-0 w-full flex-1 items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t-[2px] bg-[#C8C5BA]"
                        style={{ height: `${Math.max(3, (bin.baseline / maxBin) * 100)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t-[2px] bg-[#1F7A5C]"
                        style={{ height: `${Math.max(3, (bin.neuropace / maxBin) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[#8C8980] tabular-nums">{bin.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
