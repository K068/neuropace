import {
  AlertTriangle,
  Brain,
  Database,
  ShieldAlert,
  Sparkles,
  Watch,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  calibrateFromWearable,
  calibrateWithKss,
  calibrateWithPvt,
} from './core/calibration';
import { MODULATOR_CATALOG } from './core/modulators';
import { computeAverageBandWidth } from './core/physiology';
import type { BlindSpotAlert, PvtSummary } from './core/pvt';
import {
  calibrateFromSelfSleepLog,
  calibrateWithRichFeelFeedback,
  updateSubjectiveBiasFromPvt,
} from './core/personalMemory';
import {
  type DriftComparisonPoint,
  applyIncrementalEpoch,
  clearRhythmMemory,
  loadRhythmMemory,
  saveRhythmMemory,
  simulateChronicDebtScenario,
  simulateLongTermPrecipitation,
  simulateScheduleShiftDrift,
  simulateWatchFreePrecipitation,
} from './core/rhythmMemory';
import {
  createDefaultPreset,
  formatSimTime,
  optimizeDdlSchedule,
  runSimulation,
} from './core/simulator';
import type {
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  EventFeelTag,
  ParameterUncertainty,
  PredictionFeedbackRecord,
  RhythmEpoch,
  RhythmMemoryStore,
  SelfSleepLogInput,
  SleepBlock,
  SubjectiveDrainFeedback,
  WearableNightRecord,
} from './core/types';
import { BenchmarkModal } from './components/BenchmarkModal';
import { ColdStartModal } from './components/ColdStartModal';
import { ControlDock } from './components/ControlDock';
import { EquationsDrawer } from './components/EquationsDrawer';
import { GuidedTourBar, TOUR_SCENES } from './components/GuidedTourBar';
import { HeaderBar } from './components/HeaderBar';
import { KssCalibrationPanel } from './components/KssCalibrationPanel';
import { PersonalizedMemoryBanner } from './components/PersonalizedMemoryBanner';
import { RhythmMemoryPanel } from './components/RhythmMemoryPanel';
import { WearableImportPanel } from './components/WearableImportPanel';
import { CoupledTimelineChart } from './viz/CoupledTimelineChart';
import { RadialGauge } from './viz/RadialGauge';

type RightTab = 'caffeine-ddl' | 'wearable' | 'kss' | 'memory';

