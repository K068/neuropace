import { calibrateWithKss } from './calibration';
import {
  circularDiffHours,
  createDiagCov5,
  ekfUpdateScalar5,
  extractSigmas5,
  type Theta5,
  wrap24,
} from './ekf';
import { clamp, computeAverageBandWidth, computeConfidenceBand } from './physiology';
import { computeCaffeineCutoffHour } from './simulator';
import type {
  ActiveCheckInPrompt,
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  EventFeelTag,
  ParameterUncertainty,
  PersonalSensitivityProfile,
  PredictionFeedbackRecord,
  ProductMemoryInsight,
  RhythmMemoryStore,
  SelfSleepLogInput,
  SelfSleepWakeFeel,
  SimulationResult,
  SleepBlock,
  SubjectiveDrainFeedback,
} from './types';

function formatClock(hour: number): string {
  const norm = wrap24(hour);
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function createDefaultPersonalProfile(): PersonalSensitivityProfile {
  return {
    subjectiveBiasKss: 0,
    mealDipGain: 1.0,
    napEfficiencyGain: 1.0,
    exerciseGain: 1.0,
    stressSensitivityGain: 1.0,
    caffeineSleepSensitivity: 1.0,
  };
}

export function getPersonalProfile(params: ChronotypeParams): PersonalSensitivityProfile {
  const base = createDefaultPersonalProfile();
  const p = params.personalProfile;
  if (!p) return base;
  return {
    subjectiveBiasKss: clamp(p.subjectiveBiasKss ?? 0, -1.5, 1.5),
    mealDipGain: clamp(p.mealDipGain ?? 1.0, 0.4, 1.8),
    napEfficiencyGain: clamp(p.napEfficiencyGain ?? 1.0, 0.5, 1.6),
    exerciseGain: clamp(p.exerciseGain ?? 1.0, 0.5, 1.6),
    stressSensitivityGain: clamp(p.stressSensitivityGain ?? 1.0, 0.5, 1.8),
    caffeineSleepSensitivity: clamp(p.caffeineSleepSensitivity ?? 1.0, 0.5, 1.8),
  };
}

export function kssToAlertnessPct(kss: number): number {
  const alertness01 = clamp((9.2 - clamp(kss, 1, 9)) / 8.2, 0.05, 0.98);
  return Number((alertness01 * 100).toFixed(1));
}

function ensureCov5(unc: ParameterUncertainty): number[] {
  if (unc.cov5x5 && unc.cov5x5.length === 25) {
    return unc.cov5x5.slice();
  }
  return createDiagCov5([
    unc.sigmaPhi,
    unc.sigmaHalfLife,
    unc.sigmaTauD,
    unc.sigmaDrainRate ?? 0.28,
    unc.sigmaSensitivity,
  ]);
}

function wakeFeelToMetrics(wakeFeel: SelfSleepWakeFeel): {
  observedAlertness: number;
  tauDObs: number;
  debtDelta: number;
  ampDelta: number;
  feelLabel: string;
} {
  switch (wakeFeel) {
    case 'refreshed':
      return {
        observedAlertness: 84,
        tauDObs: 3.65,
        debtDelta: -0.025,
        ampDelta: 0.02,
        feelLabel: '神清气爽',
      };
    case 'groggy':
      return {
        observedAlertness: 49,
        tauDObs: 4.85,
        debtDelta: 0.018,
        ampDelta: -0.015,
        feelLabel: '赖床发沉',
      };
    case 'exhausted':
      return {
        observedAlertness: 32,
        tauDObs: 5.35,
        debtDelta: 0.036,
        ampDelta: -0.025,
        feelLabel: '像没睡过',
      };
    case 'normal':
    default:
      return {
        observedAlertness: 68,
        tauDObs: 4.2,
        debtDelta: 0,
        ampDelta: 0.005,
        feelLabel: '恢复正常',
      };
  }
}

/**
 * 零手表晨起 5 秒自报睡眠拟合：
 * 无需任何手环/手表，仅靠入睡/醒来时间 + 醒后体感 + 夜醒次数更新 φ, τ_d, L(0) 与 R_C
 */
export function calibrateFromSelfSleepLog(
  input: SelfSleepLogInput,
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[] = []
): {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  durationHours: number;
  midpointHour: number;
  feedbackRecord: PredictionFeedbackRecord;
  summary: string;
} {
  let durationHours = input.wakeHour - input.bedHour;
  if (durationHours <= 0) durationHours += 24;
  durationHours = Number(clamp(durationHours, 2.5, 13.5).toFixed(2));
  const midpointHour = Number(wrap24(input.bedHour + durationHours / 2).toFixed(2));

  // 晨起自报的醒后体感映射
  const feel = wakeFeelToMetrics(input.wakeFeel);
  const awakeningPenalty = input.nightAwakenings * 0.28;
  const durationAdjustedTauObs = clamp(
    feel.tauDObs + awakeningPenalty + (durationHours < 6.0 ? 0.25 : 0),
    3.1,
    5.8
  );

  // 用昨晚的睡眠时长与当前 L(0) 估算模型原本预测的晨起精力
  const predictedWakeAlertness = Number(
    clamp(
      62 + (durationHours - 7.0) * 6.5 - currentParams.chronicDebtL * 38 - (currentParams.tauD - 4.2) * 5.2,
      20,
      94
    ).toFixed(1)
  );

  let theta: Theta5 = [
    currentParams.phi,
    currentParams.halfLife,
    currentParams.tauD,
    currentParams.drainRate,
    currentParams.sensitivity,
  ];
  let cov = ensureCov5(currentUncertainty);

  // 1) 相位观测 φ_obs = sleepMidpoint + 0.4h (噪声稍高于 HR nadir: R = 0.55^2)
  const phiObs = wrap24(midpointHour + 0.4);
  const phiInnov = circularDiffHours(phiObs, theta[0]);
  const updPhi = ekfUpdateScalar5(theta, cov, [1, 0, 0, 0, 0], phiInnov, 0.55 ** 2, true);
  theta = updPhi.theta;
  cov = updPhi.cov;

  // 2) 恢复时间常数 τ_d 观测 (R = 0.42^2)
  const tauInnov = durationAdjustedTauObs - theta[2];
  const updTau = ekfUpdateScalar5(theta, cov, [0, 0, 1, 0, 0], tauInnov, 0.42 ** 2, true);
  theta = updTau.theta;
  cov = updTau.cov;

  const nextPhi = Number(wrap24(theta[0]).toFixed(2));
  const nextTauD = Number(clamp(theta[2], 2.9, 6.0).toFixed(2));
  const durationDebtDelta = (7.4 - durationHours) * 0.019;
  const nextChronicDebtL = Number(
    clamp(
      currentParams.chronicDebtL + durationDebtDelta + feel.debtDelta + input.nightAwakenings * 0.008,
      -0.15,
      0.45
    ).toFixed(3)
  );
  const nextAmp = Number(
    clamp(currentParams.circadianAmplitude + feel.ampDelta - input.nightAwakenings * 0.01, 0.48, 1.22).toFixed(3)
  );

  const nextSleepQuality = Number(
    clamp(
      currentParams.sleepQuality * 0.75 +
        (input.wakeFeel === 'refreshed' ? 1.08 : input.wakeFeel === 'exhausted' ? 0.78 : 0.95) * 0.25 -
        input.nightAwakenings * 0.03,
      0.65,
      1.15
    ).toFixed(2)
  );

  const sigmas = extractSigmas5(cov);
  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi: nextPhi,
    tauD: nextTauD,
    sleepQuality: nextSleepQuality,
    chronicDebtL: nextChronicDebtL,
    circadianAmplitude: nextAmp,
    personalProfile: getPersonalProfile(currentParams),
  };

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Number(Math.max(0.14, sigmas[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.max(0.18, sigmas[1]).toFixed(3)),
    sigmaTauD: Number(Math.max(0.16, sigmas[2]).toFixed(3)),
    sigmaDrainRate: Number(Math.max(0.055, sigmas[3]).toFixed(3)),
    sigmaSensitivity: Number(Math.max(0.045, sigmas[4]).toFixed(3)),
    cov5x5: cov,
    stage: Math.max(currentUncertainty.stage, 1) as 0 | 1 | 2 | 3,
    uncertaintyHistory: [...currentUncertainty.uncertaintyHistory],
  };

  const band = computeConfidenceBand(
    nextParams,
    nextUncertainty,
    sleepBlocks,
    modulators,
    effortBlocks,
    72,
    0.5
  );
  const avgWidth = Number(computeAverageBandWidth(band.low, band.high).toFixed(1));
  nextUncertainty.uncertaintyHistory.push({
    label: '晨起自报',
    width: avgWidth,
  });

  const absError = Number(Math.abs(predictedWakeAlertness - feel.observedAlertness).toFixed(1));
  const label = input.dateLabel ?? `${formatClock(input.bedHour)}→${formatClock(input.wakeHour)}`;
  const tauChange = nextTauD - currentParams.tauD;
  const tauNote =
    Math.abs(tauChange) >= 0.03
      ? `恢复速度 τ_d ${tauChange > 0 ? '偏慢调整' : '提速修正'}至 ${nextTauD.toFixed(2)}h`
      : '作息节律相位已稳态对齐';
  const learnedNote = `昨晚睡 ${durationHours.toFixed(1)}h（${feel.feelLabel}），已更新节律谷值 ψ=${formatClock(nextPhi)}，${tauNote}`;

  const feedbackRecord: PredictionFeedbackRecord = {
    id: `fb-sleep-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    timeLabel: `晨起自报 (${label})`,
    source: 'sleep_self',
    predictedAlertness: predictedWakeAlertness,
    observedAlertness: feel.observedAlertness,
    absError,
    learnedNote,
  };

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    durationHours,
    midpointHour,
    feedbackRecord,
    summary: `零手表晨起自报 ${durationHours.toFixed(1)}h（${feel.feelLabel}）· ψ=${formatClock(nextPhi)}`,
  };
}

export const EVENT_FEEL_OPTIONS: Array<{
  tag: EventFeelTag;
  label: string;
  shortHint: string;
}> = [
  { tag: 'none', label: '常规状态', shortHint: '仅基于当前清醒/疲惫度校准' },
  { tag: 'post_caffeine_buzz', label: '喝完咖啡还很精神', shortHint: '上修咖啡因 t₁/₂ 与晚间阻断权重' },
  { tag: 'post_caffeine_crash', label: '喝完不久就犯困/崩盘', shortHint: '下修 t₁/₂，提示快代谢或腺苷反跳' },
  { tag: 'caffeine_insomnia', label: '昨晚咖啡影响入睡', shortHint: '增强睡前咖啡因侵蚀系数与 t₁/₂' },
  { tag: 'post_meal_slump', label: '饭后特别犯困', shortHint: '放大你的餐后血糖困倦谷增益' },
  { tag: 'post_nap_refreshed', label: '小睡后满血复活', shortHint: '提升小睡恢复效率权重' },
  { tag: 'post_nap_groggy', label: '小睡醒来更昏沉', shortHint: '降低小睡增益并提示睡眠惰性风控' },
  { tag: 'post_exercise_lift', label: '运动后脑子清亮很多', shortHint: '提升运动提神与助眠个人收益' },
  { tag: 'stress_overwhelmed', label: '高压任务极度耗神', shortHint: '放大应激耗能与皮质醇反跳权重' },
];

/**
 * 阶 3 升级版：应用产品记忆中已学到的主观偏移 b_subj + 事件标签增量学习个体触发增益
 */
export function calibrateWithRichFeelFeedback(input: {
  time: number;
  rawObservedKss: number;
  drainFeedback: SubjectiveDrainFeedback;
  eventTag: EventFeelTag;
  currentParams: ChronotypeParams;
  currentUncertainty: ParameterUncertainty;
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  timestampLabel: string;
  effortBlocks?: EffortBlock[];
}): {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  feedbackRecord: PredictionFeedbackRecord;
  appliedBiasCorrection: number;
  learnedNote: string;
  summary: string;
} {
  const effortBlocks = input.effortBlocks ?? [];
  const profile = getPersonalProfile(input.currentParams);
  const adjustedKss = Number(
    clamp(input.rawObservedKss + profile.subjectiveBiasKss, 1, 9).toFixed(2)
  );

  const kssRes = calibrateWithKss(
    input.time,
    adjustedKss,
    input.currentParams,
    input.currentUncertainty,
    input.sleepBlocks,
    input.modulators,
    input.timestampLabel,
    effortBlocks,
    input.drainFeedback
  );

  const nextProfile: PersonalSensitivityProfile = { ...profile };
  let halfLife = kssRes.params.halfLife;
  let drainRate = kssRes.params.drainRate;
  const cov = ensureCov5(kssRes.uncertainty);
  let tagNote = '';

  switch (input.eventTag) {
    case 'post_caffeine_buzz':
      halfLife = Number(clamp(halfLife + 0.35, 2.4, 9.6).toFixed(2));
      nextProfile.caffeineSleepSensitivity = Number(
        clamp(nextProfile.caffeineSleepSensitivity + 0.1, 0.5, 1.8).toFixed(2)
      );
      cov[6] = Math.max(0.18 ** 2, cov[6] * 0.85);
      tagNote = `识别为咖啡因长效敏感，已上修代谢半衰期 t₁/₂ 至 ${halfLife.toFixed(1)}h`;
      break;
    case 'caffeine_insomnia':
      halfLife = Number(clamp(halfLife + 0.5, 2.4, 9.6).toFixed(2));
      nextProfile.caffeineSleepSensitivity = Number(
        clamp(nextProfile.caffeineSleepSensitivity + 0.18, 0.5, 1.8).toFixed(2)
      );
      cov[6] = Math.max(0.18 ** 2, cov[6] * 0.82);
      tagNote = `记住“咖啡因易伤你的深睡”，已提高晚间侵蚀系数 (${nextProfile.caffeineSleepSensitivity.toFixed(2)}×) 并提前截断红线`;
      break;
    case 'post_caffeine_crash':
      halfLife = Number(clamp(halfLife - 0.35, 2.4, 9.6).toFixed(2));
      cov[6] = Math.max(0.18 ** 2, cov[6] * 0.85);
      tagNote = `识别为快代谢/易反跳体质，已下修咖啡因 t₁/₂ 至 ${halfLife.toFixed(1)}h`;
      break;
    case 'post_meal_slump':
      nextProfile.mealDipGain = Number(clamp(nextProfile.mealDipGain + 0.16, 0.4, 1.8).toFixed(2));
      tagNote = `已记住“你对餐后血糖困倦较敏感”，餐后低谷预测增强至 ${nextProfile.mealDipGain.toFixed(2)}×`;
      break;
    case 'post_nap_refreshed':
      nextProfile.napEfficiencyGain = Number(
        clamp(nextProfile.napEfficiencyGain + 0.15, 0.5, 1.6).toFixed(2)
      );
      tagNote = `已记住“你非常吃 20m 小睡恢复”，小睡回血增益上调至 ${nextProfile.napEfficiencyGain.toFixed(2)}×`;
      break;
    case 'post_nap_groggy':
      nextProfile.napEfficiencyGain = Number(
        clamp(nextProfile.napEfficiencyGain - 0.14, 0.5, 1.6).toFixed(2)
      );
      tagNote = `已记住“你小睡后易受惰性影响”，调度将更克制并优先建议短睡 (${nextProfile.napEfficiencyGain.toFixed(2)}×)`;
      break;
    case 'post_exercise_lift':
      nextProfile.exerciseGain = Number(clamp(nextProfile.exerciseGain + 0.15, 0.5, 1.6).toFixed(2));
      tagNote = `已记住“有氧运动能显著激活你”，运动增益上调至 ${nextProfile.exerciseGain.toFixed(2)}×`;
      break;
    case 'stress_overwhelmed':
      nextProfile.stressSensitivityGain = Number(
        clamp(nextProfile.stressSensitivityGain + 0.16, 0.5, 1.8).toFixed(2)
      );
      drainRate = Number(clamp(drainRate + 0.04, 0.55, 1.65).toFixed(2));
      tagNote = `已记住“高压应激会急剧放大你的透支”，应激敏感度上调至 ${nextProfile.stressSensitivityGain.toFixed(2)}×`;
      break;
    case 'none':
    default: {
      const lastCheck = kssRes.uncertainty.kssCheckIns[kssRes.uncertainty.kssCheckIns.length - 1];
      const gapStr =
        Math.abs(kssRes.residual) < 0.35
          ? '体感与模型高度吻合，置信区间进一步收窄'
          : kssRes.residual > 0
            ? `实际比预估更疲惫（残差 +${kssRes.residual.toFixed(1)} 级），已同步校准节律与耗能参数`
            : `实际比预估更清醒（残差 ${kssRes.residual.toFixed(1)} 级），已上调实时算力基线`;
      tagNote =
        Math.abs(profile.subjectiveBiasKss) >= 0.25 && lastCheck
          ? `自动套用硬扛/敏感偏移 ${profile.subjectiveBiasKss > 0 ? '+' : ''}${profile.subjectiveBiasKss.toFixed(2)} 级后：${gapStr}`
          : gapStr;
      break;
    }
  }

  const sigmas = extractSigmas5(cov);
  const nextParams: ChronotypeParams = {
    ...kssRes.params,
    halfLife,
    drainRate,
    personalProfile: nextProfile,
  };

  const nextUncertainty: ParameterUncertainty = {
    ...kssRes.uncertainty,
    sigmaPhi: Number(Math.max(0.12, sigmas[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.max(0.18, sigmas[1]).toFixed(3)),
    sigmaTauD: Number(Math.max(0.15, sigmas[2]).toFixed(3)),
    sigmaDrainRate: Number(Math.max(0.055, sigmas[3]).toFixed(3)),
    sigmaSensitivity: Number(Math.max(0.045, sigmas[4]).toFixed(3)),
    cov5x5: cov,
  };

  const lastCheck = nextUncertainty.kssCheckIns[nextUncertainty.kssCheckIns.length - 1];
  const predBeforeKss = lastCheck?.predictedBefore ?? adjustedKss;
  const predictedAlertness = kssToAlertnessPct(predBeforeKss);
  const observedAlertness = kssToAlertnessPct(adjustedKss);
  const absError = Number(Math.abs(predictedAlertness - observedAlertness).toFixed(1));

  const feedbackRecord: PredictionFeedbackRecord = {
    id: `fb-feel-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    timeLabel: input.timestampLabel,
    source: input.eventTag === 'none' ? 'kss' : 'event_feel',
    predictedAlertness,
    observedAlertness,
    absError,
    tag: input.eventTag,
    learnedNote: tagNote,
  };

  const optObj = EVENT_FEEL_OPTIONS.find((o) => o.tag === input.eventTag);
  const summary =
    input.eventTag === 'none'
      ? `体感 KSS=${input.rawObservedKss} 实时拟合`
      : `体感 KSS=${input.rawObservedKss} · ${optObj?.label ?? '事件标注'}`;

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    feedbackRecord,
    appliedBiasCorrection: profile.subjectiveBiasKss,
    learnedNote: tagNote,
    summary,
  };
}

