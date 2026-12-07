import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type BehavioralAnchorKind,
  type BehavioralCalibrationOutput,
  type BlindSpotAlert,
  type CampusDrinkItem,
  type ExportIcsOptions,
  type NapPlanItem,
  type PvtSummary,
  type SandboxInputContract,
  type SandboxOutputContract,
  type ScheduleTaskItem,
  type StimulantDrinkItem,
  type StimulantDrinkKind,
  type UnifiedUserBackupContract,
  applyIncrementalEpoch,
  calibrateColdStart,
  calibrateFromBehavioralAnchor,
  calibrateWithPvt,
  computeAverageBandWidth,
  computeConfidenceBand,
  createUniversalDefaultSandbox,
  evaluateSandbox,
  exportPlacementsToIcs,
  parseIcsToLockedTasks,
  parseScheduleFromNaturalLanguage,
  parseUserBackup,
  sandboxToModulators,
  serializeUserBackup,
} from '../../core';
import type { OnboardingCalibrationPayload } from '../onboarding/adaptiveQuestionnaire';
import { formatFriendlyCalibrationCopy } from '../utils/plainCopy';
import {
  getLocalDateIso,
  getLocalHourDecimal,
  getLocalTzOffsetHours,
} from '../utils/timeFormat';

const STORAGE_KEY = 'neuropace.app.sandbox.v1';
const ONBOARDING_KEY = 'neuropace.app.onboarding.v1';

function loadOnboardingCompleted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) === 'done';
  } catch {
    return false;
  }
}

function loadInitialSandbox(): SandboxInputContract {
  const now = new Date();
  const todayIso = getLocalDateIso(now);
  const liveHour = getLocalHourDecimal(now);
  const fallback = createUniversalDefaultSandbox(todayIso, liveHour);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = parseUserBackup(raw);
    if (!parsed || !parsed.lastSandboxInput) return fallback;
    return {
      ...parsed.lastSandboxInput,
      anchorDateIso: todayIso,
      nowHour: liveHour,
      memoryStore: parsed.memoryStore,
      stimulantPlugin: parsed.lastSandboxInput.stimulantPlugin ?? { enabled: false, drinks: [] },
    };
  } catch {
    return fallback;
  }
}

export interface CalibrationFeedbackToast {
  kind: BehavioralAnchorKind;
  deltaSummary: string;
  explanation: string;
  timestamp: number;
}

