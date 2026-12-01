export interface PersonalSensitivityProfile {
  /** 主观自评偏差 (KSS 级): 正值代表习惯硬扛/低估困倦，产品自动上修实际负荷 */
  subjectiveBiasKss: number;
  /** 餐后血糖困倦谷个人敏感度倍率 (默认 1.0) */
  mealDipGain: number;
  /** 小睡恢复效率个人倍率 (默认 1.0) */
  napEfficiencyGain: number;
  /** 运动提神与助眠收益个人倍率 (默认 1.0) */
  exerciseGain: number;
  /** 高压应激反跳与耗能放大个人倍率 (默认 1.0) */
  stressSensitivityGain: number;
  /** 睡前咖啡因对深睡质量的个人侵蚀倍率 (默认 1.0) */
  caffeineSleepSensitivity: number;
}

export interface ChronotypeParams {
  /** 昼夜节律最低谷相位 ψ (小时, 0-24, 如 4.5 代表 04:30) */
  phi: number;
  /** 清醒时稳态睡眠压力累积时间常数 τ_i (小时, 默认 18.2) */
  tauI: number;
  /** 睡眠时稳态睡眠压力消散时间常数 τ_d (小时, 默认 4.2) */
  tauD: number;
  /** 咖啡因血浆消除半衰期 t_{1/2} (小时, CYP1A2 个体差异 3.0-10.0h) */
  halfLife: number;
  /** 基础深睡恢复效率 q_base (0.6-1.2, 默认 1.0) */
  sleepQuality: number;
  /** 睡眠剥夺敏感度系数 s_dep (0.7-1.4, 默认 1.0) */
  sensitivity: number;
  /** 个体认知耗能系数 κ_drain (0.55-1.65, 由体感 KSS/PVT 动态自适应校准) */
  drainRate: number;
  /** Hannay 2D 节律极限环振幅 R_C ∈ [0.45, 1.25] (默认 1.0) */
  circadianAmplitude: number;
  /** McCauley 慢稳态慢性睡眠债基线 L(0) ∈ [-0.15, 0.45] (负值代表存觉缓冲) */
  chronicDebtL: number;
  /** FSRS 个体遗忘速率倍率 (0.75-1.35, 默认 1.0) */
  forgettingRate: number;
  /** 体重 (kg, 用于估算分布容积 V_d = 0.6 * weightKg) */
  weightKg: number;
  /** 产品长期记忆沉淀的个体事件敏感度与主观偏移画像 */
  personalProfile?: PersonalSensitivityProfile;
}

export type SubjectiveDrainFeedback = 'lighter' | 'normal' | 'heavier';

export interface KssObservation {
  id: string;
  time: number;
  observedKss: number;
  predictedBefore: number;
  predictedAfter: number;
  drainFeedback?: SubjectiveDrainFeedback;
  timestampLabel: string;
}

export interface PvtObservation {
  id: string;
  time: number;
  meanRtMs: number;
  lapses: number;
  equivalentKss: number;
  blindSpotDetected: boolean;
  timestampLabel: string;
}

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
  /** 5×5 全协方差矩阵 [phi, halfLife, tauD, drainRate, sensitivity] (行优先 25 维) */
  cov5x5?: number[];
  /** 0=默认先验, 1=冷启动, 2=穿戴设备, 3=KSS/PVT在线贝叶斯 */
  stage: 0 | 1 | 2 | 3;
  kssCheckIns: KssObservation[];
  pvtCheckIns?: PvtObservation[];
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
  mg?: number;
  caffeineType?: CaffeineType;
  durationMin?: number;
  intensity?: number;
}

