// Real First-Principles Core Engine Adapter for NeuroPace Swiss Cockpit.
// Single Source of Truth + Individual Chronotype (MSFsc) x Caffeine Metabolism (CYP1A2 t1/2)
// + 5×5 Joseph EKF Calibration & Long-Term Personal Memory (src/core/*).
import { runMonteCarloBenchmark } from '../core/benchmark';
import {
  calibrateColdStart,
  calibrateFromWearable,
} from '../core/calibration';
import { createDiagCov5 } from '../core/ekf';
import { evaluateModulatorsAt } from '../core/modulators';
import {
  calibrateWithRichFeelFeedback,
  createDefaultPersonalProfile,
} from '../core/personalMemory';
import {
  computeAverageBandWidth,
  computeCaffeineMaskFactor,
  computeEffectiveSleepQuality,
} from '../core/physiology';
import {
  applyIncrementalEpoch,
  clearRhythmMemory,
  createInitialRhythmMemory,
  loadRhythmMemory,
  saveRhythmMemory,
} from '../core/rhythmMemory';
import { createDefaultPreset, runSimulation } from '../core/simulator';
import type {
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  RhythmMemoryStore,
  SleepBlock,
  WearableNightRecord,
} from '../core/types';

export type ScenarioId = 'current' | 'optimized' | 'personal';

export type CoffeeTypeId = 'tea' | 'latte' | 'americano' | 'espresso';

export type ChronotypeKey = 'early' | 'standard' | 'owl';
export type MetabolismKey = 'fast' | 'standard' | 'slow';

export interface ChronotypePreset {
  key: ChronotypeKey;
  label: string;
  short: string;
  phi: number;
  clock: string;
}

export interface MetabolismPreset {
  key: MetabolismKey;
  label: string;
  short: string;
  halfLife: number;
  clock: string;
}

export const CHRONOTYPE_PRESETS: readonly ChronotypePreset[] = [
  { key: 'early', label: '早鸟型', short: '早鸟', phi: 2.5, clock: '02:30' },
  { key: 'standard', label: '标准型', short: '标准', phi: 4.0, clock: '04:00' },
  { key: 'owl', label: '夜猫型', short: '夜猫', phi: 5.5, clock: '05:30' },
];

export const METABOLISM_PRESETS: readonly MetabolismPreset[] = [
  { key: 'fast', label: '快代谢', short: '快代谢', halfLife: 3.5, clock: '3.5h' },
  { key: 'standard', label: '标准', short: '标准', halfLife: 5.0, clock: '5.0h' },
  { key: 'slow', label: '慢代谢', short: '慢代谢', halfLife: 7.0, clock: '7.0h' },
];

export function getChronotypePreset(phi: number): ChronotypePreset {
  if (phi < 3.3) return CHRONOTYPE_PRESETS[0];
  if (phi > 4.7) return CHRONOTYPE_PRESETS[2];
  return CHRONOTYPE_PRESETS[1];
}

export function getMetabolismPreset(halfLife: number): MetabolismPreset {
  if (halfLife < 4.25) return METABOLISM_PRESETS[0];
  if (halfLife > 6.0) return METABOLISM_PRESETS[2];
  return METABOLISM_PRESETS[1];
}

export interface CoffeePreset {
  type: CoffeeTypeId;
  label: string;
  doseMg: number;
}

export const COFFEE_PRESETS: CoffeePreset[] = [
  { type: 'tea', label: '茶饮', doseMg: 50 },
  { type: 'latte', label: '拿铁', doseMg: 80 },
  { type: 'americano', label: '美式', doseMg: 120 },
  { type: 'espresso', label: '双份浓缩', doseMg: 200 },
];

export const DAY_NAMES: readonly [string, string, string] = ['今天', '明天', '后天'];
export const DAY_TABS: readonly { idx: 0 | 1 | 2; label: string }[] = [
  { idx: 0, label: '今天 D1' },
  { idx: 1, label: '明天 D2' },
  { idx: 2, label: '后天 D3' },
];

export interface SleepNightConfig {
  id: 'n1' | 'n2';
  nightIndex: 0 | 1;
  label: string;
  bedHour: number; // 21.0 .. 27.5
  duration: number; // 4.0 .. 9.5
}

export interface CoffeeEventItem {
  id: string;
  dayIndex: 0 | 1 | 2;
  hour: number; // 7.0 .. 23.5
  doseMg: number;
  type: CoffeeTypeId;
}

export interface ScheduleState {
  sleepNights: [SleepNightConfig, SleepNightConfig];
  coffeeEvents: CoffeeEventItem[];
  taskMode: 'baseline' | 'optimized';
  keyHour: number; // 60 = 后天 12:00
}

export interface WearableMockSummary {
  source: 'Apple Watch' | '华为手表';
  nights: number;
  avgSleepHours: number;
  deepRatioPct: number;
  remRatioPct: number;
  estimatedTauD: number;
}

export interface FeelingCheckInMock {
  id: string;
  label: string;
  score: number;
  bandAfter: number;
}

export interface CalibrationMockState {
  stage: 0 | 1 | 2 | 3;
  phi: number;
  halfLife: number;
  tauD: number;
  confidenceHalfWidth: number;
  memoryDays: number;
  fitPct: number;
  chronotypeLabel: string;
  coldStartDone: boolean;
  wearable: WearableMockSummary | null;
  checkIns: FeelingCheckInMock[];
  coreParams?: ChronotypeParams;
  coreUncertainty?: ParameterUncertainty;
  memoryStore?: RhythmMemoryStore;
}

export interface CognitiveTaskBlock {
  id: string;
  short: string;
  full: string;
  lane: 0 | 1 | 2;
  cram: [number, number];
  opt: [number, number];
  gain: string;
  fullGain: string;
  risk: string;
  loss: boolean;
  kind: 'peak' | 'moss';
}

