export interface ChronotypeParams {
  /** 昼夜节律最低谷相位 (小时, 0-24, 如 4.5 代表 04:30) */
  phi: number;
  /** 清醒时稳态睡眠压力累积时间常数 τ_i (小时, 默认 18.2) */
  tauI: number;
  /** 睡眠时稳态睡眠压力消散时间常数 τ_d (小时, 默认 4.2) */
  tauD: number;
  /** 咖啡因血浆消除半衰期 t_{1/2} (小时, CYP1A2 个体差异 3.0-10.0h) */
  halfLife: number;
  /** 基础深睡恢复效率 q_base (0.6-1.2, 默认 1.0) */
  sleepQuality: number;
  /** 睡眠剥夺敏感度系数 (0.7-1.4, 默认 1.0) */
  sensitivity: number;
  /** 个体认知耗能系数 κ_drain (0.55-1.65, 由体感 KSS 动态自适应校准) */
  drainRate: number;
  /** 体重 (kg, 用于估算分布容积 V_d = 0.6 * weightKg) */
  weightKg: number;
}

export interface KssObservation {
  id: string;
  time: number;
  observedKss: number;
  predictedBefore: number;
  predictedAfter: number;
  drainFeedback?: SubjectiveDrainFeedback;
  timestampLabel: string;
}

export type SubjectiveDrainFeedback = 'lighter' | 'normal' | 'heavier';

export interface UncertaintyStep {
  label: string;
  width: number;
}

export interface ParameterUncertainty {
  sigmaPhi: number;
  sigmaHalfLife: number;
  sigmaTauD: number;
  sigmaSensitivity: number;
  sigmaDrainRate: number;
  /** 0=默认先验, 1=冷启动, 2=穿戴设备, 3=KSS在线贝叶斯 */
  stage: 0 | 1 | 2 | 3;
  kssCheckIns: KssObservation[];
  uncertaintyHistory: UncertaintyStep[];
}

export interface SleepBlock {
  id: string;
  start: number;
  end: number;
  label?: string;
}

export type CaffeineType = 'espresso' | 'americano' | 'energy';

export interface CaffeineDose {
  id: string;
  time: number;
  mg: number;
  label: string;
  type: CaffeineType;
}

export type ModulatorKind =
  | 'caffeine'
  | 'nap'
  | 'bright_light'
  | 'blue_light'
  | 'heavy_meal'
  | 'exercise'
  | 'stress';

export interface EnergyModulatorEvent {
  id: string;
  kind: ModulatorKind;
  time: number;
  label: string;
  /** 咖啡因剂量 (mg) */
  mg?: number;
  /** 咖啡因细分类型 (兼容旧卡片) */
  caffeineType?: CaffeineType;
  /** 小睡或光照持续时间 (分钟) */
  durationMin?: number;
  /** 事件强度 (0.5 - 1.5, 默认 1.0) */
  intensity?: number;
}

export interface EffortBlock {
  id: string;
  start: number;
  end: number;
  label?: string;
  /** 通用精力投入负荷强度 (0.4 - 1.6, 不区分具体任务类型) */
  intensity: number;
  /** 是否计入 FSRS 记忆巩固通道 (默认 true) */
  memoryCoupled?: boolean;
}

/** 兼容旧版命名 */
export type ReviewSession = {
  id: string;
  start: number;
  end: number;
  label?: string;
  intensity?: number;
};

export interface SimulationConfig {
  params: ChronotypeParams;
  uncertainty?: ParameterUncertainty;
  sleepBlocks: SleepBlock[];
  modulators?: EnergyModulatorEvent[];
  effortBlocks?: EffortBlock[];
  /** 兼容旧入参 */
  caffeineDoses?: CaffeineDose[];
  /** 兼容旧入参 */
  reviewSessions?: ReviewSession[];
  examTime: number;
  durationHours?: number;
  dt?: number;
  initialS?: number;
  initialStabilityDays?: number;
  initialRetention?: number;
}

export interface TimelinePoint {
  t: number;
  processS: number;
  processC: number;
  caffeineMgL: number;
  /** 认知疲劳储量 F(t) ∈ [0, 0.45] */
  fatigueF: number;
  /** 多维精力调节净增益 Δ_mod(t) */
  modulatorDelta: number;
  /** 光照PRC诱导昼夜相位偏移 (小时) */
  phaseShiftHours: number;
  /** 认知算力 A(t), 0-100 */
  alertness: number;
  /** 95% 置信下界, 0-100 */
  alertnessLow: number;
  /** 95% 置信上界, 0-100 */
  alertnessHigh: number;
  /** 预测 KSS 嗜睡分 (1-9) */
  predictedKss: number;
  /** FSRS 知识留存率 R(t), 0-100 */
  retention: number;
  /** 当前编码效率 η(A), 0-100 */
  encodingEfficiency: number;
  isSleeping: boolean;
  isReviewing: boolean;
  isCrashZone: boolean;
  isDeepSleepPenalty: boolean;
}

export interface SimulationWarning {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  time: number;
  title: string;
  detail: string;
}

export interface SimulationResult {
  points: TimelinePoint[];
  examTime: number;
  examRetention: number;
  avgAlertness: number;
  minAlertness: number;
  avgEncodingEfficiency: number;
  deepSleepEfficiency: number;
  peakFatiguePct: number;
  netPhaseShiftHours: number;
  crashMinutes: number;
  totalCaffeineMg: number;
  cutoffHour: number;
  warnings: SimulationWarning[];
}

export interface WearableNightRecord {
  date: string;
  bedHour: number;
  wakeHour: number;
  durationHours: number;
  deepRatio: number;
  remRatio: number;
  source: 'Apple Health' | '小米运动健康' | '华为运动健康' | '样本预设';
}

export interface ColdStartInput {
  workBedHour: number;
  workWakeHour: number;
  freeBedHour: number;
  freeWakeHour: number;
  /** rMEQ 5题分值 (4-25) */
  rMeqScore: number;
  /** 每日咖啡因习惯杯数 (0, 1, 2, 3+) */
  dailyCups: number;
  /** 下午喝咖啡是否影响夜间入睡 (0-2) */
  afternoonDisturbance: 0 | 1 | 2;
  /** 是否容易心悸/焦虑 (0-2) */
  jitterSensitivity: 0 | 1 | 2;
}

export interface HistogramBin {
  rangeStart: number;
  rangeEnd: number;
  label: string;
  baselineCount: number;
  neuropaceCount: number;
}

export interface BenchmarkSummary {
  sampleCount: number;
  seed: number;
  baselineMeanRetention: number;
  neuropaceMeanRetention: number;
  retentionGainPct: number;
  baselineCrashRatePct: number;
  neuropaceCrashRatePct: number;
  crashReductionPct: number;
  baselineAvgEfficiency: number;
  neuropaceAvgEfficiency: number;
  efficiencyLiftPct: number;
  baselineMeanSleepHours: number;
  neuropaceMeanSleepHours: number;
  cohensD: number;
  pValueLabel: string;
  bins: HistogramBin[];
}

export interface RhythmEpoch {
  id: string;
  dayIndex: number;
  timestamp: string;
  source: 'prior' | 'cold_start' | 'wearable' | 'kss' | 'daily_sync';
  summary: string;
  phi: number;
  halfLife: number;
  tauD: number;
  drainRate: number;
  bandHalfWidth: number;
  maturityScore: number;
}

export interface RhythmMemoryStore {
  version: number;
  totalDays: number;
  totalObservations: number;
  maturityScore: number;
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  epochs: RhythmEpoch[];
  updatedAt: string;
}