export interface EffortBlock {
  id: string;
  start: number;
  end: number;
  label?: string;
  intensity: number;
  memoryCoupled?: boolean;
}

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
  caffeineDoses?: CaffeineDose[];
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
  fatigueF: number;
  /** McCauley 慢稳态慢性睡眠债 L(t) ∈ [-0.15, 0.45] */
  chronicDebtL: number;
  /** Hannay 2D 昼夜节律动态振幅 R_C(t) */
  circadianAmplitude: number;
  modulatorDelta: number;
  phaseShiftHours: number;
  alertness: number;
  alertnessLow: number;
  alertnessHigh: number;
  predictedKss: number;
  retention: number;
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
  endChronicDebtL: number;
  minAmplitude: number;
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
  /** 从 Apple Health 心率流提取的夜间最低心率时刻 (0-24h, 去遮蔽节律锚点) */
  hrNadirHour?: number;
  /** 夜间静息 HRV SDNN 均值 (ms) */
  hrvSdnnMs?: number;
  source: 'Apple Health' | '小米运动健康' | '华为运动健康' | '样本预设';
}

export interface ColdStartInput {
  workBedHour: number;
  workWakeHour: number;
  freeBedHour: number;
  freeWakeHour: number;
  rMeqScore: number;
  dailyCups: number;
  afternoonDisturbance: 0 | 1 | 2;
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

export type SelfSleepWakeFeel = 'refreshed' | 'normal' | 'groggy' | 'exhausted';

export interface SelfSleepLogInput {
  bedHour: number;
  wakeHour: number;
  wakeFeel: SelfSleepWakeFeel;
  nightAwakenings: 0 | 1 | 2;
  dateLabel?: string;
}

export type EventFeelTag =
  | 'none'
  | 'post_caffeine_buzz'
  | 'post_caffeine_crash'
  | 'caffeine_insomnia'
  | 'post_meal_slump'
  | 'post_nap_refreshed'
  | 'post_nap_groggy'
  | 'post_exercise_lift'
  | 'stress_overwhelmed';

export interface PredictionFeedbackRecord {
  id: string;
  timestamp: string;
  timeLabel: string;
  source: 'kss' | 'pvt' | 'sleep_self' | 'event_feel';
  predictedAlertness: number;
  observedAlertness: number;
  absError: number;
  tag?: EventFeelTag;
  learnedNote: string;
}

export interface AccuracyStep {
  dayIndex: number;
  label: string;
  maeAlertness: number;
  bandHalfWidth: number;
}

export interface ProductMemoryInsight {
  id: string;
  category: 'chronotype' | 'caffeine' | 'bias' | 'trigger' | 'debt';
  title: string;
  summary: string;
  adaptationAction: string;
  confidence: number;
  tone: 'cyan' | 'amber' | 'emerald' | 'purple' | 'rose';
}

export interface ActiveCheckInPrompt {
  id: string;
  targetParam: 'phi' | 'halfLife' | 'tauD' | 'drainRate' | 'mealDip';
  probeTime: number;
  question: string;
  reason: string;
  quickOptions: Array<{
    label: string;
    kssScore?: number;
    drainFeedback?: SubjectiveDrainFeedback;
    eventTag?: EventFeelTag;
    openSleepSelf?: boolean;
  }>;
}

export interface RhythmEpoch {
  id: string;
  dayIndex: number;
  timestamp: string;
  source:
    | 'prior'
    | 'cold_start'
    | 'wearable'
    | 'kss'
    | 'pvt'
    | 'sleep_self'
    | 'event_feel'
    | 'daily_sync';
  summary: string;
  phi: number;
  halfLife: number;
  tauD: number;
  drainRate: number;
  chronicDebtL: number;
  circadianAmplitude: number;
  bandHalfWidth: number;
  maturityScore: number;
}

export interface RhythmMemoryStore {
  version: number;
  totalDays: number;
  totalObservations: number;
  maturityScore: number;
  socialJetlagHours?: number;
  usageMode: 'watch_free' | 'hybrid_wearable';
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  epochs: RhythmEpoch[];
  feedbackLogs: PredictionFeedbackRecord[];
  accuracyHistory: AccuracyStep[];
  updatedAt: string;
}