export interface TimelinePointMock {
  t: number;
  alertness: number;
  alertnessLow: number;
  alertnessHigh: number;
  focus: number;
  caffeineMgL: number;
  caffeineMg: number;
  fatigueLoad: number;
  naturalWake: number;
  caffeineBoostPct: number;
  isSleeping: boolean;
  isWorking: boolean;
  isCrash: boolean;
}

export interface ResolvedSleepWindow {
  id: 'n1' | 'n2';
  nightIndex: 0 | 1;
  start: number;
  end: number;
  duration: number;
  bedHour: number;
  residualCafMg: number;
  deepSleepRate: number;
  isLateCoffeeImpacted: boolean;
  isShortSleep: boolean;
}

export interface ResolvedCoffeeEvent {
  id: string;
  dayIndex: 0 | 1 | 2;
  hour: number;
  absHour: number;
  doseMg: number;
  type: CoffeeTypeId;
  typeLabel: string;
  isLate: boolean;
}

export interface InsightNoteMock {
  id: string;
  tone: 'positive' | 'warning' | 'critical';
  headline: string;
  detail: string;
}

export interface CustomIntervention {
  id: string;
  tag: string;
  headline: string;
  detail: string;
  metric: string;
  tone: 'orange' | 'cobalt' | 'moss';
  range?: [number, number];
}

export interface SimulationMockOutput {
  points: TimelinePointMock[];
  populationPoints: TimelinePointMock[]; // 群体通用均值参照线 (phi=4.0, t1/2=5.0h)
  baselinePoints: TimelinePointMock[] | null;
  sleepWindows: ResolvedSleepWindow[];
  coffeeEvents: ResolvedCoffeeEvent[];
  cutoffHours: [number, number, number];
  tonightCutoff: number;
  tonightDeepSleepRate: number;
  tonightLateCoffee: boolean;
  tonightShortSleep: boolean;
  savedDeepMinutes: number;
  kpis: {
    keyMomentEnergy: number;
    keyMomentEnergyDelta: number;
    focusEfficiency: number;
    focusEfficiencyDelta: number;
    accuracyPct: number;
    deepSleepRate: number;
    crashHours: number;
  };
  verdict: InsightNoteMock;
  interventions: CustomIntervention[];
}

export interface BenchmarkBinMock {
  label: string;
  baseline: number;
  neuropace: number;
}

export interface BenchmarkMockData {
  sampleCount: number;
  baselineRetention: number;
  neuropaceRetention: number;
  retentionLift: number;
  baselineCrashRate: number;
  neuropaceCrashRate: number;
  bins: BenchmarkBinMock[];
}

export function getCoffeeLabel(type: CoffeeTypeId): string {
  return COFFEE_PRESETS.find((p) => p.type === type)?.label ?? '美式';
}

// 3 staggered Gantt lanes: bars render at exact durations while detached labels never clip or collide.
export const COGNITIVE_TASKS: CognitiveTaskBlock[] = [
  {
    id: 't1',
    short: '架构设计',
    full: '深度架构设计 · 核心方案与边界拆解',
    lane: 0,
    cram: [19.5, 24.5],
    opt: [9.5, 13.5],
    gain: '+14%',
    fullGain: '+14.2%',
    risk: '深夜疲劳段，深度思考效率下降约 28%',
    loss: true,
    kind: 'peak',
  },
  {
    id: 't2',
    short: '方案攻坚',
    full: '核心方案攻坚 · 关键难点与决策评审',
    lane: 1,
    cram: [13.5, 17.5],
    opt: [15.5, 19.0],
    gain: '+12%',
    fullGain: '+11.8%',
    risk: '常规清醒窗口，专注度较平稳',
    loss: false,
    kind: 'peak',
  },
  {
    id: 't3',
    short: '逻辑推演',
    full: '复杂逻辑推演 · 多步骤验证与排错',
    lane: 2,
    cram: [42.0, 47.0],
    opt: [33.5, 37.5],
    gain: '+16%',
    fullGain: '+15.6%',
    risk: '熬夜次日犯困低谷，容易漏掉关键细节',
    loss: true,
    kind: 'moss',
  },
  {
    id: 't4',
    short: '事务复盘',
    full: '常规事务复盘 · 进度同步与问题整理',
    lane: 1,
    cram: [36.0, 40.5],
    opt: [39.5, 43.0],
    gain: '+9%',
    fullGain: '+9.4%',
    risk: '午后轻度波动，适合协作沟通与复盘',
    loss: false,
    kind: 'peak',
  },
  {
    id: 't5',
    short: '信息整理',
    full: '低负荷信息整理 · 资料汇总与终版核对',
    lane: 0,
    cram: [52.5, 57.0],
    opt: [55.5, 59.5],
    gain: '+7%',
    fullGain: '+7.4%',
    risk: '连续晚睡尾段，细节核对易疲劳',
    loss: true,
    kind: 'moss',
  },
];

// Personalized safety cutoff: shifts dynamically from ~13:30 (early + slow) to ~19:30 (owl + fast)!
export function computePersonalizedCutoff(
  bedHour: number,
  phi: number,
  halfLife: number
): number {
  const naturalBed = phi + 19.5; // Early(2.5)->22:00, Standard(4.0)->23:30, Owl(5.5)->01:00
  const anchorBed = bedHour * 0.45 + naturalBed * 0.55;
  const clearanceHours = halfLife * 1.32; // 3.5h->4.6h, 5.0h->6.6h, 7.0h->9.2h
  const raw = anchorBed - clearanceHours;
  const clamped = Math.max(12.5, Math.min(20.0, raw));
  return Math.round(clamped * 2) / 2; // crisp 30-min instrument increments
}

