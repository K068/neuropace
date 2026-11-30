import {
  clamp,
  computeAlertnessSeries,
  computeAverageBandWidth,
  computeConfidenceBand,
} from './physiology';
import type {
  ChronotypeParams,
  ColdStartInput,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  SleepBlock,
  SubjectiveDrainFeedback,
  WearableNightRecord,
} from './types';

function sleepDurationHours(bedHour: number, wakeHour: number): number {
  let diff = wakeHour - bedHour;
  if (diff <= 0) diff += 24;
  return clamp(diff, 2.0, 14.0);
}

function sleepMidpointHour(bedHour: number, durationHours: number): number {
  return ((bedHour + durationHours / 2) % 24 + 24) % 24;
}

export interface ColdStartOutput {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  msfHour: number;
  msfScHour: number;
  sdWork: number;
  sdFree: number;
  chronotypeLabel: string;
  caffeineGenotypeLabel: string;
}

/**
 * 阶 1: 冷启动定初值 (MCTQ + rMEQ + 咖啡因耐受初筛)
 */
export function calibrateColdStart(
  input: ColdStartInput,
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[] = []
): ColdStartOutput {
  const sdWork = sleepDurationHours(input.workBedHour, input.workWakeHour);
  const sdFree = sleepDurationHours(input.freeBedHour, input.freeWakeHour);
  const sdAvg = (5 * sdWork + 2 * sdFree) / 7;
  const msfHour = sleepMidpointHour(input.freeBedHour, sdFree);

  const msfScRaw = sdFree > sdWork ? msfHour - (sdFree - sdAvg) / 2 : msfHour;
  const msfScHour = ((msfScRaw % 24) + 24) % 24;

  const rMeqPhiOffset = (14 - clamp(input.rMeqScore, 4, 25)) * 0.12;
  const rawPhi = msfScHour + 0.45 + rMeqPhiOffset * 0.35;
  const phi = Number(clamp(rawPhi, 1.5, 7.8).toFixed(2));

  let halfLife = 5.0;
  halfLife -= clamp(input.dailyCups, 0, 4) * 0.42;
  halfLife += input.afternoonDisturbance * 1.45;
  halfLife += input.jitterSensitivity * 0.65;
  halfLife = Number(clamp(halfLife, 3.2, 8.8).toFixed(2));

  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi,
    halfLife,
  };

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Math.min(currentUncertainty.sigmaPhi, 0.62),
    sigmaHalfLife: Math.min(currentUncertainty.sigmaHalfLife, 0.88),
    stage: Math.max(currentUncertainty.stage, 1) as 0 | 1 | 2 | 3,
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
  const history = currentUncertainty.uncertaintyHistory.filter(
    (h) => h.label !== '阶1 冷启动'
  );
  nextUncertainty.uncertaintyHistory = [
    ...history,
    { label: '阶1 冷启动', width: avgWidth },
  ];

  let chronotypeLabel = '中间型节律';
  if (msfScHour < 3.4) chronotypeLabel = '早鸟型 (Morning Lark)';
  else if (msfScHour > 4.9) chronotypeLabel = '夜猫型 (Evening Owl)';

  let caffeineGenotypeLabel = '中速代谢型 (CYP1A2 *1A/*1F)';
  if (halfLife < 4.3) caffeineGenotypeLabel = '快代谢型 (CYP1A2 AA 倾向)';
  else if (halfLife > 6.4) caffeineGenotypeLabel = '慢代谢型 (CYP1A2 CC 倾向)';

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    msfHour: Number(msfHour.toFixed(2)),
    msfScHour: Number(msfScHour.toFixed(2)),
    sdWork: Number(sdWork.toFixed(2)),
    sdFree: Number(sdFree.toFixed(2)),
    chronotypeLabel,
    caffeineGenotypeLabel,
  };
}

/**
 * 阶 2: 穿戴设备客观睡眠结构校准
 */