/**
 * 通过 15 秒屏幕 Mini-PVT 客观反应时与近期主观 KSS 对比，学习用户“主观偏差 b_subj”
 */
export function updateSubjectiveBiasFromPvt(
  params: ChronotypeParams,
  latestSubjectiveKss: number,
  objectivePvtKss: number,
  timeLabel: string
): {
  nextParams: ChronotypeParams;
  nextBias: number;
  gap: number;
  feedbackRecord: PredictionFeedbackRecord;
} {
  const profile = getPersonalProfile(params);
  const gap = Number((objectivePvtKss - latestSubjectiveKss).toFixed(2));
  const nextBias = Number(clamp(profile.subjectiveBiasKss * 0.7 + gap * 0.3, -1.5, 1.5).toFixed(2));

  const nextParams: ChronotypeParams = {
    ...params,
    personalProfile: {
      ...profile,
      subjectiveBiasKss: nextBias,
    },
  };

  const predictedAlertness = kssToAlertnessPct(latestSubjectiveKss);
  const observedAlertness = kssToAlertnessPct(objectivePvtKss);
  const absError = Number(Math.abs(predictedAlertness - observedAlertness).toFixed(1));

  const learnedNote =
    nextBias >= 0.25
      ? `客观反应时显示你习惯高估清醒度（自动修正硬扛偏移 +${nextBias.toFixed(2)} 级）`
      : nextBias <= -0.25
        ? `你对疲惫较敏锐，实际反应时好于自评（自动修正偏移 ${nextBias.toFixed(2)} 级）`
        : '主观自评与客观反应时高度一致，体感准度极佳';

  const feedbackRecord: PredictionFeedbackRecord = {
    id: `fb-pvt-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    timeLabel,
    source: 'pvt',
    predictedAlertness,
    observedAlertness,
    absError,
    learnedNote,
  };

  return { nextParams, nextBias, gap, feedbackRecord };
}

/**
 * 将引擎隐状态与长期反馈翻译为“产品记住的关于你的规律”自然语言卡片
 */
export function buildProductMemoryInsights(store: RhythmMemoryStore): ProductMemoryInsight[] {
  const p = store.params;
  const u = store.uncertainty;
  const prof = getPersonalProfile(p);
  const insights: ProductMemoryInsight[] = [];

  // 1. 昼夜节律与黄金峰窗
  const morningPeakStart = wrap24(p.phi + 5.2);
  const morningPeakEnd = wrap24(p.phi + 8.4);
  const chronotypeTag =
    p.phi < 3.6 ? '偏早鸟型' : p.phi > 5.2 ? '偏夜猫型' : '中间平衡型';
  const phiConf = clamp(Math.round((1 - (u.sigmaPhi - 0.12) / 1.25) * 100), 25, 98);
  insights.push({
    id: 'insight-chronotype',
    category: 'chronotype',
    title: `内源节律属于「${chronotypeTag}」`,
    summary: `生物学最低谷约在 ${formatClock(p.phi)}（±${u.sigmaPhi.toFixed(2)}h），上午高算力主峰集中在 ${formatClock(morningPeakStart)}–${formatClock(morningPeakEnd)}。`,
    adaptationAction: `DDL 智能排程与专注块推荐已自动锁定在 ${formatClock(morningPeakStart)} 起步的黄金峰窗。`,
    confidence: phiConf,
    tone: 'cyan',
  });

  // 2. 咖啡因体质与断药红线
  const cutoff = computeCaffeineCutoffHour(p);
  const metabTag =
    p.halfLife < 4.5 ? '快代谢型' : p.halfLife > 6.2 ? '慢代谢敏感型' : '标准代谢型';
  const hlConf = clamp(Math.round((1 - (u.sigmaHalfLife - 0.18) / 1.48) * 100), 22, 97);
  insights.push({
    id: 'insight-caffeine',
    category: 'caffeine',
    title: `咖啡因画像：${metabTag}（t₁/₂ ≈ ${p.halfLife.toFixed(1)}h）`,
    summary: `单剂咖啡因在你体内的半衰期约 ${p.halfLife.toFixed(1)} 小时，睡前深睡侵蚀权重为 ${prof.caffeineSleepSensitivity.toFixed(2)}×。`,
    adaptationAction: `产品已为你将每日最后一杯安全红线锁定在 ${formatClock(cutoff)} 之前。`,
    confidence: hlConf,
    tone: 'amber',
  });

  // 3. 主观体感偏移校正
  const biasAbs = Math.abs(prof.subjectiveBiasKss);
  const biasTitle =
    prof.subjectiveBiasKss >= 0.25
      ? `发现“硬扛习惯”（主观低估疲劳 ${prof.subjectiveBiasKss.toFixed(2)} 级）`
      : prof.subjectiveBiasKss <= -0.25
        ? `体感敏锐型（自评比实际更谨慎 ${biasAbs.toFixed(2)} 级）`
        : '主客观体感高度一致（零偏移）';
  const biasSummary =
    prof.subjectiveBiasKss >= 0.25
      ? '当高负荷持续或睡眠不足时，你的大脑容易钝化“已经累了”的信号。'
      : prof.subjectiveBiasKss <= -0.25
        ? '你容易较早察觉轻微疲惫，但实际反应速度仍保持在稳态区间。'
        : '你对自身清醒与困倦的直觉和客观反应时高度对齐，反馈可信度极高。';
  const biasAction =
    prof.subjectiveBiasKss >= 0.25
      ? `每次提交 KSS 时，产品已悄悄为你自动补足 +${prof.subjectiveBiasKss.toFixed(2)} 级隐性负荷再防崩溃。`
      : prof.subjectiveBiasKss <= -0.25
        ? `预测时已自动抵消 ${prof.subjectiveBiasKss.toFixed(2)} 级保守偏差，避免过度焦虑提醒。`
        : '直接使用你的原始体感输入进行高精度拟合。';

  insights.push({
    id: 'insight-bias',
    category: 'bias',
    title: biasTitle,
    summary: biasSummary,
    adaptationAction: biasAction,
    confidence: clamp(40 + store.totalObservations * 3, 40, 96),
    tone: prof.subjectiveBiasKss >= 0.25 ? 'rose' : 'emerald',
  });

  // 4. 最显著个体事件触发器
  const triggerCandidates = [
    { key: 'meal', val: prof.mealDipGain, name: '高碳餐后困倦敏感度', desc: `餐后血糖低谷对你影响达 ${prof.mealDipGain.toFixed(2)}×，午后 1h 易出现算力塌陷。`, act: '在午间重餐事件后自动加强预警并建议先轻度活动或错后冲刺。' },
    { key: 'nap', val: prof.napEfficiencyGain, name: '20m 小睡恢复效率', desc: `你的小睡恢复效率为 ${prof.napEfficiencyGain.toFixed(2)}×。`, act: prof.napEfficiencyGain >= 1.0 ? '优化排程时更优先穿插短时小睡泄压。' : '小睡控制严格 ≤20min 以规避睡眠惰性。' },
    { key: 'stress', val: prof.stressSensitivityGain, name: '高压应激反跳耗竭系数', desc: `面对突发高压任务，你的反跳耗能倍率为 ${prof.stressSensitivityGain.toFixed(2)}×（κ_drain=${p.drainRate.toFixed(2)}）。`, act: '连续高压工作后更早弹出保护性休息止损建议。' },
    { key: 'exercise', val: prof.exerciseGain, name: '有氧运动回血收益', desc: `运动对你的急性提神与深睡助益达 ${prof.exerciseGain.toFixed(2)}×。`, act: '低谷期优先推荐下午有氧而非强行堆叠咖啡因。' },
  ];
  triggerCandidates.sort((a, b) => Math.abs(b.val - 1.0) - Math.abs(a.val - 1.0));
  const topTrig = triggerCandidates[0];
  insights.push({
    id: 'insight-trigger',
    category: 'trigger',
    title: `个性化触发画像：${topTrig.name}`,
    summary: topTrig.desc,
    adaptationAction: topTrig.act,
    confidence: clamp(35 + (store.feedbackLogs?.length ?? 0) * 5, 35, 95),
    tone: 'purple',
  });

  // 5. 慢慢性债与节律振幅
  const debtPct = Number((p.chronicDebtL * 100).toFixed(1));
  insights.push({
    id: 'insight-debt',
    category: 'debt',
    title:
      p.chronicDebtL > 0.1
        ? `慢性睡眠债累积偏高（+${debtPct}%）`
        : p.chronicDebtL < -0.02
          ? `处于“存觉缓冲期”（${debtPct}%）`
          : `长期睡眠负债稳态平衡（${debtPct >= 0 ? '+' : ''}${debtPct}%）`,
    summary: `极坐标昼夜节律振幅 R_C = ${p.circadianAmplitude.toFixed(2)}，决定清醒巅峰与低谷的对比张力。`,
    adaptationAction:
      p.chronicDebtL > 0.1
        ? '系统已下调今日隐含起点精力，建议优先保证今夜完整睡眠窗口回补。'
        : '当前稳态与节律张力良好，可稳定承接高难度创造性投入。',
    confidence: clamp(50 + Math.round(store.totalDays * 1.5), 50, 96),
    tone: p.chronicDebtL > 0.1 ? 'rose' : 'emerald',
  });

  return insights;
}

/**
 * 主动式智能轻追问：挑出当前不确定度最高、最能帮产品迅速认识你的 1 个问题
 */
export function buildActiveCheckInPrompt(
  store: RhythmMemoryStore,
  modulators: EnergyModulatorEvent[]
): ActiveCheckInPrompt {
  const u = store.uncertainty;
  const prof = getPersonalProfile(store.params);
  const hasMeal = modulators.some((m) => m.kind === 'heavy_meal');
  const hasCaf = modulators.some((m) => m.kind === 'caffeine');

  // 归一化不确定度排序，找出最需要用户一句反馈的维度
  const ratios = [
    { key: 'halfLife' as const, r: u.sigmaHalfLife / 1.65 },
    { key: 'phi' as const, r: u.sigmaPhi / 1.35 },
    { key: 'tauD' as const, r: u.sigmaTauD / 0.95 },
    { key: 'drainRate' as const, r: (u.sigmaDrainRate ?? 0.28) / 0.28 },
  ];
  ratios.sort((a, b) => b.r - a.r);

  if (hasMeal && Math.abs(prof.mealDipGain - 1.0) < 0.08 && store.totalObservations < 10) {
    return {
      id: 'prompt-meal-dip',
      targetParam: 'mealDip',
      probeTime: 13.5,
      question: '刚才或平时午饭后 1 小时，你是不是特别容易眼皮发沉、掉算力？',
      reason: '你尚未校准「餐后血糖困倦敏感度」，点一下即可记住你的个人饭气攻心权重',
      quickOptions: [
        { label: '确实很困（+饭后低谷）', kssScore: 7, drainFeedback: 'normal', eventTag: 'post_meal_slump' },
        { label: '还好，挺精神', kssScore: 3, drainFeedback: 'normal', eventTag: 'none' },
      ],
    };
  }

  const top = ratios[0];
  if (top.key === 'halfLife' && hasCaf) {
    return {
      id: 'prompt-caffeine-hl',
      targetParam: 'halfLife',
      probeTime: 22.5,
      question: '下午/傍晚那杯咖啡，现在（或平时到睡前）让你感觉如何？',
      reason: `咖啡因半衰期不确定度最高 (±${u.sigmaHalfLife.toFixed(2)}h)，你的体感决定断药红线准确性`,
      quickOptions: [
        { label: '还很精神/怕睡不着', kssScore: 3, drainFeedback: 'normal', eventTag: 'post_caffeine_buzz' },
        { label: '已反跳犯困', kssScore: 7, drainFeedback: 'normal', eventTag: 'post_caffeine_crash' },
        { label: '昨晚被影响入睡', kssScore: 6, drainFeedback: 'heavier', eventTag: 'caffeine_insomnia' },
      ],
    };
  }

  if (top.key === 'tauD' || top.key === 'phi') {
    return {
      id: 'prompt-sleep-self',
      targetParam: top.key,
      probeTime: 9.0,
      question: '不用戴手表——告诉我昨晚大概几点睡、醒来脑子清亮吗？',
      reason: `只需 5 秒自报睡眠时长与醒后体感，即可校准你的内源谷值 ψ 与恢复时间常数 τ_d`,
      quickOptions: [
        { label: '醒来神清气爽', kssScore: 2, drainFeedback: 'lighter', eventTag: 'none' },
        { label: '有点发沉没缓过来', kssScore: 6, drainFeedback: 'heavier', eventTag: 'none' },
        { label: '填具体入睡/醒来时间 →', openSleepSelf: true },
      ],
    };
  }

  return {
    id: 'prompt-drain',
    targetParam: 'drainRate',
    probeTime: 20.5,
    question: '最近这波连续投入后，体感消耗比预想更累还是更轻松？',
    reason: `用于动态调整个体认知耗能系数 κ_drain=${store.params.drainRate.toFixed(2)}`,
    quickOptions: [
      { label: '比预想更耗神', kssScore: 7, drainFeedback: 'heavier', eventTag: 'stress_overwhelmed' },
      { label: '符合预期', kssScore: 5, drainFeedback: 'normal', eventTag: 'none' },
      { label: '比预想轻松', kssScore: 3, drainFeedback: 'lighter', eventTag: 'none' },
    ],
  };
}

/**
 * 生成 3 条“因你个人长期记忆而异”的动态行为/排程建议
 */
export function buildPersonalizedGuidance(
  store: RhythmMemoryStore,
  result: SimulationResult
): string[] {
  const p = store.params;
  const prof = getPersonalProfile(p);
  const cutoff = computeCaffeineCutoffHour(p);
  const peakStart = formatClock(p.phi + 5.2);
  const peakEnd = formatClock(p.phi + 8.4);

  const line1 = `为你锁定的黄金认知高峰为 ${peakStart}–${peakEnd}；今日咖啡因安全红线为 ${formatClock(cutoff)}（已结合你的 t₁/₂=${p.halfLife.toFixed(1)}h 与深睡敏感度 ${prof.caffeineSleepSensitivity.toFixed(2)}×）。`;

  let line2 = '目前你的主观自评与客观反应几乎零偏移，感到微困时即可信赖自身直觉安排微休息。';
  if (prof.subjectiveBiasKss >= 0.25) {
    line2 = `产品记住你常有“硬扛惯性”（偏移 +${prof.subjectiveBiasKss.toFixed(2)} 级）：即使此时觉得还能再战，也建议遵循左侧低谷预警及时止损。`;
  } else if (prof.mealDipGain >= 1.18) {
    line2 = `鉴于你对餐后血糖波动较敏感（${prof.mealDipGain.toFixed(2)}×），建议午饭后 1 小时安排轻整理任务，把高难度产出移至午后低谷之后。`;
  }

  let line3 = `当前推演目标节点脑力留存 ${result.examRetention.toFixed(1)}%，慢性睡眠债 L=${(p.chronicDebtL * 100).toFixed(1)}% 处于可控稳态。`;
  if (result.crashMinutes > 90 || p.chronicDebtL > 0.14) {
    line3 = `预计存在 ${(result.crashMinutes / 60).toFixed(1)}h 算力崩溃风险，且慢性债 L=+${(p.chronicDebtL * 100).toFixed(1)}%，强烈建议开启「DDL 止损重排」或今晚提前 30m 补觉。`;
  }

  return [line1, line2, line3];
}