export function createBaselineSchedule(): ScheduleState {
  // Day 1 has an afternoon 16:00 Americano so toggling Fast (3.5h) vs Slow (7.0h) metabolism
  // immediately flips tonight's sleep impact from Safe to Orange Warning!
  return {
    sleepNights: [
      { id: 'n1', nightIndex: 0, label: '今晚 (D1→D2)', bedHour: 25.0, duration: 5.5 },
      { id: 'n2', nightIndex: 1, label: '明晚 (D2→D3)', bedHour: 24.5, duration: 6.0 },
    ],
    coffeeEvents: [
      { id: 'c-d1-1', dayIndex: 0, hour: 16.0, doseMg: 120, type: 'americano' },
      { id: 'c-d2-1', dayIndex: 1, hour: 10.0, doseMg: 120, type: 'americano' },
      { id: 'c-d2-2', dayIndex: 1, hour: 16.5, doseMg: 200, type: 'espresso' },
      { id: 'c-d3-1', dayIndex: 2, hour: 9.5, doseMg: 120, type: 'americano' },
    ],
    taskMode: 'baseline',
    keyHour: 60,
  };
}

export function createOptimizedSchedule(cal?: CalibrationMockState): ScheduleState {
  const phi = cal?.phi ?? 4.0;
  const halfLife = cal?.halfLife ?? 5.0;
  const targetBed = clamp(Math.round((phi + 19.5) * 2) / 2, 22.5, 24.5);
  const safeCut = computePersonalizedCutoff(targetBed, phi, halfLife);
  const safeAfternoon = Math.max(10.0, Math.min(14.5, safeCut - 1.0));
  const morningCup = Math.max(8.5, Math.min(10.5, targetBed - 14.0));

  return {
    sleepNights: [
      { id: 'n1', nightIndex: 0, label: '今晚 (D1→D2)', bedHour: targetBed, duration: 7.5 },
      { id: 'n2', nightIndex: 1, label: '明晚 (D2→D3)', bedHour: targetBed, duration: 7.5 },
    ],
    coffeeEvents: [
      { id: 'c-opt-d1-1', dayIndex: 0, hour: safeAfternoon, doseMg: 80, type: 'latte' },
      { id: 'c-opt-d2-1', dayIndex: 1, hour: morningCup, doseMg: 80, type: 'latte' },
      { id: 'c-opt-d2-2', dayIndex: 1, hour: safeAfternoon, doseMg: 80, type: 'latte' },
      { id: 'c-opt-d3-1', dayIndex: 2, hour: morningCup, doseMg: 80, type: 'latte' },
    ],
    taskMode: 'optimized',
    keyHour: 60,
  };
}

export function cloneSchedule(s: ScheduleState): ScheduleState {
  return {
    sleepNights: [{ ...s.sleepNights[0] }, { ...s.sleepNights[1] }],
    coffeeEvents: s.coffeeEvents.map((e) => ({ ...e })),
    taskMode: s.taskMode,
    keyHour: s.keyHour,
  };
}

// Start with an individualized profile (夜猫型 05:30 / 慢代谢 7.0h) so the dual-line comparison
// against Population Mean (标准 04:00 / 5.0h) and dynamic 14:30-15:00 cutoff shine immediately!
export const INITIAL_CALIBRATION: CalibrationMockState = {
  stage: 2,
  phi: 5.5,
  halfLife: 7.0,
  tauD: 4.1,
  confidenceHalfWidth: 4.8,
  memoryDays: 14,
  fitPct: 91,
  chronotypeLabel: '夜猫型',
  coldStartDone: true,
  wearable: {
    source: 'Apple Watch',
    nights: 14,
    avgSleepHours: 6.7,
    deepRatioPct: 21,
    remRatioPct: 23,
    estimatedTauD: 4.1,
  },
  checkIns: [],
};

export const PERSONALIZED_CALIBRATION: CalibrationMockState = {
  stage: 3,
  phi: 5.5,
  halfLife: 7.0,
  tauD: 3.9,
  confidenceHalfWidth: 2.4,
  memoryDays: 14,
  fitPct: 94,
  chronotypeLabel: '夜猫型',
  coldStartDone: true,
  wearable: {
    source: 'Apple Watch',
    nights: 14,
    avgSleepHours: 6.7,
    deepRatioPct: 21,
    remRatioPct: 23,
    estimatedTauD: 3.9,
  },
  checkIns: [
    { id: 'c1', label: '有点累', score: 6, bandAfter: 4.2 },
    { id: 'c2', label: '状态稳', score: 4, bandAfter: 3.1 },
    { id: 'c3', label: '很清醒', score: 2, bandAfter: 2.4 },
  ],
};

const POPULATION_CALIBRATION: CalibrationMockState = {
  stage: 0,
  phi: 4.0,
  halfLife: 5.0,
  tauD: 4.3,
  confidenceHalfWidth: 14.2,
  memoryDays: 0,
  fitPct: 62,
  chronotypeLabel: '标准型',
  coldStartDone: false,
  wearable: null,
  checkIns: [],
};

export const WEARABLE_MOCK_SAMPLES: Record<'apple' | 'huawei', WearableMockSummary> = {
  apple: {
    source: 'Apple Watch',
    nights: 14,
    avgSleepHours: 6.7,
    deepRatioPct: 21,
    remRatioPct: 23,
    estimatedTauD: 3.9,
  },
  huawei: {
    source: '华为手表',
    nights: 10,
    avgSleepHours: 6.4,
    deepRatioPct: 19,
    remRatioPct: 22,
    estimatedTauD: 4.1,
  },
};

export const FEELING_LEVELS: Array<{ label: string; score: number; hint: string }> = [
  { label: '很清醒', score: 2, hint: '思路清楚，适合推进架构设计与方案攻坚' },
  { label: '状态稳', score: 4, hint: '专注平稳，适合按计划处理复杂逻辑推演' },
  { label: '有点累', score: 6, hint: '轻微疲惫，建议切到事务复盘或信息整理' },
  { label: '比较困', score: 7, hint: '精力走低，建议 20 分钟小睡恢复一下' },
  { label: '非常困', score: 9, hint: '继续硬扛效率极低，建议早点停手休息' },
];