export function useNeuroPaceStore() {
  const [input, setInput] = useState<SandboxInputContract>(() => loadInitialSandbox());
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(() =>
    loadOnboardingCompleted()
  );
  const [isLiveTime, setIsLiveTime] = useState(true);
  const [systemClock, setSystemClock] = useState<Date>(() => new Date());
  const [lastCalibration, setLastCalibration] = useState<CalibrationFeedbackToast | null>(null);

  const output: SandboxOutputContract = useMemo(() => evaluateSandbox(input), [input]);

  // 实时同步系统时钟（每 15 秒刷新，并在页面重新聚焦或从后台唤醒时立即校准）
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setSystemClock(now);
      if (isLiveTime) {
        const nextIso = getLocalDateIso(now);
        const nextHour = getLocalHourDecimal(now);
        setInput((prev) => {
          if (prev.anchorDateIso === nextIso && prev.nowHour === nextHour) return prev;
          return {
            ...prev,
            anchorDateIso: nextIso,
            nowHour: nextHour,
          };
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };

    const timer = window.setInterval(tick, 15_000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isLiveTime]);

  useEffect(() => {
    try {
      const { memoryStore, ...rest } = input;
      const backup: UnifiedUserBackupContract = {
        schemaVersion: '1.0',
        exportedAt: new Date().toISOString(),
        memoryStore,
        lastSandboxInput: rest,
      };
      window.localStorage.setItem(STORAGE_KEY, serializeUserBackup(backup));
    } catch {
      // Ignore storage quota errors
    }
  }, [input]);

  const setNowHour = useCallback((nowHour: number) => {
    setIsLiveTime(false);
    setInput((prev) => ({
      ...prev,
      nowHour: Math.max(0, Math.min(71.5, Number(nowHour.toFixed(2)))),
    }));
  }, []);

  const syncToNow = useCallback(() => {
    const now = new Date();
    setSystemClock(now);
    setIsLiveTime(true);
    setInput((prev) => ({
      ...prev,
      anchorDateIso: getLocalDateIso(now),
      nowHour: getLocalHourDecimal(now),
    }));
  }, []);

  const updateSleepBlock = useCallback(
    (dayIndex: 0 | 1 | 2, bedHourLocal: number, durationHours: number) => {
      setInput((prev) => {
        const nextBlocks = [...prev.sleepBlocks];
        const baseDay = dayIndex * 24;
        const start = baseDay + bedHourLocal;
        const end = start + durationHours;
        if (nextBlocks[dayIndex]) {
          nextBlocks[dayIndex] = { ...nextBlocks[dayIndex], start, end };
        } else {
          nextBlocks.push({
            id: `sleep-d${dayIndex + 1}`,
            start,
            end,
            label: `第${dayIndex + 1}夜睡眠`,
          });
        }
        return { ...prev, sleepBlocks: nextBlocks };
      });
    },
    []
  );

  const updateSleepBlockRange = useCallback((blockId: string, start: number, end: number) => {
    setInput((prev) => ({
      ...prev,
      sleepBlocks: prev.sleepBlocks.map((sb) =>
        sb.id === blockId ? { ...sb, start, end } : sb
      ),
    }));
  }, []);

  const addTask = useCallback((task: Omit<ScheduleTaskItem, 'id'>) => {
    const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setInput((prev) => ({
      ...prev,
      tasks: [...prev.tasks, { ...task, id }],
    }));
  }, []);

  const updateTask = useCallback(
    (taskId: string, patch: Partial<Omit<ScheduleTaskItem, 'id'>>) => {
      setInput((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      }));
    },
    []
  );

  const addTasks = useCallback((tasks: ScheduleTaskItem[]) => {
    if (tasks.length === 0) return;
    setInput((prev) => ({
      ...prev,
      tasks: [...prev.tasks, ...tasks],
    }));
  }, []);

  const removeTask = useCallback((taskId: string) => {
    setInput((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  }, []);

  const toggleTaskFixed = useCallback((taskId: string) => {
    setInput((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, is_fixed: !t.is_fixed } : t)),
    }));
  }, []);

  const applyOptimizedSchedule = useCallback(() => {
    setInput((prev) => {
      const optimizedMap = new Map(output.optimizedPlacements.map((p) => [p.taskId, p]));
      return {
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.is_fixed) return t;
          const opt = optimizedMap.get(t.id);
          return opt ? { ...t, start_time: opt.start_hour } : t;
        }),
      };
    });
  }, [output.optimizedPlacements]);

  const addNap = useCallback((startHour: number, durationMin = 20, label?: string) => {
    const cleanDur = Math.round(Math.max(10, Math.min(180, durationMin)));
    const item: NapPlanItem = {
      id: `nap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      start_hour: Number(startHour.toFixed(2)),
      duration_min: cleanDur,
      label: label ?? `${cleanDur}分钟小睡`,
    };
    setInput((prev) => ({
      ...prev,
      naps: [...prev.naps, item],
    }));
  }, []);

  const updateNap = useCallback(
    (napId: string, startHour: number, durationMin: number, label?: string) => {
      const cleanDur = Math.round(Math.max(10, Math.min(180, durationMin)));
      setInput((prev) => ({
        ...prev,
        naps: prev.naps.map((n) =>
          n.id === napId
            ? {
                ...n,
                start_hour: Number(startHour.toFixed(2)),
                duration_min: cleanDur,
                label: label ?? `${cleanDur}分钟小睡`,
              }
            : n
        ),
      }));
    },
    []
  );

  const removeNap = useCallback((napId: string) => {
    setInput((prev) => ({
      ...prev,
      naps: prev.naps.filter((n) => n.id !== napId),
    }));
  }, []);

  const toggleStimulantPlugin = useCallback((enabled?: boolean) => {
    setInput((prev) => ({
      ...prev,
      stimulantPlugin: {
        ...prev.stimulantPlugin,
        enabled: enabled !== undefined ? enabled : !prev.stimulantPlugin.enabled,
      },
    }));
  }, []);

  const addStimulantDrink = useCallback((drink: Omit<StimulantDrinkItem, 'id'>) => {
    const id = `stim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setInput((prev) => ({
      ...prev,
      stimulantPlugin: {
        enabled: true,
        drinks: [...prev.stimulantPlugin.drinks, { ...drink, id }],
      },
    }));
  }, []);

  const addCampusDrink = useCallback((drink: CampusDrinkItem, timeHour: number) => {
    const mappedKind: StimulantDrinkKind =
      drink.category === 'tea'
        ? 'strong_tea'
        : drink.category === 'milk_tea'
          ? 'milk_tea'
          : drink.category === 'energy'
            ? 'energy'
            : 'coffee';
    const id = `stim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setInput((prev) => ({
      ...prev,
      stimulantPlugin: {
        enabled: true,
        drinks: [
          ...prev.stimulantPlugin.drinks,
          {
            id,
            time_hour: Number(Math.max(0, Math.min(71.5, timeHour)).toFixed(2)),
            kind: mappedKind,
            mg: drink.mg,
            label: `${drink.brand}·${drink.name}`,
          },
        ],
      },
    }));
  }, []);

  const removeStimulantDrink = useCallback((drinkId: string) => {
    setInput((prev) => ({
      ...prev,
      stimulantPlugin: {
        ...prev.stimulantPlugin,
        drinks: prev.stimulantPlugin.drinks.filter((d) => d.id !== drinkId),
      },
    }));
  }, []);

  const recordBehavioralAnchor = useCallback(
    (kind: BehavioralAnchorKind, hour?: number) => {
      const eventHour = hour ?? (isLiveTime ? getLocalHourDecimal() : input.nowHour);
      const result = calibrateFromBehavioralAnchor(
        {
          kind,
          hour: eventHour,
        },
        input.memoryStore,
        input
      );
      setInput((prev) => ({
        ...prev,
        memoryStore: result.store,
      }));
      const usedCaffeineBranch = result.deltaSummary.includes('t₁/₂');
      const friendly = formatFriendlyCalibrationCopy(
        kind,
        result.store.params,
        usedCaffeineBranch
      );
      const toast: CalibrationFeedbackToast = {
        kind,
        deltaSummary: friendly.summary,
        explanation: friendly.explanation,
        timestamp: Date.now(),
      };
      setLastCalibration(toast);
      return toast;
    },
    [input, isLiveTime]
  );

  const recordPvtCalibration = useCallback(
    (
      rtMsList: number[],
      subjectiveKss: number,
      behavioralAnchor?: BehavioralAnchorKind | null
    ): {
      beforeBand: number;
      afterBand: number;
      beforeMaturity: number;
      afterMaturity: number;
      pvtSummary: PvtSummary;
      blindSpot: BlindSpotAlert;
      anchorResult: BehavioralCalibrationOutput | null;
    } => {
      const eventHour = isLiveTime ? getLocalHourDecimal() : input.nowHour;
      const mods = sandboxToModulators(input);
      const beforeBandObj = computeConfidenceBand(
        input.memoryStore.params,
        input.memoryStore.uncertainty,
        input.sleepBlocks,
        mods,
        [],
        72,
        0.5
      );
      const beforeBand = Number(
        (computeAverageBandWidth(beforeBandObj.low, beforeBandObj.high) / 2).toFixed(1)
      );
      const beforeMaturity = input.memoryStore.maturityScore;

      const pvtRes = calibrateWithPvt(
        eventHour,
        rtMsList,
        input.memoryStore.params,
        input.memoryStore.uncertainty,
        input.sleepBlocks,
        mods,
        '15s微版PVT',
        [],
        subjectiveKss
      );

      const afterBandObj = computeConfidenceBand(
        pvtRes.params,
        pvtRes.uncertainty,
        input.sleepBlocks,
        mods,
        [],
        72,
        0.5
      );
      let afterBand = Number(
        Math.min(
          beforeBand,
          Math.max(2.0, computeAverageBandWidth(afterBandObj.low, afterBandObj.high) / 2)
        ).toFixed(1)
      );

      let nextStore = applyIncrementalEpoch(input.memoryStore, {
        nextParams: pvtRes.params,
        nextUncertainty: pvtRes.uncertainty,
        source: 'pvt',
        summary: `15s PVT (${pvtRes.pvtSummary.meanRtMs}ms${pvtRes.blindSpot.isBlindSpot ? ' · 盲区上修' : ''})`,
        daysElapsed: 1,
        observationsAdded: 1,
        bandHalfWidth: afterBand,
      });

      let anchorResult: BehavioralCalibrationOutput | null = null;
      if (behavioralAnchor) {
        const draftInput: SandboxInputContract = { ...input, memoryStore: nextStore };
        anchorResult = calibrateFromBehavioralAnchor(
          { kind: behavioralAnchor, hour: eventHour },
          nextStore,
          draftInput
        );
        nextStore = anchorResult.store;
        afterBand = Number(Math.max(2.0, afterBand * 0.92).toFixed(1));
      }

      setInput((prev) => ({
        ...prev,
        memoryStore: nextStore,
      }));

      return {
        beforeBand,
        afterBand,
        beforeMaturity,
        afterMaturity: nextStore.maturityScore,
        pvtSummary: pvtRes.pvtSummary,
        blindSpot: pvtRes.blindSpot,
        anchorResult,
      };
    },
    [input, isLiveTime]
  );

  const parseNaturalLanguage = useCallback(
    async (text: string) => {
      return parseScheduleFromNaturalLanguage(text, input.anchorDateIso, input.nowHour);
    },
    [input.anchorDateIso, input.nowHour]
  );

  const importIcsText = useCallback(
    (icsText: string) => {
      const imported = parseIcsToLockedTasks(icsText, input.anchorDateIso, {
        horizonDays: 3,
        tzOffsetHours: getLocalTzOffsetHours(),
      });
      if (imported.length > 0) {
        setInput((prev) => ({
          ...prev,
          tasks: [...prev.tasks, ...imported],
        }));
      }
      return imported;
    },
    [input.anchorDateIso]
  );

  const exportIcsText = useCallback(
    (options?: ExportIcsOptions) => {
      return exportPlacementsToIcs(output.placements, output.napPatches, input.anchorDateIso, {
        includeFixedTasks: true,
        includeNaps: true,
        includeAlarms: true,
        caffeineCutoffHour:
          options?.caffeineCutoffHour !== undefined
            ? options.caffeineCutoffHour
            : output.stimulantCutoffHour,
        tonightBedtimeHour:
          options?.tonightBedtimeHour !== undefined
            ? options.tonightBedtimeHour
            : output.tonightBedtimeDeadline.latestBedHour,
        bedtimeTargetSummary: output.briefingFacts.targetTaskSummary,
        halfLifeHours: input.memoryStore.params.halfLife,
        ...options,
      });
    },
    [
      output.placements,
      output.napPatches,
      output.stimulantCutoffHour,
      output.tonightBedtimeDeadline.latestBedHour,
      output.briefingFacts.targetTaskSummary,
      input.anchorDateIso,
      input.memoryStore.params.halfLife,
    ]
  );

  const exportBackupJson = useCallback(() => {
    const { memoryStore, ...rest } = input;
    const backup: UnifiedUserBackupContract = {
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      memoryStore,
      lastSandboxInput: rest,
    };
    return serializeUserBackup(backup);
  }, [input]);

  const importBackupJson = useCallback((jsonText: string) => {
    const parsed = parseUserBackup(jsonText);
    if (!parsed) return false;
    const now = new Date();
    setIsLiveTime(true);
    setSystemClock(now);
    setInput((prev) => ({
      ...(parsed.lastSandboxInput ?? prev),
      anchorDateIso: getLocalDateIso(now),
      nowHour: getLocalHourDecimal(now),
      memoryStore: parsed.memoryStore,
      stimulantPlugin: parsed.lastSandboxInput?.stimulantPlugin ?? prev.stimulantPlugin,
    }));
    return true;
  }, []);

  const applyOnboardingProfile = useCallback((payload: OnboardingCalibrationPayload) => {
    setInput((prev) => {
      const nextSleepBlocks = payload.sleepBlocks;
      const nextStimulant = {
        enabled: payload.enableStimulantPlugin,
        drinks: payload.enableStimulantPlugin ? prev.stimulantPlugin.drinks : [],
      };
      const cold = calibrateColdStart(
        payload.coldStartInput,
        prev.memoryStore.params,
        prev.memoryStore.uncertainty,
        nextSleepBlocks,
        [],
        []
      );
      const band = computeConfidenceBand(
        cold.params,
        cold.uncertainty,
        nextSleepBlocks,
        [],
        [],
        72,
        0.5
      );
      const bandHalfWidth = Number(computeAverageBandWidth(band.low, band.high).toFixed(1));
      const nextStore = applyIncrementalEpoch(prev.memoryStore, {
        nextParams: cold.params,
        nextUncertainty: cold.uncertainty,
        source: 'cold_start',
        summary: '完成首次作息调查初始化',
        daysElapsed: 0,
        observationsAdded: payload.answeredCount,
        bandHalfWidth,
        socialJetlagHours: cold.socialJetlagHours,
      });

      let draftInput: SandboxInputContract = {
        ...prev,
        sleepBlocks: nextSleepBlocks,
        stimulantPlugin: nextStimulant,
        memoryStore: nextStore,
      };

      for (const anchor of payload.behavioralAnchors) {
        const res = calibrateFromBehavioralAnchor(anchor, draftInput.memoryStore, draftInput);
        draftInput = { ...draftInput, memoryStore: res.store };
      }

      return draftInput;
    });

    try {
      window.localStorage.setItem(ONBOARDING_KEY, 'done');
    } catch {
      // Ignore storage quota errors
    }
    setHasCompletedOnboarding(true);
    setLastCalibration(null);
  }, []);

  const skipOnboarding = useCallback(() => {
    try {
      window.localStorage.setItem(ONBOARDING_KEY, 'done');
    } catch {
      // Ignore storage quota errors
    }
    setHasCompletedOnboarding(true);
  }, []);

  const reopenOnboarding = useCallback(() => {
    setHasCompletedOnboarding(false);
  }, []);

  const resetSandbox = useCallback(() => {
    const now = new Date();
    const fresh = createUniversalDefaultSandbox(
      getLocalDateIso(now),
      getLocalHourDecimal(now)
    );
    setSystemClock(now);
    setIsLiveTime(true);
    setInput(fresh);
    setLastCalibration(null);
  }, []);

  return {
    input,
    output,
    hasCompletedOnboarding,
    isLiveTime,
    systemClock,
    lastCalibration,
    applyOnboardingProfile,
    skipOnboarding,
    reopenOnboarding,
    setNowHour,
    syncToNow,
    updateSleepBlock,
    updateSleepBlockRange,
    addTask,
    updateTask,
    addTasks,
    removeTask,
    toggleTaskFixed,
    applyOptimizedSchedule,
    addNap,
    updateNap,
    removeNap,
    toggleStimulantPlugin,
    addStimulantDrink,
    addCampusDrink,
    removeStimulantDrink,
    recordBehavioralAnchor,
    recordPvtCalibration,
    parseNaturalLanguage,
    importIcsText,
    exportIcsText,
    exportBackupJson,
    importBackupJson,
    resetSandbox,
  };
}

export type NeuroPaceStore = ReturnType<typeof useNeuroPaceStore>;
