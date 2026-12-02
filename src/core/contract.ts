import { createDiagCov5 } from './ekf';
import { clamp } from './physiology';
import {
  createInitialRhythmMemory,
  parseRhythmMemoryJson,
} from './rhythmMemory';
import type {
  ChronotypeParams,
  EnergyModulatorEvent,
  ParameterUncertainty,
  RhythmMemoryStore,
  SimulationResult,
  SimulationWarning,
  SleepBlock,
} from './types';

export type CognitiveLoadLevel = 1 | 2 | 3;

export interface ScheduleTaskItem {
  id: string;
  title: string;
  /** true=早八/固定会议等不可移动锁定锚点；false=可由引擎排程的弹性待办 */
  is_fixed: boolean;
  /** 相对仿真 Day1 00:00 的开始时间 (小时, 0-72)，弹性任务可为空 */
  start_time?: number;
  /** 任务持续时长 (分钟, 15-480) */
  duration_min: number;
  /** 1=低脑力/事务整理, 2=常规输出/沟通, 3=高脑力攻坚/深度思考 */
  cognitive_load: CognitiveLoadLevel;
  /** 最晚截止时刻 (小时, 0-72, 可选) */
  deadline_hour?: number;
  source?: 'manual' | 'ics' | 'ai';
}

export interface NapPlanItem {
  id: string;
  /** 相对 Day1 00:00 的开始时刻 (小时) */
  start_hour: number;
  /** 建议 20min 浅泄压；>25min 容易产生睡眠惰性 */
  duration_min: number;
  label?: string;
}

export type StimulantDrinkKind = 'coffee' | 'strong_tea' | 'milk_tea' | 'energy';

export interface StimulantDrinkItem {
  id: string;
  /** 相对 Day1 00:00 的饮用时刻 (小时) */
  time_hour: number;
  kind: StimulantDrinkKind;
  mg: number;
  label: string;
}

export interface StimulantPluginConfig {
  /** 主体普适化：默认 false，仅在界面开启「+ 添加提神饮品」插件时生效 */
  enabled: boolean;
  drinks: StimulantDrinkItem[];
}

export interface SandboxInputContract {
  schemaVersion: '1.0';
  /** 仿真第 1 天对应的公历日期 (YYYY-MM-DD) */
  anchorDateIso: string;
  /** 当前时刻（相对 Day1 00:00，范围 0-72，用于手机端即时决策） */
  nowHour: number;
  sleepBlocks: SleepBlock[];
  naps: NapPlanItem[];
  tasks: ScheduleTaskItem[];
  stimulantPlugin: StimulantPluginConfig;
  extraModulators?: EnergyModulatorEvent[];
  memoryStore: RhythmMemoryStore;
}

export interface ScheduledTaskPlacement {
  taskId: string;
  title: string;
  is_fixed: boolean;
  cognitive_load: CognitiveLoadLevel;
  start_hour: number;
  end_hour: number;
  avgAlertness: number;
  minAlertness: number;
  fitStatus: 'optimal' | 'acceptable' | 'mismatch_risk';
  reason: string;
}

export interface BedtimeDeadlineResult {
  targetTaskId?: string;
  targetTaskTitle?: string;
  targetStartHour?: number;
  /** 今晚最晚入睡时刻 (24h 制，如 23.5 表示 23:30，>=24 表示次日凌晨) */
  latestBedHour: number;
  recommendedSleepHours: number;
  predictedAlertnessAtTarget: number;
  reason: string;
}

export interface NapPatchRecommendation {
  start_hour: number;
  duration_min: 20;
  /** 小睡结束 2 小时后相比不睡的认知算力净收益 (%) */
  alertnessGainAfter2h: number;
  /** 相比 50 分钟深睡少受的醒后 30m 睡眠惰性跌幅 (%) */
  vs50mInertiaDrop: number;
  /** 相比 50 分钟小睡少损的今晚深睡恢复率 (%) */
  vs50mBedtimePenaltyPct: number;
  betweenFixedAnchors: boolean;
  reason: string;
}