export function calibrateFromWearable(
  records: WearableNightRecord[],
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[] = []
): {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  avgDuration: number;
  avgDeepRatio: number;
  avgRemRatio: number;
  avgMidpoint: number;
} {
  if (records.length === 0) {
    return {
      params: currentParams,
      uncertainty: currentUncertainty,
      avgDuration: 7.0,
      avgDeepRatio: 0.2,
      avgRemRatio: 0.2,
      avgMidpoint: 4.0,
    };
  }

  let durSum = 0;
  let deepSum = 0;
  let remSum = 0;
  let midSin = 0;
  let midCos = 0;

  for (const rec of records) {
    durSum += rec.durationHours;
    deepSum += rec.deepRatio;
    remSum += rec.remRatio;
    const mid = sleepMidpointHour(rec.bedHour, rec.durationHours);
    const angle = (mid / 24) * 2 * Math.PI;
    midSin += Math.sin(angle);
    midCos += Math.cos(angle);
  }

  const n = records.length;
  const avgDuration = durSum / n;
  const avgDeepRatio = deepSum / n;
  const avgRemRatio = remSum / n;
  let avgMidpoint = (Math.atan2(midSin / n, midCos / n) * 24) / (2 * Math.PI);
  if (avgMidpoint < 0) avgMidpoint += 24;

  const deepRemRatio = clamp(avgDeepRatio + avgRemRatio, 0.2, 0.62);
  const newTauD = Number(clamp(4.2 * (0.42 / deepRemRatio), 3.0, 5.9).toFixed(2));
  const newSleepQuality = Number(clamp(0.75 + (deepRemRatio - 0.28) * 1.35, 0.65, 1.15).toFixed(2));
  const blendedPhi = Number(
    clamp(0.65 * (avgMidpoint + 0.4) + 0.35 * currentParams.phi, 1.5, 7.8).toFixed(2)
  );

  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi: blendedPhi,
    tauD: newTauD,
    sleepQuality: newSleepQuality,
  };

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Math.min(currentUncertainty.sigmaPhi, 0.38),
    sigmaTauD: Math.min(currentUncertainty.sigmaTauD, 0.35),
    sigmaHalfLife: Math.min(currentUncertainty.sigmaHalfLife, 0.72),
    stage: Math.max(currentUncertainty.stage, 2) as 0 | 1 | 2 | 3,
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
  const history = currentUncertainty.uncertaintyHistory.filter(
    (h) => h.label !== '阶2 穿戴校准'
  );
  nextUncertainty.uncertaintyHistory = [
    ...history,
    { label: '阶2 穿戴校准', width: avgWidth },
  ];

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    avgDuration: Number(avgDuration.toFixed(2)),
    avgDeepRatio: Number((avgDeepRatio * 100).toFixed(1)),
    avgRemRatio: Number((avgRemRatio * 100).toFixed(1)),
    avgMidpoint: Number(avgMidpoint.toFixed(2)),
  };
}

function evalPredictedKssAt(
  time: number,
  params: ChronotypeParams,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[]
): number {
  const series = computeAlertnessSeries(
    params,
    sleepBlocks,
    modulators,
    effortBlocks,
    72,
    0.25,
    0.56
  );
  const idx = clamp(Math.round(time / 0.25), 0, series.predictedKss.length - 1);
  return series.predictedKss[idx];
}

/**
 * 阶 3: 2秒极简 KSS (1-9级) + 主观耗能体感 -> 4维扩展卡尔曼滤波器 (EKF)
 * 不限制活动类型，直接根据体感残差动态校准 [phi, halfLife, drainRate, sensitivity]
 */