export function App() {
  const initialPreset = useMemo(() => createDefaultPreset(), []);

  const initialMemory = useMemo(
    () =>
      loadRhythmMemory(
        initialPreset.params,
        initialPreset.uncertainty,
        initialPreset.uncertainty.uncertaintyHistory[0].width / 2
      ),
    [initialPreset]
  );

  const [memoryStore, setMemoryStore] = useState<RhythmMemoryStore>(initialMemory);
  const [params, setParams] = useState<ChronotypeParams>(initialMemory.params);
  const [uncertainty, setUncertainty] = useState<ParameterUncertainty>(
    initialMemory.uncertainty
  );
  const [sleepBlocks, setSleepBlocks] = useState<SleepBlock[]>(
    initialPreset.sleepBlocks
  );
  const [modulators, setModulators] = useState<EnergyModulatorEvent[]>(
    initialPreset.modulators
  );
  const [effortBlocks, setEffortBlocks] = useState<EffortBlock[]>(
    initialPreset.effortBlocks
  );
  const [examTime, setExamTime] = useState<number>(initialPreset.examTime);
  const [totalStudyHours, setTotalStudyHours] = useState<number>(
    initialPreset.totalStudyHours
  );
  const [isStopLossActive, setIsStopLossActive] = useState<boolean>(false);

  const [baselineSnapshot, setBaselineSnapshot] = useState<{
    sleepBlocks: SleepBlock[];
    modulators: EnergyModulatorEvent[];
    effortBlocks: EffortBlock[];
  }>({
    sleepBlocks: initialPreset.sleepBlocks,
    modulators: initialPreset.modulators,
    effortBlocks: initialPreset.effortBlocks,
  });

  const [activeTab, setActiveTab] = useState<RightTab>('caffeine-ddl');
  const [probeTime, setProbeTime] = useState<number>(27.5);
  const [importedRecords, setImportedRecords] = useState<WearableNightRecord[]>([]);
  const [driftComparison, setDriftComparison] = useState<DriftComparisonPoint[] | null>(
    null
  );
  const [lastPvtResult, setLastPvtResult] = useState<{
    summary: PvtSummary;
    blindSpot: BlindSpotAlert;
  } | null>(null);

  const [isColdStartOpen, setIsColdStartOpen] = useState(false);
  const [isBenchmarkOpen, setIsBenchmarkOpen] = useState(false);
  const [isEquationsOpen, setIsEquationsOpen] = useState(false);

  const [isTourActive, setIsTourActive] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [isTourAutoPlaying, setIsTourAutoPlaying] = useState(false);

  useEffect(() => {
    saveRhythmMemory(memoryStore);
  }, [memoryStore]);

  const currentResult = useMemo(
    () =>
      runSimulation({
        params,
        uncertainty,
        sleepBlocks,
        modulators,
        effortBlocks,
        examTime,
      }),
    [params, uncertainty, sleepBlocks, modulators, effortBlocks, examTime]
  );

  const baselineResult = useMemo(
    () =>
      runSimulation({
        params,
        uncertainty,
        sleepBlocks: baselineSnapshot.sleepBlocks,
        modulators: baselineSnapshot.modulators,
        effortBlocks: baselineSnapshot.effortBlocks,
        examTime,
      }),
    [params, uncertainty, baselineSnapshot, examTime]
  );

  const currentBandHalfWidth = useMemo(() => {
    const low = currentResult.points.map((p) => p.alertnessLow);
    const high = currentResult.points.map((p) => p.alertnessHigh);
    return computeAverageBandWidth(low, high) / 2;
  }, [currentResult]);

  const predictedKssAtProbe = useMemo(() => {
    const idx = Math.min(
      currentResult.points.length - 1,
      Math.max(0, Math.round(probeTime / 0.25))
    );
    return currentResult.points[idx]?.predictedKss ?? 5.0;
  }, [currentResult, probeTime]);

  const handleToggleStopLoss = () => {
    if (!isStopLossActive) {
      setBaselineSnapshot({ sleepBlocks, modulators, effortBlocks });
      const opt = optimizeDdlSchedule(params, examTime, totalStudyHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
      setIsStopLossActive(true);
    } else {
      setSleepBlocks(baselineSnapshot.sleepBlocks);
      setModulators(baselineSnapshot.modulators);
      setEffortBlocks(baselineSnapshot.effortBlocks);
      setIsStopLossActive(false);
    }
  };

  const handleExamOrHoursChange = (nextExam: number, nextHours: number) => {
    setExamTime(nextExam);
    setTotalStudyHours(nextHours);
    if (isStopLossActive) {
      const opt = optimizeDdlSchedule(params, nextExam, nextHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
    }
  };

  const handleAddModulator = (catalogId: string, time?: number) => {
    const template = MODULATOR_CATALOG.find((c) => c.id === catalogId);
    if (!template) return;
    const newMod: EnergyModulatorEvent = {
      id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: template.kind,
      time: time ?? template.defaultTime,
      label: template.label,
      mg: template.mg,
      caffeineType: template.caffeineType,
      durationMin: template.durationMin,
      intensity: template.intensity,
    };
    setModulators((prev) => [...prev, newMod]);
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        modulators: [...prev.modulators, newMod],
      }));
    }
  };

  const handleMoveModulator = (id: string, newTime: number) => {
    setModulators((prev) =>
      prev.map((d) => (d.id === id ? { ...d, time: newTime } : d))
    );
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        modulators: prev.modulators.map((d) =>
          d.id === id ? { ...d, time: newTime } : d
        ),
      }));
    }
  };

  const handleRemoveModulator = (id: string) => {
    setModulators((prev) => prev.filter((d) => d.id !== id));
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        modulators: prev.modulators.filter((d) => d.id !== id),
      }));
    }
  };

  const handleUpdateSleepBlock = (id: string, start: number, end: number) => {
    setSleepBlocks((prev) =>
      prev.map((s) => (s.id === id ? { ...s, start, end } : s))
    );
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        sleepBlocks: prev.sleepBlocks.map((s) =>
          s.id === id ? { ...s, start, end } : s
        ),
      }));
    }
  };

  const handleAddSleepBlock = () => {
    const candidates = [1.0, 25.0, 49.0];
    let chosenStart = 36.0;
    for (const c of candidates) {
      if (!sleepBlocks.some((s) => Math.abs(s.start - c) < 4)) {
        chosenStart = c;
        break;
      }
    }
    const newSleep: SleepBlock = {
      id: `slp-${Date.now()}`,
      start: chosenStart,
      end: Math.min(71.5, chosenStart + 7.5),
      label: '自定义睡眠窗',
    };
    setSleepBlocks((prev) => [...prev, newSleep]);
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        sleepBlocks: [...prev.sleepBlocks, newSleep],
      }));
    }
  };

  const handleRemoveSleepBlock = (id: string) => {
    setSleepBlocks((prev) => prev.filter((s) => s.id !== id));
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        sleepBlocks: prev.sleepBlocks.filter((s) => s.id !== id),
      }));
    }
  };

  const handleUpdateEffortBlock = (id: string, patch: Partial<EffortBlock>) => {
    setEffortBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch } : b))
    );
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        effortBlocks: prev.effortBlocks.map((b) =>
          b.id === id ? { ...b, ...patch } : b
        ),
      }));
    }
  };

  const handleAddEffortBlock = () => {
    const newEffort: EffortBlock = {
      id: `eff-${Date.now()}`,
      start: 33.0,
      end: 36.0,
      label: `专注投入 #${effortBlocks.length + 1}`,
      intensity: 1.0,
      memoryCoupled: true,
    };
    setEffortBlocks((prev) => [...prev, newEffort]);
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        effortBlocks: [...prev.effortBlocks, newEffort],
      }));
    }
  };

  const handleRemoveEffortBlock = (id: string) => {
    setEffortBlocks((prev) => prev.filter((b) => b.id !== id));
    if (!isStopLossActive) {
      setBaselineSnapshot((prev) => ({
        ...prev,
        effortBlocks: prev.effortBlocks.filter((b) => b.id !== id),
      }));
    }
  };

  const commitEpoch = (
    nextParams: ChronotypeParams,
    nextUncertainty: ParameterUncertainty,
    source: RhythmEpoch['source'],
    summary: string,
    daysElapsed = 0,
    options?: {
      feedbackRecord?: PredictionFeedbackRecord;
      usageMode?: 'watch_free' | 'hybrid_wearable';
    }
  ) => {
    const sim = runSimulation({
      params: nextParams,
      uncertainty: nextUncertainty,
      sleepBlocks,
      modulators,
      effortBlocks,
      examTime,
      dt: 0.5,
    });
    const halfWidth =
      computeAverageBandWidth(
        sim.points.map((p) => p.alertnessLow),
        sim.points.map((p) => p.alertnessHigh)
      ) / 2;

    const updatedStore = applyIncrementalEpoch(memoryStore, {
      nextParams,
      nextUncertainty,
      source,
      summary,
      daysElapsed,
      bandHalfWidth: halfWidth,
      feedbackRecord: options?.feedbackRecord,
      usageMode: options?.usageMode,
    });
    setMemoryStore(updatedStore);
    setParams(updatedStore.params);
    setUncertainty(updatedStore.uncertainty);
  };

  const handleApplyWearable = (records: WearableNightRecord[]) => {
    setImportedRecords(records);
    const calibrated = calibrateFromWearable(
      records,
      params,
      uncertainty,
      sleepBlocks,
      modulators,
      effortBlocks
    );
    commitEpoch(
      calibrated.params,
      calibrated.uncertainty,
      'wearable',
      `穿戴导入 (${records.length} 晚睡眠 + HR/HRV)`,
      1,
      { usageMode: 'hybrid_wearable' }
    );
    if (isStopLossActive) {
      const opt = optimizeDdlSchedule(calibrated.params, examTime, totalStudyHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
    }
  };

  const handleSubmitRichFeel = (
    time: number,
    kssScore: number,
    drainFeedback: SubjectiveDrainFeedback,
    eventTag: EventFeelTag = 'none'
  ) => {
    const updated = calibrateWithRichFeelFeedback({
      time,
      rawObservedKss: kssScore,
      drainFeedback,
      eventTag,
      currentParams: params,
      currentUncertainty: uncertainty,
      sleepBlocks,
      modulators,
      timestampLabel: formatSimTime(time),
      effortBlocks,
    });
    commitEpoch(
      updated.params,
      updated.uncertainty,
      eventTag === 'none' ? 'kss' : 'event_feel',
      updated.summary,
      0.5,
      { feedbackRecord: updated.feedbackRecord }
    );
  };

  const handleSubmitSelfSleep = (input: SelfSleepLogInput) => {
    const updated = calibrateFromSelfSleepLog(
      input,
      params,
      uncertainty,
      sleepBlocks,
      modulators,
      effortBlocks
    );
    commitEpoch(
      updated.params,
      updated.uncertainty,
      'sleep_self',
      updated.summary,
      1,
      { feedbackRecord: updated.feedbackRecord }
    );
  };

  const handleSubmitPvt = (time: number, rtMsList: number[]) => {
    const updated = calibrateWithPvt(
      time,
      rtMsList,
      params,
      uncertainty,
      sleepBlocks,
      modulators,
      formatSimTime(time),
      effortBlocks
    );
    const latestSubj =
      uncertainty.kssCheckIns[uncertainty.kssCheckIns.length - 1]?.observedKss ??
      predictedKssAtProbe;
    const biasUpd = updateSubjectiveBiasFromPvt(
      updated.params,
      latestSubj,
      updated.pvtSummary.equivalentKss,
      formatSimTime(time)
    );
    setLastPvtResult({
      summary: updated.pvtSummary,
      blindSpot: updated.blindSpot,
    });
    commitEpoch(
      biasUpd.nextParams,
      updated.uncertainty,
      'pvt',
      `Mini-PVT ${updated.pvtSummary.meanRtMs}ms · 主观偏移=${biasUpd.nextBias >= 0 ? '+' : ''}${biasUpd.nextBias.toFixed(2)}`,
      0.5,
      { feedbackRecord: biasUpd.feedbackRecord }
    );
  };

  const handleSimulateWatchFree = (days: number) => {
    setDriftComparison(null);
    const nextStore = simulateWatchFreePrecipitation(
      memoryStore,
      days,
      sleepBlocks,
      modulators,
      effortBlocks
    );
    setMemoryStore(nextStore);
    setParams(nextStore.params);
    setUncertainty(nextStore.uncertainty);
    if (isStopLossActive) {
      const opt = optimizeDdlSchedule(nextStore.params, examTime, totalStudyHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
    }
  };

  const handleSimulatePrecipitation = (days: number) => {
    setDriftComparison(null);
    const nextStore = simulateLongTermPrecipitation(
      memoryStore,
      days,
      sleepBlocks,
      modulators,
      effortBlocks
    );
    setMemoryStore(nextStore);
    setParams(nextStore.params);
    setUncertainty(nextStore.uncertainty);
    if (isStopLossActive) {
      const opt = optimizeDdlSchedule(nextStore.params, examTime, totalStudyHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
    }
  };

  const handleSimulateChronicDebt = (mode: 'restrict_5d' | 'bank_3d') => {
    setDriftComparison(null);
    const nextStore = simulateChronicDebtScenario(
      memoryStore,
      mode,
      sleepBlocks,
      modulators,
      effortBlocks
    );
    setMemoryStore(nextStore);
    setParams(nextStore.params);
    setUncertainty(nextStore.uncertainty);
  };

  const handleSimulateScheduleShift = () => {
    const { store: shiftedStore, driftComparison: cmp } = simulateScheduleShiftDrift(
      memoryStore,
      sleepBlocks,
      modulators,
      effortBlocks,
      -1.5,
      14
    );
    setDriftComparison(cmp);
    setMemoryStore(shiftedStore);
    setParams(shiftedStore.params);
    setUncertainty(shiftedStore.uncertainty);
    if (isStopLossActive) {
      const opt = optimizeDdlSchedule(shiftedStore.params, examTime, totalStudyHours);
      setSleepBlocks(opt.sleepBlocks);
      setModulators(opt.modulators);
      setEffortBlocks(opt.effortBlocks);
    }
  };

  const handleImportMemory = (store: RhythmMemoryStore) => {
    setDriftComparison(null);
    setMemoryStore(store);
    setParams(store.params);
    setUncertainty(store.uncertainty);
  };

  const handleClearMemory = () => {
    setDriftComparison(null);
    setLastPvtResult(null);
    const fresh = createDefaultPreset();
    const cleared = clearRhythmMemory(
      fresh.params,
      fresh.uncertainty,
      fresh.uncertainty.uncertaintyHistory[0].width / 2
    );
    setMemoryStore(cleared);
    setParams(cleared.params);
    setUncertainty(cleared.uncertainty);
  };

  const handleResetDemo = () => {
    const fresh = createDefaultPreset();
    setSleepBlocks(fresh.sleepBlocks);
    setModulators(fresh.modulators);
    setEffortBlocks(fresh.effortBlocks);
    setExamTime(fresh.examTime);
    setTotalStudyHours(fresh.totalStudyHours);
    setBaselineSnapshot({
      sleepBlocks: fresh.sleepBlocks,
      modulators: fresh.modulators,
      effortBlocks: fresh.effortBlocks,
    });
    setImportedRecords([]);
    setLastPvtResult(null);
    setIsStopLossActive(false);
    setIsTourActive(false);
    setIsTourAutoPlaying(false);
  };

  const applyTourScene = useCallback(
    (stepIdx: number) => {
      const fresh = createDefaultPreset();
      setTourStep(stepIdx);

      if (stepIdx === 0) {
        setIsBenchmarkOpen(false);
        setSleepBlocks(fresh.sleepBlocks);
        setModulators(fresh.modulators);
        setEffortBlocks(fresh.effortBlocks);
        setBaselineSnapshot({
          sleepBlocks: fresh.sleepBlocks,
          modulators: fresh.modulators,
          effortBlocks: fresh.effortBlocks,
        });
        setIsStopLossActive(false);
        setActiveTab('caffeine-ddl');
      } else if (stepIdx === 1) {
        setIsBenchmarkOpen(false);
        setIsStopLossActive(false);
        setSleepBlocks(fresh.sleepBlocks);
        setEffortBlocks(fresh.effortBlocks);
        setModulators([
          ...fresh.modulators,
          { id: 'tour-light', kind: 'bright_light', time: 8.25, label: '晨间强光锚点', durationMin: 45, intensity: 1.0 },
          { id: 'tour-nap', kind: 'nap', time: 13.75, label: '20分钟战略小睡', durationMin: 20 },
        ]);
        setActiveTab('caffeine-ddl');
      } else if (stepIdx === 2) {
        setIsBenchmarkOpen(false);
        const opt = optimizeDdlSchedule(params, examTime, totalStudyHours);
        setSleepBlocks(opt.sleepBlocks);
        setModulators(opt.modulators);
        setEffortBlocks(opt.effortBlocks);
        setIsStopLossActive(true);
        setActiveTab('caffeine-ddl');
      } else if (stepIdx === 3) {
        setIsBenchmarkOpen(false);
        setActiveTab('kss');
        setProbeTime(27.5);
        const updated = calibrateWithKss(
          27.5,
          7,
          params,
          uncertainty,
          sleepBlocks,
          modulators,
          formatSimTime(27.5),
          effortBlocks,
          'heavier'
        );
        setParams(updated.params);
        setUncertainty(updated.uncertainty);
      } else if (stepIdx === 4) {
        setActiveTab('memory');
        const nextStore = simulateLongTermPrecipitation(
          memoryStore,
          30,
          sleepBlocks,
          modulators,
          effortBlocks
        );
        setMemoryStore(nextStore);
        setParams(nextStore.params);
        setUncertainty(nextStore.uncertainty);
        setIsBenchmarkOpen(true);
      }
    },
    [params, uncertainty, sleepBlocks, modulators, effortBlocks, examTime, totalStudyHours, memoryStore]
  );

  useEffect(() => {
    if (!isTourActive || !isTourAutoPlaying) return;
    const timer = setTimeout(() => {
      if (tourStep < TOUR_SCENES.length - 1) {
        applyTourScene(tourStep + 1);
      } else {
        setIsTourAutoPlaying(false);
      }
    }, 5500);
    return () => clearTimeout(timer);
  }, [isTourActive, isTourAutoPlaying, tourStep, applyTourScene]);

  const retentionDelta = currentResult.examRetention - baselineResult.examRetention;

  return (
    <div className="min-h-screen biotech-grid text-slate-100">
      <div className="mx-auto max-w-[1480px] space-y-4 p-3 md:p-5">
        <HeaderBar
          params={params}
          uncertainty={uncertainty}
          currentBandHalfWidth={currentBandHalfWidth}
          memoryDays={memoryStore.totalDays}
          maturityScore={memoryStore.maturityScore}
          usageMode={memoryStore.usageMode}
          latestMae={
            memoryStore.accuracyHistory?.[memoryStore.accuracyHistory.length - 1]
              ?.maeAlertness ?? 13.8
          }
          isTourActive={isTourActive}
          onStartTour={() => {
            setIsTourActive(true);
            setIsTourAutoPlaying(true);
            applyTourScene(0);
          }}
          onOpenColdStart={() => setIsColdStartOpen(true)}
          onOpenBenchmark={() => setIsBenchmarkOpen(true)}
          onOpenEquations={() => setIsEquationsOpen(true)}
          onOpenMemoryTab={() => setActiveTab('memory')}
          onResetDemo={handleResetDemo}
        />

        {isTourActive && (
          <GuidedTourBar
            currentStep={tourStep}
            isAutoPlaying={isTourAutoPlaying}
            onPrev={() => {
              setIsTourAutoPlaying(false);
              if (tourStep > 0) applyTourScene(tourStep - 1);
            }}
            onNext={() => {
              setIsTourAutoPlaying(false);
              if (tourStep < TOUR_SCENES.length - 1) {
                applyTourScene(tourStep + 1);
              } else {
                setIsBenchmarkOpen(true);
              }
            }}
            onToggleAuto={() => setIsTourAutoPlaying((v) => !v)}
            onExit={() => {
              setIsTourActive(false);
              setIsTourAutoPlaying(false);
            }}
          />
        )}

        {/* Main Workspace Grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left 8 cols */}
          <div className="space-y-4 lg:col-span-8">
            <PersonalizedMemoryBanner
              memoryStore={memoryStore}
              currentResult={currentResult}
              modulators={modulators}
              onQuickFeedback={handleSubmitRichFeel}
              onOpenSelfSleepTab={() => setActiveTab('kss')}
              onOpenMemoryTab={() => setActiveTab('memory')}
            />

            <section className="biotech-instrument rounded-2xl p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white md:text-base">
                    72 小时统一状态空间推演面板（快/慢双尺度 × 极坐标节律）
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    联立快过程 S / McCauley 慢睡眠债 L(t) / 极坐标 (R_C, ψ) / 疲劳 F(t) / FSRS-6 留存率
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="flex items-center gap-1 text-cyan-300">
                    <span className="h-2 w-3 rounded-xs bg-cyan-400" /> 认知算力 A(t)
                  </span>
                  <span className="flex items-center gap-1 text-emerald-300">
                    <span className="h-2 w-3 rounded-xs bg-emerald-400" /> 留存 R(t)
                  </span>
                  <span className="flex items-center gap-1 text-purple-300">
                    <span className="h-2 w-3 rounded-xs bg-purple-400" /> 疲劳 F(t)
                  </span>
                  <span className="flex items-center gap-1 text-amber-300">
                    <span className="h-2 w-3 rounded-xs bg-amber-400" /> 咖啡因 mg/L
                  </span>
                </div>
              </div>

              <CoupledTimelineChart
                result={currentResult}
                baselineResult={isStopLossActive ? baselineResult : null}
                sleepBlocks={sleepBlocks}
                modulators={modulators}
                effortBlocks={effortBlocks}
                examTime={examTime}
                selectedProbeTime={activeTab === 'kss' ? probeTime : null}
                onMoveModulator={handleMoveModulator}
                onRemoveModulator={handleRemoveModulator}
                onDropNewModulator={handleAddModulator}
                onUpdateSleepBlock={handleUpdateSleepBlock}
                onAddSleepBlock={handleAddSleepBlock}
                onRemoveSleepBlock={handleRemoveSleepBlock}
                onUpdateEffortBlock={handleUpdateEffortBlock}
                onAddEffortBlock={handleAddEffortBlock}
                onRemoveEffortBlock={handleRemoveEffortBlock}
                onSelectProbeTime={(t) => {
                  setProbeTime(t);
                  setActiveTab('kss');
                }}
              />

              {/* 4 OLED Radial Instrument Gauges */}
              <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <RadialGauge
                  label="节点脑力留存 (FSRS)"
                  value={currentResult.examRetention}
                  accentColor="#10b981"
                  deltaText={
                    isStopLossActive
                      ? `${retentionDelta >= 0 ? '+' : ''}${retentionDelta.toFixed(1)}% vs 基线`
                      : undefined
                  }
                  deltaPositive={retentionDelta >= 0}
                  subText={`DDL: ${formatSimTime(examTime)}`}
                />
                <RadialGauge
                  label="投入期平均编码效率 η"
                  value={currentResult.avgEncodingEfficiency}
                  accentColor="#22d3ee"
                  subText={`慢性债 L: ${currentResult.endChronicDebtL >= 0 ? '+' : ''}${(currentResult.endChronicDebtL * 100).toFixed(1)}%`}
                />
                <RadialGauge
                  label="夜间深睡恢复效率"
                  value={currentResult.deepSleepEfficiency}
                  accentColor="#818cf8"
                  subText={`最低振幅 R_C: ${currentResult.minAmplitude.toFixed(2)}`}
                />
                <RadialGauge
                  label="崩溃 / 反噬风险指数"
                  value={Math.min(100, (currentResult.crashMinutes / 360) * 100)}
                  accentColor={currentResult.crashMinutes > 60 ? '#f43f5e' : '#34d399'}
                  subText={`崩溃时长 ${(currentResult.crashMinutes / 60).toFixed(1)} h`}
                />
              </div>
            </section>

            {/* Real-time Physiological Warnings */}
            <section className="grid gap-2.5 md:grid-cols-2">
              {currentResult.warnings.map((w) => (
                <div
                  key={w.id}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                    w.severity === 'critical'
                      ? 'border-rose-500/40 bg-rose-950/30 text-rose-100'
                      : w.severity === 'warning'
                        ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
                        : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                  }`}
                >
                  {w.severity === 'info' ? (
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <ShieldAlert
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        w.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                  )}
                  <div>
                    <div className="font-bold">{w.title}</div>
                    <div className="mt-0.5 text-[11px] opacity-85">{w.detail}</div>
                  </div>
                </div>
              ))}
            </section>
          </div>

          {/* Right 4 cols */}
          <aside className="biotech-instrument flex flex-col rounded-2xl p-4 lg:col-span-4">
            <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-950/85 p-1 text-[10.5px] font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('caffeine-ddl')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition cursor-pointer ${
                  activeTab === 'caffeine-ddl'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Zap className="h-3 w-3" />
                精力调度
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('kss')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition cursor-pointer ${
                  activeTab === 'kss'
                    ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Brain className="h-3 w-3" />
                体感校准
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('memory')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition cursor-pointer ${
                  activeTab === 'memory'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Database className="h-3 w-3" />
                产品记忆
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('wearable')}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition cursor-pointer ${
                  activeTab === 'wearable'
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Watch className="h-3 w-3" />
                穿戴(可选)
              </button>
            </div>

            <div className="flex-1">
              {activeTab === 'caffeine-ddl' && (
                <ControlDock
                  modulators={modulators}
                  effortBlocks={effortBlocks}
                  cutoffHour={currentResult.cutoffHour}
                  drainRate={params.drainRate}
                  examTime={examTime}
                  totalStudyHours={totalStudyHours}
                  isStopLossActive={isStopLossActive}
                  currentResult={currentResult}
                  baselineResult={baselineResult}
                  onAddModulator={handleAddModulator}
                  onMoveModulator={handleMoveModulator}
                  onRemoveModulator={handleRemoveModulator}
                  onUpdateEffortBlock={handleUpdateEffortBlock}
                  onChangeExamTime={(t) => handleExamOrHoursChange(t, totalStudyHours)}
                  onChangeStudyHours={(h) => handleExamOrHoursChange(examTime, h)}
                  onToggleStopLoss={handleToggleStopLoss}
                />
              )}

              {activeTab === 'wearable' && (
                <WearableImportPanel
                  importedRecords={importedRecords}
                  onApplyWearableRecords={handleApplyWearable}
                />
              )}

              {activeTab === 'kss' && (
                <KssCalibrationPanel
                  probeTime={probeTime}
                  predictedKssAtProbe={predictedKssAtProbe}
                  params={params}
                  uncertainty={uncertainty}
                  lastPvtResult={lastPvtResult}
                  latestFeedback={
                    memoryStore.feedbackLogs?.[memoryStore.feedbackLogs.length - 1] ?? null
                  }
                  onChangeProbeTime={setProbeTime}
                  onSubmitRichFeel={handleSubmitRichFeel}
                  onSubmitSelfSleep={handleSubmitSelfSleep}
                  onSubmitPvt={handleSubmitPvt}
                />
              )}

              {activeTab === 'memory' && (
                <RhythmMemoryPanel
                  memoryStore={memoryStore}
                  driftComparison={driftComparison}
                  onSimulateWatchFree={handleSimulateWatchFree}
                  onSimulatePrecipitation={handleSimulatePrecipitation}
                  onSimulateChronicDebt={handleSimulateChronicDebt}
                  onSimulateScheduleShift={handleSimulateScheduleShift}
                  onClearDriftComparison={() => setDriftComparison(null)}
                  onImportMemory={handleImportMemory}
                  onClearMemory={handleClearMemory}
                />
              )}
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[10.5px] text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                5 状态 + 5 参数统一状态空间核，与 Remotion 视频共享。
              </span>
            </div>
          </aside>
        </div>
      </div>

      {/* Modals & Drawers */}
      <ColdStartModal
        isOpen={isColdStartOpen}
        params={params}
        uncertainty={uncertainty}
        sleepBlocks={sleepBlocks}
        modulators={modulators}
        effortBlocks={effortBlocks}
        onClose={() => setIsColdStartOpen(false)}
        onApply={(nextP, nextU) => {
          commitEpoch(nextP, nextU, 'cold_start', '30秒冷启动问卷初值定标', 0);
          if (isStopLossActive) {
            const opt = optimizeDdlSchedule(nextP, examTime, totalStudyHours);
            setSleepBlocks(opt.sleepBlocks);
            setModulators(opt.modulators);
            setEffortBlocks(opt.effortBlocks);
          }
        }}
      />

      <BenchmarkModal
        isOpen={isBenchmarkOpen}
        onClose={() => setIsBenchmarkOpen(false)}
      />

      <EquationsDrawer
        isOpen={isEquationsOpen}
        params={params}
        onClose={() => setIsEquationsOpen(false)}
      />
    </div>
  );
}

export default App;