export interface ImmediateDecisionReport {
  nowHour: number;
  currentAlertness: number;
  currentBandHalfWidth: number;
  canNapNow: {
    recommended: boolean;
    maxDurationMin: number;
    reason: string;
  };
  canTakeStimulantNow: {
    allowed: boolean;
    sleepImpactPct: number;
    cutoffHour: number | null;
    reason: string;
  };
  next12hTrend: Array<{
    t: number;
    clock: string;
    alertness: number;
    alertnessLow: number;
    alertnessHigh: number;
    isSleeping: boolean;
  }>;
}

export interface TacticalBriefingFacts {
  nowClock: string;
  currentAlertnessPct: number;
  bandHalfWidthPct: number;
  chronotypeClock: string;
  tonightLatestBedClock: string;
  targetTaskSummary: string;
  topMismatchSummary: string | null;
  topNapPatchSummary: string | null;
  stimulantEnabled: boolean;
  stimulantCutoffClock: string | null;
  /** 严格防幻觉白名单：AI 顾问只允许提及此列表中的 HH:MM 时刻 */
  allowedClocks: string[];
}

export interface SandboxOutputContract {
  schemaVersion: '1.0';
  timeline: SimulationResult;
  placements: ScheduledTaskPlacement[];
  optimizedPlacements: ScheduledTaskPlacement[];
  mismatchAlerts: ScheduledTaskPlacement[];
  tonightBedtimeDeadline: BedtimeDeadlineResult;
  napPatches: NapPatchRecommendation[];
  immediateDecision: ImmediateDecisionReport;
  stimulantCutoffHour: number | null;
  warnings: SimulationWarning[];
  briefingFacts: TacticalBriefingFacts;
}

export interface UnifiedUserBackupContract {
  schemaVersion: '1.0';
  exportedAt: string;
  memoryStore: RhythmMemoryStore;
  lastSandboxInput?: Omit<SandboxInputContract, 'memoryStore'>;
}

export function createUniversalDefaultParams(): ChronotypeParams {
  return {
    phi: 4.1,
    tauI: 18.2,
    tauD: 4.2,
    halfLife: 5.0,
    sleepQuality: 0.98,
    sensitivity: 1.0,
    drainRate: 1.0,
    circadianAmplitude: 1.0,
    chronicDebtL: 0.02,
    forgettingRate: 1.0,
    weightKg: 65,
    personalProfile: {
      subjectiveBiasKss: 0,
      mealDipGain: 1.0,
      napEfficiencyGain: 1.0,
      exerciseGain: 1.0,
      stressSensitivityGain: 1.0,
      caffeineSleepSensitivity: 1.0,
    },
  };
}

export function createUniversalDefaultUncertainty(): ParameterUncertainty {
  const sigmas: [number, number, number, number, number] = [1.25, 1.5, 0.9, 0.26, 0.2];
  return {
    sigmaPhi: sigmas[0],
    sigmaHalfLife: sigmas[1],
    sigmaTauD: sigmas[2],
    sigmaDrainRate: sigmas[3],
    sigmaSensitivity: sigmas[4],
    cov5x5: createDiagCov5(sigmas),
    stage: 0,
    kssCheckIns: [],
    pvtCheckIns: [],
    uncertaintyHistory: [{ label: '群体默认先验', width: 28.0 }],
  };
}

/**
 * 普适化默认起步沙盒：无手表、无咖啡干扰，聚焦「睡眠节律 + 科学小睡 + 锁定/弹性待办」
 */