export const BENCHMARK_MOCK_DATA: BenchmarkMockData = {
  sampleCount: 1000,
  baselineRetention: 64.2,
  neuropaceRetention: 83.6,
  retentionLift: 19.4,
  baselineCrashRate: 78.4,
  neuropaceCrashRate: 6.2,
  bins: [
    { label: '45%', baseline: 42, neuropace: 0 },
    { label: '50%', baseline: 96, neuropace: 2 },
    { label: '55%', baseline: 174, neuropace: 8 },
    { label: '60%', baseline: 238, neuropace: 19 },
    { label: '65%', baseline: 206, neuropace: 44 },
    { label: '70%', baseline: 138, neuropace: 98 },
    { label: '75%', baseline: 72, neuropace: 196 },
    { label: '80%', baseline: 26, neuropace: 292 },
    { label: '85%', baseline: 8, neuropace: 234 },
    { label: '90%', baseline: 0, neuropace: 107 },
  ],
};

export function formatHourClock(totalHours: number): string {
  const normalized = ((totalHours % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatBedClock(bedHour: number): string {
  const clock = formatHourClock(bedHour);
  return bedHour >= 24 ? `次日 ${clock}` : clock;
}

export function formatDayClock(totalHours: number): string {
  const day = Math.min(2, Math.max(0, Math.floor(totalHours / 24)));
  return `${DAY_NAMES[day]} ${formatHourClock(totalHours)}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

let cachedBenchmarkData: BenchmarkMockData | null = null;

export function getRealBenchmarkData(): BenchmarkMockData {
  if (cachedBenchmarkData) return cachedBenchmarkData;
  const summary = runMonteCarloBenchmark(1000, 20261130);
  // Map 14 histograms bins [40..96] -> 10 visual buckets matching BenchmarkMockData layout
  const selected = summary.bins.slice(1, 11);
  cachedBenchmarkData = {
    sampleCount: summary.sampleCount,
    baselineRetention: Number(summary.baselineMeanRetention.toFixed(1)),
    neuropaceRetention: Number(summary.neuropaceMeanRetention.toFixed(1)),
    retentionLift: Number(summary.retentionGainPct.toFixed(1)),
    baselineCrashRate: Number(summary.baselineCrashRatePct.toFixed(1)),
    neuropaceCrashRate: Number(summary.neuropaceCrashRatePct.toFixed(1)),
    bins: selected.map((b) => ({
      label: `${Math.round(b.rangeStart)}%`,
      baseline: b.baselineCount,
      neuropace: b.neuropaceCount,
    })),
  };
  return cachedBenchmarkData;
}

const DEFAULT_CORE_PRESET = createDefaultPreset();

function toCoreParams(cal: CalibrationMockState): ChronotypeParams {
  const base = cal.coreParams ?? DEFAULT_CORE_PRESET.params;
  return {
    ...base,
    phi: cal.phi,
    halfLife: cal.halfLife,
    tauD: cal.tauD,
    sleepQuality: base.sleepQuality ?? 0.96,
    personalProfile: base.personalProfile ?? createDefaultPersonalProfile(),
  };
}

function toCoreUncertainty(cal: CalibrationMockState): ParameterUncertainty {
  if (cal.coreUncertainty) return cal.coreUncertainty;
  const scale = clamp(cal.confidenceHalfWidth / 15.0, 0.14, 1.0);
  const sigmas: [number, number, number, number, number] = [
    Number((1.2 * scale).toFixed(3)),
    Number((1.5 * scale).toFixed(3)),
    Number((0.9 * scale).toFixed(3)),
    Number((0.26 * scale).toFixed(3)),
    Number((0.2 * scale).toFixed(3)),
  ];
  return {
    sigmaPhi: sigmas[0],
    sigmaHalfLife: sigmas[1],
    sigmaTauD: sigmas[2],
    sigmaDrainRate: sigmas[3],
    sigmaSensitivity: sigmas[4],
    cov5x5: createDiagCov5(sigmas),
    stage: cal.stage,
    kssCheckIns: cal.checkIns.map((c, idx) => ({
      id: c.id,
      time: 14 + idx * 10,
      observedKss: c.score,
      predictedBefore: c.score,
      predictedAfter: c.score,
      timestampLabel: `D1 ${String(10 + idx).padStart(2, '0')}:00`,
    })),
    pvtCheckIns: [],
    uncertaintyHistory: [{ label: '当前档案', width: cal.confidenceHalfWidth * 2 }],
  };
}

function scheduleToCoreInputs(
  schedule: ScheduleState,
  cal: CalibrationMockState
): {
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
  cutoffHours: [number, number, number];
} {
  // Include baseline D1 early-morning sleep so D1 daytime starts naturally rested
  const wake0 = clamp(cal.phi + 3.2, 6.2, 8.8);
  const sleepBlocks: SleepBlock[] = [
    { id: 'n0-base', start: 0.0, end: wake0, label: '昨晚睡眠恢复' },
    ...schedule.sleepNights.map((sn) => ({
      id: sn.id,
      start: sn.nightIndex * 24 + sn.bedHour,
      end: Math.min(72, sn.nightIndex * 24 + sn.bedHour + sn.duration),
      label: sn.label,
    })),
  ];

  const modulators: EnergyModulatorEvent[] = schedule.coffeeEvents.map((ev) => ({
    id: ev.id,
    kind: 'caffeine',
    time: ev.dayIndex * 24 + ev.hour,
    mg: ev.doseMg,
    label: getCoffeeLabel(ev.type),
    caffeineType: ev.type === 'espresso' ? 'espresso' : 'americano',
  }));

  const isOptTasks = schedule.taskMode === 'optimized';
  const effortBlocks: EffortBlock[] = COGNITIVE_TASKS.map((tk) => {
    const [s, e] = isOptTasks ? tk.opt : tk.cram;
    return {
      id: tk.id,
      start: s,
      end: e,
      label: tk.short,
      intensity: 1.05,
      memoryCoupled: true,
    };
  });

  const cutoff0 = computePersonalizedCutoff(
    schedule.sleepNights[0].bedHour,
    cal.phi,
    cal.halfLife
  );
  const cutoff1 = computePersonalizedCutoff(
    schedule.sleepNights[1].bedHour,
    cal.phi,
    cal.halfLife
  );

  return {
    sleepBlocks,
    modulators,
    effortBlocks,
    cutoffHours: [cutoff0, cutoff1, cutoff1],
  };
}

function runScheduleCore(schedule: ScheduleState, calibration: CalibrationMockState) {
  const coreParams = toCoreParams(calibration);
  const coreUnc = toCoreUncertainty(calibration);
  const { sleepBlocks, modulators, effortBlocks, cutoffHours } = scheduleToCoreInputs(
    schedule,
    calibration
  );

  const simRes = runSimulation({
    params: coreParams,
    uncertainty: coreUnc,
    sleepBlocks,
    modulators,
    effortBlocks,
    examTime: schedule.keyHour,
    durationHours: 72,
    dt: 0.5,
    initialS: 0.34,
  });

  const resolvedCoffees: ResolvedCoffeeEvent[] = schedule.coffeeEvents
    .map((ev) => {
      const absHour = ev.dayIndex * 24 + ev.hour;
      const dayCutoff = cutoffHours[ev.dayIndex];
      return {
        ...ev,
        absHour,
        typeLabel: getCoffeeLabel(ev.type),
        isLate: ev.dayIndex < 2 && ev.hour > dayCutoff,
      };
    })
    .sort((a, b) => a.absHour - b.absHour);

  const vd = Math.max(25, 0.6 * coreParams.weightKg);

  const sleepWindows: ResolvedSleepWindow[] = schedule.sleepNights.map((sn) => {
    const start = sn.nightIndex * 24 + sn.bedHour;
    const end = Math.min(72, start + sn.duration);
    const cafMgL = evaluateModulatorsAt(start, modulators, coreParams).caffeineMgL;
    const residualCafMg = cafMgL * vd;
    const qEff = computeEffectiveSleepQuality(
      coreParams.sleepQuality,
      cafMgL,
      1.0,
      coreParams.personalProfile?.caffeineSleepSensitivity ?? 1.0
    );
    const shortPenalty = clamp((7.2 - sn.duration) / 3.2, 0, 1);
    const deepSleepRate = clamp(
      95 * (qEff / Math.max(0.5, coreParams.sleepQuality)) -
        shortPenalty * 18 -
        (calibration.tauD - 4.0) * 3,
      38,
      96
    );
    const dayLateCup = resolvedCoffees.some((c) => c.dayIndex === sn.nightIndex && c.isLate);
    return {
      id: sn.id,
      nightIndex: sn.nightIndex,
      start,
      end,
      duration: sn.duration,
      bedHour: sn.bedHour,
      residualCafMg,
      deepSleepRate,
      isLateCoffeeImpacted: dayLateCup || residualCafMg > 36,
      isShortSleep: sn.duration < 6.5,
    };
  });

  const taskWindows = effortBlocks.map((b) => ({ id: b.id, start: b.start, end: b.end }));
  const halfWidth = calibration.confidenceHalfWidth;
  let crashSteps = 0;
  let workEffSum = 0;
  let workSteps = 0;
  let keyMomentEnergy = 65;

  const points: TimelinePointMock[] = simRes.points.map((pt) => {
    const t = pt.t;
    const activeSleep = sleepWindows.find((w) => t >= w.start && t <= w.end) ?? null;
    const isSleeping = activeSleep !== null;
    const isWorking = !isSleeping && taskWindows.some((w) => t >= w.start && t <= w.end);

    let sleepDepth = 0;
    if (activeSleep) {
      const s = Math.min(
        clamp((t - activeSleep.start) / 0.75, 0, 1),
        clamp((activeSleep.end - t) / 0.75, 0, 1)
      );
      sleepDepth = 0.5 - 0.5 * Math.cos(Math.PI * s);
    }

    const awakeAlertness = clamp(pt.alertness, 14, 96);
    const sleepAlertness = awakeAlertness * 0.58 + 14;
    const alertness = clamp(
      awakeAlertness * (1 - sleepDepth) + sleepAlertness * sleepDepth,
      14,
      96
    );
    const focus = clamp(pt.retention, 22, 96);
    const isCrash = !isSleeping && (pt.isCrashZone || alertness < 42);
    if (isCrash) crashSteps += 1;
    if (isWorking) {
      workEffSum += pt.encodingEfficiency;
      workSteps += 1;
    }
    if (Math.abs(t - schedule.keyHour) < 0.3) {
      keyMomentEnergy = clamp(alertness * 0.45 + focus * 0.55, 22, 96);
    }

    const localHalf = halfWidth * (1 - sleepDepth * 0.35);
    const maskFrac = 1 - computeCaffeineMaskFactor(pt.caffeineMgL);
    return {
      t,
      alertness,
      alertnessLow: clamp(alertness - localHalf, 6, 98),
      alertnessHigh: clamp(alertness + localHalf, 8, 99),
      focus,
      caffeineMgL: pt.caffeineMgL,
      caffeineMg: pt.caffeineMgL * vd,
      fatigueLoad: clamp(pt.processS * 100, 4, 98),
      naturalWake: clamp(50 + pt.processC * 42, 6, 98),
      caffeineBoostPct: clamp((maskFrac / 0.52) * 100, 0, 95),
      isSleeping,
      isWorking,
      isCrash,
    };
  });

  const night1 = sleepWindows[0];
  return {
    points,
    sleepWindows,
    coffeeEvents: resolvedCoffees,
    cutoffHours,
    tonightCutoff: cutoffHours[0],
    tonightDeepSleepRate: night1.deepSleepRate,
    tonightLateCoffee: night1.isLateCoffeeImpacted,
    tonightShortSleep: night1.isShortSleep,
    keyMomentEnergy,
    focusEfficiency: workSteps > 0 ? workEffSum / workSteps : simRes.avgEncodingEfficiency || 72,
    crashHours: crashSteps * 0.5,
  };
}

export function loadPersistedCalibration(): CalibrationMockState {
  const baseParams = toCoreParams(INITIAL_CALIBRATION);
  const baseUnc = toCoreUncertainty(INITIAL_CALIBRATION);
  try {
    const raw =
      globalThis.localStorage?.getItem('neuropace_rhythm_memory_v4') ??
      globalThis.localStorage?.getItem('neuropace_rhythm_memory_v3');
    if (raw) {
      const store = loadRhythmMemory(baseParams, baseUnc, INITIAL_CALIBRATION.confidenceHalfWidth);
      const halfW =
        store.epochs[store.epochs.length - 1]?.bandHalfWidth ??
        INITIAL_CALIBRATION.confidenceHalfWidth;
      return {
        ...INITIAL_CALIBRATION,
        stage: store.uncertainty.stage || 2,
        phi: store.params.phi,
        halfLife: store.params.halfLife,
        tauD: store.params.tauD,
        confidenceHalfWidth: clamp(Number(halfW.toFixed(1)), 2.2, 15.0),
        memoryDays: Math.max(INITIAL_CALIBRATION.memoryDays, Math.round(store.totalDays)),
        fitPct: clamp(Math.round(store.maturityScore), 62, 98),
        chronotypeLabel: getChronotypePreset(store.params.phi).label,
        checkIns: store.uncertainty.kssCheckIns.map((k) => ({
          id: k.id,
          label: `${k.observedKss}级体感`,
          score: k.observedKss,
          bandAfter: Number(halfW.toFixed(1)),
        })),
        coreParams: store.params,
        coreUncertainty: store.uncertainty,
        memoryStore: store,
      };
    }
  } catch {
    // ignore storage errors
  }
  const initStore = createInitialRhythmMemory(
    baseParams,
    baseUnc,
    INITIAL_CALIBRATION.confidenceHalfWidth
  );
  return {
    ...INITIAL_CALIBRATION,
    coreParams: initStore.params,
    coreUncertainty: initStore.uncertainty,
    memoryStore: initStore,
  };
}

export function resetPersistedCalibration(): CalibrationMockState {
  const baseParams = toCoreParams(INITIAL_CALIBRATION);
  const baseUnc = toCoreUncertainty(INITIAL_CALIBRATION);
  const freshStore = clearRhythmMemory(
    baseParams,
    baseUnc,
    INITIAL_CALIBRATION.confidenceHalfWidth
  );
  return {
    ...INITIAL_CALIBRATION,
    coreParams: freshStore.params,
    coreUncertainty: freshStore.uncertainty,
    memoryStore: freshStore,
  };
}

export function applyRealColdStart(
  prev: CalibrationMockState,
  schedule: ScheduleState,
  input: { phi: number; halfLife: number; chronotypeLabel: string }
): CalibrationMockState {
  const coreP = toCoreParams(prev);
  const coreU = toCoreUncertainty(prev);
  const { sleepBlocks, modulators, effortBlocks } = scheduleToCoreInputs(schedule, prev);
  const cold = calibrateColdStart(
    {
      workBedHour: ((input.phi - 3.5) % 24 + 24) % 24,
      workWakeHour: 7.5,
      freeBedHour: ((input.phi - 3.0) % 24 + 24) % 24,
      freeWakeHour: 9.0,
      rMeqScore: input.phi < 3.6 ? 18 : input.phi > 4.9 ? 9 : 14,
      dailyCups: input.halfLife < 4.5 ? 2 : 1,
      afternoonDisturbance: input.halfLife > 6.0 ? 2 : input.halfLife > 4.6 ? 1 : 0,
      jitterSensitivity: input.halfLife > 6.0 ? 1 : 0,
    },
    coreP,
    coreU,
    sleepBlocks,
    modulators,
    effortBlocks
  );
  // Preserve exact preview phi & halfLife shown to user in ColdStartModal
  const alignedParams: ChronotypeParams = {
    ...cold.params,
    phi: Number(input.phi.toFixed(2)),
    halfLife: Number(input.halfLife.toFixed(2)),
  };
  const nextHalfW = prev.wearable
    ? Math.min(prev.confidenceHalfWidth, 4.8)
    : Number(clamp(cold.uncertainty.uncertaintyHistory.slice(-1)[0]?.width / 2 || 8.4, 3.2, 10.5).toFixed(1));
  const storeBase =
    prev.memoryStore ?? createInitialRhythmMemory(coreP, coreU, prev.confidenceHalfWidth);
  const nextStore = applyIncrementalEpoch(storeBase, {
    nextParams: alignedParams,
    nextUncertainty: cold.uncertainty,
    source: 'cold_start',
    summary: `30s 作息测评 (${input.chronotypeLabel})`,
    daysElapsed: 1,
    observationsAdded: 1,
    bandHalfWidth: nextHalfW,
  });
  saveRhythmMemory(nextStore);

  return {
    ...prev,
    stage: Math.max(prev.stage, 1) as 0 | 1 | 2 | 3,
    phi: alignedParams.phi,
    halfLife: alignedParams.halfLife,
    chronotypeLabel: input.chronotypeLabel,
    coldStartDone: true,
    memoryDays: Math.max(prev.memoryDays, Math.round(nextStore.totalDays)),
    fitPct: Math.max(prev.fitPct, 82),
    confidenceHalfWidth: nextHalfW,
    coreParams: nextStore.params,
    coreUncertainty: nextStore.uncertainty,
    memoryStore: nextStore,
  };
}

export function applyRealWearableImport(
  prev: CalibrationMockState,
  schedule: ScheduleState,
  kind: 'apple' | 'huawei'
): CalibrationMockState {
  const sample = WEARABLE_MOCK_SAMPLES[kind];
  const coreP = toCoreParams(prev);
  const coreU = toCoreUncertainty(prev);
  const { sleepBlocks, modulators, effortBlocks } = scheduleToCoreInputs(schedule, prev);

  const syntheticRecords: WearableNightRecord[] = Array.from(
    { length: Math.min(7, sample.nights) },
    (_, i) => ({
      date: `2026-11-${24 + i}`,
      bedHour: ((prev.phi - 3.8 + 24) % 24),
      wakeHour: ((prev.phi - 3.8 + sample.avgSleepHours) % 24),
      durationHours: sample.avgSleepHours,
      deepRatio: sample.deepRatioPct / 100,
      remRatio: sample.remRatioPct / 100,
      hrNadirHour: prev.phi - 0.15,
      hrvSdnnMs: kind === 'apple' ? 54 : 48,
      source: kind === 'apple' ? 'Apple Health' : '华为运动健康',
    })
  );

  const res = calibrateFromWearable(
    syntheticRecords,
    coreP,
    coreU,
    sleepBlocks,
    modulators,
    effortBlocks
  );
  const nextHalfW =
    prev.checkIns.length > 0 ? Math.min(prev.confidenceHalfWidth, 3.4) : 4.8;
  const storeBase =
    prev.memoryStore ?? createInitialRhythmMemory(coreP, coreU, prev.confidenceHalfWidth);
  const nextStore = applyIncrementalEpoch(storeBase, {
    nextParams: res.params,
    nextUncertainty: res.uncertainty,
    source: 'wearable',
    summary: `导入 ${sample.source} (${sample.nights} 晚)`,
    daysElapsed: 1,
    observationsAdded: sample.nights,
    bandHalfWidth: nextHalfW,
    usageMode: 'hybrid_wearable',
  });
  saveRhythmMemory(nextStore);

  return {
    ...prev,
    stage: Math.max(prev.stage, 2) as 0 | 1 | 2 | 3,
    phi: res.params.phi,
    tauD: res.params.tauD,
    wearable: sample,
    memoryDays: Math.max(prev.memoryDays, sample.nights),
    fitPct: Math.max(prev.fitPct, kind === 'apple' ? 91 : 88),
    confidenceHalfWidth: nextHalfW,
    coreParams: nextStore.params,
    coreUncertainty: nextStore.uncertainty,
    memoryStore: nextStore,
  };
}

export function applyRealFeelingCheckIn(
  prev: CalibrationMockState,
  schedule: ScheduleState,
  chosen: { label: string; score: number }
): CalibrationMockState {
  const coreP = toCoreParams(prev);
  const coreU = toCoreUncertainty(prev);
  const { sleepBlocks, modulators, effortBlocks } = scheduleToCoreInputs(schedule, prev);
  const res = calibrateWithRichFeelFeedback({
    time: 15.0,
    rawObservedKss: chosen.score,
    drainFeedback: chosen.score >= 7 ? 'heavier' : chosen.score <= 3 ? 'lighter' : 'normal',
    eventTag: 'none',
    currentParams: coreP,
    currentUncertainty: coreU,
    sleepBlocks,
    modulators,
    timestampLabel: '此刻体感',
    effortBlocks,
  });

  const simAfter = computeAverageBandWidth(
    res.uncertainty.uncertaintyHistory.slice(-1).map((x) => 50 - x.width / 2),
    res.uncertainty.uncertaintyHistory.slice(-1).map((x) => 50 + x.width / 2)
  );
  const nextBand = Math.max(
    2.4,
    Number(Math.min(prev.confidenceHalfWidth * 0.72, simAfter / 2).toFixed(1))
  );
  const storeBase =
    prev.memoryStore ?? createInitialRhythmMemory(coreP, coreU, prev.confidenceHalfWidth);
  const nextStore = applyIncrementalEpoch(storeBase, {
    nextParams: res.params,
    nextUncertainty: res.uncertainty,
    source: 'kss',
    summary: `此刻体感「${chosen.label}」(${chosen.score}级)`,
    daysElapsed: 1,
    observationsAdded: 1,
    bandHalfWidth: nextBand,
    feedbackRecord: res.feedbackRecord,
  });
  saveRhythmMemory(nextStore);

  return {
    ...prev,
    stage: 3,
    phi: res.params.phi,
    halfLife: res.params.halfLife,
    tauD: res.params.tauD,
    memoryDays: Math.max(prev.memoryDays + 1, 14),
    fitPct: Math.min(97, Math.max(prev.fitPct + 2, 94)),
    confidenceHalfWidth: nextBand,
    checkIns: [
      ...prev.checkIns,
      { id: `f-${Date.now()}`, label: chosen.label, score: chosen.score, bandAfter: nextBand },
    ],
    coreParams: nextStore.params,
    coreUncertainty: nextStore.uncertainty,
    memoryStore: nextStore,
  };
}

export function buildDynamicSimulation(
  activeSchedule: ScheduleState,
  calibration: CalibrationMockState,
  baselineForComparison: ScheduleState | null
): SimulationMockOutput {
  const current = runScheduleCore(activeSchedule, calibration);
  const population = runScheduleCore(activeSchedule, POPULATION_CALIBRATION);
  const baseline = baselineForComparison
    ? runScheduleCore(baselineForComparison, calibration)
    : null;

  const energyDelta = baseline ? current.keyMomentEnergy - baseline.keyMomentEnergy : 0;
  const focusDelta = baseline ? current.focusEfficiency - baseline.focusEfficiency : 0;
  const accuracyPct = clamp(100 - calibration.confidenceHalfWidth, 80, 99);

  const chrono = getChronotypePreset(calibration.phi);
  const metab = getMetabolismPreset(calibration.halfLife);
  const tonightCutoffStr = formatHourClock(current.tonightCutoff);
  const residualMg = Math.round(current.sleepWindows[0].residualCafMg);
  const savedDeepMinutes = current.tonightLateCoffee
    ? Math.max(24, Math.min(64, Math.round((residualMg / 2.1) * (calibration.halfLife / 5.5))))
    : 0;

  const peakStart = (calibration.phi + 5.0) % 24;
  const peakEnd = (peakStart + 3.5) % 24;
  const peakWindowStr = `${formatHourClock(peakStart)}–${formatHourClock(peakEnd)}`;

  const interventions: CustomIntervention[] = [];

  if (metab.key === 'slow') {
    interventions.push({
      id: 'int-metab',
      tag: `慢代谢 · t½ ${calibration.halfLife.toFixed(1)}h`,
      headline: current.tonightLateCoffee
        ? `${tonightCutoffStr} 后改用低因饮品`
        : `已守住 ${tonightCutoffStr} 安全线`,
      detail: current.tonightLateCoffee
        ? `检测到你属慢代谢型，当前入睡前残留 ${residualMg}mg 咖啡因；建议 ${tonightCutoffStr} 后停咖，预计挽回 ${savedDeepMinutes} 分钟深睡。`
        : `当前咖啡安排避开了你的慢代谢长尾，今晚深睡恢复率维持在 ${Math.round(current.tonightDeepSleepRate)}%。`,
      metric: current.tonightLateCoffee ? `挽回 +${savedDeepMinutes}m 深睡` : '深睡无损',
      tone: current.tonightLateCoffee ? 'orange' : 'moss',
    });
  } else if (metab.key === 'fast') {
    interventions.push({
      id: 'int-metab',
      tag: `快代谢 · t½ ${calibration.halfLife.toFixed(1)}h`,
      headline: `咖啡安全线可放宽至 ${tonightCutoffStr}`,
      detail: `你属快代谢型，下午茶时段饮用美式几乎不侵占深睡窗；只需避开 ${tonightCutoffStr} 后摄入浓缩。`,
      metric: `截止 ${tonightCutoffStr}`,
      tone: current.tonightLateCoffee ? 'orange' : 'moss',
    });
  } else {
    interventions.push({
      id: 'int-metab',
      tag: `标准代谢 · t½ ${calibration.halfLife.toFixed(1)}h`,
      headline: current.tonightLateCoffee
        ? `建议 ${tonightCutoffStr} 前喝完最后一杯`
        : `代谢节奏平衡（截止 ${tonightCutoffStr}）`,
      detail: current.tonightLateCoffee
        ? `睡前仍有 ${residualMg}mg 咖啡因未代谢完，提前至 ${tonightCutoffStr} 前预计可多恢复 ${savedDeepMinutes} 分钟深睡。`
        : `你的咖啡半衰期接近人群均值，当前摄入节奏不会压制今晚深睡。`,
      metric: current.tonightLateCoffee ? `挽回 +${savedDeepMinutes}m 深睡` : '节奏稳健',
      tone: current.tonightLateCoffee ? 'orange' : 'moss',
    });
  }

  interventions.push({
    id: 'int-chrono',
    tag: `${chrono.label} · 相位 ${chrono.clock}`,
    headline: `专属攻坚波峰：${peakWindowStr}`,
    detail:
      chrono.key === 'owl'
        ? `你的生物钟较群体均值偏晚 1.5h，建议将架构设计与逻辑推演安排在 ${peakWindowStr}，避开早间惰性期。`
        : chrono.key === 'early'
          ? `你的生物钟较群体均值提前 1.5h，清晨 ${peakWindowStr} 清醒度最高，优先攻克高难决策效率翻倍。`
          : `你的节律相位贴近标准昼夜节律，${peakWindowStr} 为自然清醒波峰，适合高负荷深度工作。`,
    metric: `提效 +16%`,
    tone: 'cobalt',
    range: [peakStart, peakEnd],
  });

  let verdict: InsightNoteMock;
  if (baseline && energyDelta > 2.5) {
    verdict = {
      id: 'v-opt',
      tone: 'positive',
      headline: '已按专属体质优化',
      detail: `已对齐${chrono.label}作息与 ${tonightCutoffStr} 咖啡安全线，关键节点精力提升 +${energyDelta.toFixed(1)}%。`,
    };
  } else if (current.tonightLateCoffee) {
    verdict = {
      id: 'v-coffee',
      tone: 'warning',
      headline: `${metab.label}预警 · 咖啡越过 ${tonightCutoffStr}`,
      detail: `睡前残留 ${residualMg}mg 咖啡因，建议 ${tonightCutoffStr} 后改用低因饮品，预计挽回 ${savedDeepMinutes} 分钟深睡。`,
    };
  } else if (current.tonightShortSleep || current.crashHours > 1.2) {
    verdict = {
      id: 'v-short',
      tone: 'critical',
      headline: '睡得偏少 · 次日易现低谷',
      detail: `今晚仅安排 ${activeSchedule.sleepNights[0].duration.toFixed(1)}h，建议点「一键优化排程」对齐你的${chrono.label}节律。`,
    };
  } else {
    verdict = {
      id: 'v-safe',
      tone: 'positive',
      headline: '今晚可安心入睡',
      detail: `已匹配你的${chrono.label}/${metab.label}特征，关键节点精力预计维持 ${current.keyMomentEnergy.toFixed(1)}%。`,
    };
  }

  return {
    points: current.points,
    populationPoints: population.points,
    baselinePoints: baseline ? baseline.points : null,
    sleepWindows: current.sleepWindows,
    coffeeEvents: current.coffeeEvents,
    cutoffHours: current.cutoffHours,
    tonightCutoff: current.tonightCutoff,
    tonightDeepSleepRate: current.tonightDeepSleepRate,
    tonightLateCoffee: current.tonightLateCoffee,
    tonightShortSleep: current.tonightShortSleep,
    savedDeepMinutes,
    kpis: {
      keyMomentEnergy: current.keyMomentEnergy,
      keyMomentEnergyDelta: energyDelta,
      focusEfficiency: current.focusEfficiency,
      focusEfficiencyDelta: focusDelta,
      accuracyPct,
      deepSleepRate: current.tonightDeepSleepRate,
      crashHours: current.crashHours,
    },
    verdict,
    interventions,
  };
}