export function calibrateWithKss(
  time: number,
  observedKss: number,
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  timestampLabel: string,
  effortBlocks: EffortBlock[] = [],
  drainFeedback: SubjectiveDrainFeedback = 'normal'
): {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  residual: number;
  deltaPhi: number;
  deltaHalfLife: number;
  deltaDrainRate: number;
} {
  const predBefore = evalPredictedKssAt(
    time,
    currentParams,
    sleepBlocks,
    modulators,
    effortBlocks
  );
  const innovation = clamp(observedKss, 1, 9) - predBefore;

  const epsPhi = 0.08;
  const epsHL = 0.1;
  const epsSens = 0.02;
  const epsDrain = 0.05;

  const jPhi =
    (evalPredictedKssAt(
      time,
      { ...currentParams, phi: currentParams.phi + epsPhi },
      sleepBlocks,
      modulators,
      effortBlocks
    ) -
      predBefore) /
    epsPhi;
  const jHL =
    (evalPredictedKssAt(
      time,
      { ...currentParams, halfLife: currentParams.halfLife + epsHL },
      sleepBlocks,
      modulators,
      effortBlocks
    ) -
      predBefore) /
    epsHL;
  const jSens =
    (evalPredictedKssAt(
      time,
      { ...currentParams, sensitivity: currentParams.sensitivity + epsSens },
      sleepBlocks,
      modulators,
      effortBlocks
    ) -
      predBefore) /
    epsSens;
  const jDrain =
    (evalPredictedKssAt(
      time,
      { ...currentParams, drainRate: currentParams.drainRate + epsDrain },
      sleepBlocks,
      modulators,
      effortBlocks
    ) -
      predBefore) /
    epsDrain;

  const sigmaDrain = currentUncertainty.sigmaDrainRate ?? 0.28;
  const p0 = currentUncertainty.sigmaPhi ** 2;
  const p1 = currentUncertainty.sigmaHalfLife ** 2;
  const p2 = currentUncertainty.sigmaSensitivity ** 2;
  const p3 = sigmaDrain ** 2;

  const rObs = 0.65 ** 2;
  const sInnov =
    jPhi * p0 * jPhi +
    jHL * p1 * jHL +
    jSens * p2 * jSens +
    jDrain * p3 * jDrain +
    rObs;

  const k0 = (p0 * jPhi) / sInnov;
  const k1 = (p1 * jHL) / sInnov;
  const k2 = (p2 * jSens) / sInnov;
  const k3 = (p3 * jDrain) / sInnov;

  // 若用户主动反馈当前活动体感比预想更耗神或更轻松，叠加温和的无偏先验微调
  const feedbackNudge =
    drainFeedback === 'heavier' ? 0.11 : drainFeedback === 'lighter' ? -0.09 : 0;

  const nextPhi = Number(clamp(currentParams.phi + k0 * innovation, 1.5, 8.0).toFixed(2));
  const nextHalfLife = Number(clamp(currentParams.halfLife + k1 * innovation, 2.5, 9.5).toFixed(2));
  const nextSens = Number(clamp(currentParams.sensitivity + k2 * innovation, 0.65, 1.55).toFixed(2));
  const nextDrainRate = Number(
    clamp(currentParams.drainRate + k3 * innovation + feedbackNudge, 0.55, 1.65).toFixed(2)
  );

  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi: nextPhi,
    halfLife: nextHalfLife,
    sensitivity: nextSens,
    drainRate: nextDrainRate,
  };

  const newSigmaPhi = Math.max(0.14, Math.sqrt(Math.max(0.008, (1 - k0 * jPhi) * p0)) * 0.92);
  const newSigmaHL = Math.max(0.2, Math.sqrt(Math.max(0.015, (1 - k1 * jHL) * p1)) * 0.92);
  const newSigmaSens = Math.max(0.045, Math.sqrt(Math.max(0.002, (1 - k2 * jSens) * p2)) * 0.88);
  const drainShrinkFactor = drainFeedback === 'normal' ? 0.91 : 0.84;
  const newSigmaDrain = Math.max(
    0.055,
    Math.sqrt(Math.max(0.003, (1 - k3 * jDrain) * p3)) * drainShrinkFactor
  );
  const newSigmaTauD = Math.max(0.16, currentUncertainty.sigmaTauD * 0.9);

  const predAfter = evalPredictedKssAt(
    time,
    nextParams,
    sleepBlocks,
    modulators,
    effortBlocks
  );
  const checkInNum = currentUncertainty.kssCheckIns.length + 1;

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Number(newSigmaPhi.toFixed(3)),
    sigmaHalfLife: Number(newSigmaHL.toFixed(3)),
    sigmaTauD: Number(newSigmaTauD.toFixed(3)),
    sigmaSensitivity: Number(newSigmaSens.toFixed(3)),
    sigmaDrainRate: Number(newSigmaDrain.toFixed(3)),
    stage: 3,
    kssCheckIns: [
      ...currentUncertainty.kssCheckIns,
      {
        id: `kss-${checkInNum}-${Date.now()}`,
        time,
        observedKss,
        predictedBefore: Number(predBefore.toFixed(1)),
        predictedAfter: Number(predAfter.toFixed(1)),
        drainFeedback,
        timestampLabel,
      },
    ],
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
    label: `KSS #${checkInNum}`,
    width: avgWidth,
  });

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    residual: Number(innovation.toFixed(2)),
    deltaPhi: Number((nextPhi - currentParams.phi).toFixed(2)),
    deltaHalfLife: Number((nextHalfLife - currentParams.halfLife).toFixed(2)),
    deltaDrainRate: Number((nextDrainRate - currentParams.drainRate).toFixed(2)),
  };
}