export function createUniversalDefaultSandbox(
  anchorDateIso = '2026-12-02',
  nowHour = 13.5
): SandboxInputContract {
  const params = createUniversalDefaultParams();
  const uncertainty = createUniversalDefaultUncertainty();
  const memoryStore = createInitialRhythmMemory(params, uncertainty, 14.0);

  return {
    schemaVersion: '1.0',
    anchorDateIso,
    nowHour: clamp(nowHour, 0, 71.5),
    sleepBlocks: [
      { id: 'slp-prev', start: 0.0, end: 7.5, label: '昨晚睡眠恢复' },
      { id: 'slp-n1', start: 23.5, end: 31.0, label: '今晚睡眠窗' },
      { id: 'slp-n2', start: 47.5, end: 55.0, label: '明晚睡眠窗' },
    ],
    naps: [],
    tasks: [
      {
        id: 't-fixed-1',
        title: '早八专业课（锁定）',
        is_fixed: true,
        start_time: 32.0, // D2 08:00
        duration_min: 100,
        cognitive_load: 3,
        source: 'manual',
      },
      {
        id: 't-fixed-2',
        title: '下午项目例会（锁定）',
        is_fixed: true,
        start_time: 14.0, // D1 14:00
        duration_min: 90,
        cognitive_load: 2,
        source: 'manual',
      },
      {
        id: 't-flex-1',
        title: '高难核心方案设计',
        is_fixed: false,
        start_time: 21.0, // 晚上疲惫段硬磕高难任务 -> 质检仪自动标出
        duration_min: 90,
        cognitive_load: 3,
        deadline_hour: 46,
        source: 'manual',
      },
      {
        id: 't-flex-2',
        title: '常规邮件与进度整理',
        is_fixed: false,
        start_time: 16.5, // 下午节律巅峰期做杂活 -> 提示让位给高脑力任务
        duration_min: 60,
        cognitive_load: 1,
        deadline_hour: 23,
        source: 'manual',
      },
    ],
    stimulantPlugin: {
      enabled: false,
      drinks: [],
    },
    extraModulators: [],
    memoryStore,
  };
}

function coerceLoadLevel(raw: unknown): CognitiveLoadLevel {
  const n = Math.round(Number(raw));
  if (n >= 3) return 3;
  if (n <= 1) return 1;
  return 2;
}

/**
 * 容错校验输入端 AI 返回的结构化任务数组或包裹对象 ({ tasks: [...] })
 */
export function validateAiParsedTasksJson(raw: unknown): {
  tasks: ScheduleTaskItem[];
  warnings: string[];
} {
  const warnings: string[] = [];
  let rawList: unknown[] = [];

  if (Array.isArray(raw)) {
    rawList = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.tasks)) rawList = obj.tasks;
    else if (Array.isArray(obj.events)) rawList = obj.events;
    else if (typeof obj.title === 'string') rawList = [obj];
  }

  if (rawList.length === 0) {
    return { tasks: [], warnings: ['未从输入 JSON 中识别出有效待办条目'] };
  }

  const tasks: ScheduleTaskItem[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    const title = rawTitle || `未命名事项 #${i + 1}`;

    let isFixed = Boolean(rec.is_fixed);
    let startTime =
      typeof rec.start_time === 'number' && Number.isFinite(rec.start_time)
        ? Number(clamp(rec.start_time, 0, 71.5).toFixed(2))
        : undefined;

    if (isFixed && startTime === undefined) {
      isFixed = false;
      warnings.push(`锁定事项「${title}」缺少 start_time，已安全降级为弹性待办`);
    }

    const rawDur = Number(rec.duration_min ?? 60);
    const durationMin = Math.round(clamp(Number.isFinite(rawDur) ? rawDur : 60, 15, 480));
    const cognitiveLoad = coerceLoadLevel(rec.cognitive_load ?? 2);
    const deadlineHour =
      typeof rec.deadline_hour === 'number' && Number.isFinite(rec.deadline_hour)
        ? Number(clamp(rec.deadline_hour, 1, 72).toFixed(2))
        : undefined;

    tasks.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `ai-task-${Date.now()}-${i}`,
      title,
      is_fixed: isFixed,
      start_time: startTime,
      duration_min: durationMin,
      cognitive_load: cognitiveLoad,
      deadline_hour: deadlineHour,
      source: 'ai',
    });
  }

  return { tasks, warnings };
}

export function serializeUserBackup(backup: UnifiedUserBackupContract): string {
  return JSON.stringify(backup, null, 2);
}

export function parseUserBackup(jsonText: string): UnifiedUserBackupContract | null {
  try {
    const raw = JSON.parse(jsonText) as Partial<UnifiedUserBackupContract>;
    if (!raw || raw.schemaVersion !== '1.0' || !raw.memoryStore) return null;
    const validStore = parseRhythmMemoryJson(JSON.stringify(raw.memoryStore));
    if (!validStore) return null;
    return {
      schemaVersion: '1.0',
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
      memoryStore: validStore,
      lastSandboxInput: raw.lastSandboxInput,
    };
  } catch {
    return null;
  }
}
