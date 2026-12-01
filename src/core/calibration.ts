import {
  circularDiffHours,
  circularMeanHours,
  createDiagCov5,
  ekfUpdateScalar5,
  extractSigmas5,
  type Theta5,
  wrap24,
} from './ekf';
import {
  clamp,
  computeAlertnessSeries,
  computeAverageBandWidth,
  computeConfidenceBand,
} from './physiology';
import {
  type BlindSpotAlert,
  detectFatigueBlindSpot,
  evaluatePvtTrials,
  type PvtSummary,
} from './pvt';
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
  return wrap24(bedHour + durationHours / 2);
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

function clampTheta5(theta: Theta5): Theta5 {
  return [
    wrap24(theta[0]),
    Number(clamp(theta[1], 2.4, 9.6).toFixed(2)),
    Number(clamp(theta[2], 2.8, 6.2).toFixed(2)),
    Number(clamp(theta[3], 0.55, 1.65).toFixed(2)),
    Number(clamp(theta[4], 0.65, 1.55).toFixed(2)),
  ];
}

export interface ColdStartOutput {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  msfHour: number;
  msfScHour: number;
  sdWork: number;
  sdFree: number;
  socialJetlagHours: number;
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
  const mswHour = sleepMidpointHour(input.workBedHour, sdWork);
  const msfHour = sleepMidpointHour(input.freeBedHour, sdFree);
  const socialJetlagHours = Number(Math.abs(circularDiffHours(msfHour, mswHour)).toFixed(2));

  const msfScRaw = sdFree > sdWork ? msfHour - (sdFree - sdAvg) / 2 : msfHour;
  const msfScHour = wrap24(msfScRaw);

  const rMeqPhiOffset = (14 - clamp(input.rMeqScore, 4, 25)) * 0.12;
  const rawPhi = msfScHour + 0.45 + rMeqPhiOffset * 0.35;
  const phi = Number(wrap24(clamp(rawPhi, 1.5, 7.8)).toFixed(2));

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

  const sigmaPhi = Math.min(currentUncertainty.sigmaPhi, 0.62);
  const sigmaHalfLife = Math.min(currentUncertainty.sigmaHalfLife, 0.88);
  const cov5 = ensureCov5(currentUncertainty);
  cov5[0] = Math.min(cov5[0], sigmaPhi * sigmaPhi);
  cov5[6] = Math.min(cov5[6], sigmaHalfLife * sigmaHalfLife);

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi,
    sigmaHalfLife,
    cov5x5: cov5,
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
    socialJetlagHours,
    chronotypeLabel,
    caffeineGenotypeLabel,
  };
}

/**
 * 阶 2: 穿戴设备客观睡眠 + 心率/HRV 校准 (融入夜间最低心率去遮蔽相位锚点与 HRV 恢复效率)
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
  avgHrNadir?: number;
  avgHrvMs?: number;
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
  const midpoints: number[] = [];
  const hrNadirs: number[] = [];
  const hrvList: number[] = [];

  for (const rec of records) {
    durSum += rec.durationHours;
    deepSum += rec.deepRatio;
    remSum += rec.remRatio;
    midpoints.push(sleepMidpointHour(rec.bedHour, rec.durationHours));
    if (typeof rec.hrNadirHour === 'number' && Number.isFinite(rec.hrNadirHour)) {
      hrNadirs.push(rec.hrNadirHour);
    }
    if (typeof rec.hrvSdnnMs === 'number' && Number.isFinite(rec.hrvSdnnMs)) {
      hrvList.push(rec.hrvSdnnMs);
    }
  }

  const n = records.length;
  const avgDuration = durSum / n;
  const avgDeepRatio = deepSum / n;
  const avgRemRatio = remSum / n;
  const avgMidpoint = circularMeanHours(midpoints);
  const avgHrNadir = hrNadirs.length > 0 ? circularMeanHours(hrNadirs) : undefined;
  const avgHrvMs =
    hrvList.length > 0 ? hrvList.reduce((a, b) => a + b, 0) / hrvList.length : undefined;

  // 若存在心率最低谷 (不受早八闹钟截断睡眠中点影响)，优先用 HR nadir 联合校准内源谷值 φ
  const targetPhiObs =
    avgHrNadir !== undefined
      ? wrap24(avgHrNadir + 0.15)
      : wrap24(avgMidpoint + 0.4);

  const deepRemRatio = clamp(avgDeepRatio + avgRemRatio, 0.2, 0.62);
  let targetTauD = clamp(4.2 * (0.42 / deepRemRatio), 3.0, 5.9);
  if (avgHrvMs !== undefined) {
    // HRV SDNN 较低 (<38ms) 反映交感残留/恢复较慢，适当微调 τ_d
    const hrvFactor = clamp(50 / Math.max(22, avgHrvMs), 0.88, 1.15);
    targetTauD = clamp(targetTauD * hrvFactor, 3.0, 5.9);
  }
  const newSleepQuality = Number(
    clamp(0.75 + (deepRemRatio - 0.28) * 1.35, 0.65, 1.15).toFixed(2)
  );

  // 通过 5×5 EKF 同化客观相位观测与 τ_d 观测
  let theta: Theta5 = [
    currentParams.phi,
    currentParams.halfLife,
    currentParams.tauD,
    currentParams.drainRate,
    currentParams.sensitivity,
  ];
  let cov = ensureCov5(currentUncertainty);

  const phiInnov = circularDiffHours(targetPhiObs, theta[0]);
  const rPhiObs = avgHrNadir !== undefined ? 0.28 ** 2 : 0.42 ** 2;
  const updPhi = ekfUpdateScalar5(theta, cov, [1, 0, 0, 0, 0], phiInnov, rPhiObs, true);
  theta = clampTheta5(updPhi.theta);
  cov = updPhi.cov;

  const tauInnov = targetTauD - theta[2];
  const updTau = ekfUpdateScalar5(theta, cov, [0, 0, 1, 0, 0], tauInnov, 0.32 ** 2, true);
  theta = clampTheta5(updTau.theta);
  cov = updTau.cov;

  // 依据近数晚平均睡眠时长更新 McCauley 慢性睡眠债基准 L(0)
  const dailyDebtDelta = (7.6 - avgDuration) * 0.018;
  const nextChronicDebtL = Number(
    clamp(currentParams.chronicDebtL * 0.5 + dailyDebtDelta * Math.min(5, n), -0.15, 0.42).toFixed(3)
  );

  const sigmas = extractSigmas5(cov);

  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi: Number(theta[0].toFixed(2)),
    halfLife: theta[1],
    tauD: theta[2],
    drainRate: theta[3],
    sensitivity: theta[4],
    sleepQuality: newSleepQuality,
    chronicDebtL: nextChronicDebtL,
  };

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Number(Math.min(0.38, sigmas[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.min(0.72, sigmas[1]).toFixed(3)),
    sigmaTauD: Number(Math.min(0.35, sigmas[2]).toFixed(3)),
    sigmaDrainRate: Number(sigmas[3].toFixed(3)),
    sigmaSensitivity: Number(sigmas[4].toFixed(3)),
    cov5x5: cov,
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
    avgHrNadir: avgHrNadir !== undefined ? Number(avgHrNadir.toFixed(2)) : undefined,
    avgHrvMs: avgHrvMs !== undefined ? Math.round(avgHrvMs) : undefined,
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

function run5x5AlertnessEkfUpdate(
  time: number,
  targetKss: number,
  rObs: number,
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[],
  drainNudge = 0
): {
  params: ChronotypeParams;
  cov5x5: number[];
  sigmas: [number, number, number, number, number];
  predBefore: number;
  predAfter: number;
  innovation: number;
} {
  const predBefore = evalPredictedKssAt(
    time,
    currentParams,
    sleepBlocks,
    modulators,
    effortBlocks
  );
  const innovation = clamp(targetKss, 1, 9) - predBefore;

  const epsPhi = 0.08;
  const epsHL = 0.1;
  const epsTau = 0.08;
  const epsDrain = 0.05;
  const epsSens = 0.02;

  const jPhi =
    (evalPredictedKssAt(
      time,
      { ...currentParams, phi: wrap24(currentParams.phi + epsPhi) },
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
  const jTau =
    (evalPredictedKssAt(
      time,
      { ...currentParams, tauD: currentParams.tauD + epsTau },
      sleepBlocks,
      modulators,
      effortBlocks
    ) -
      predBefore) /
    epsTau;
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

  const theta0: Theta5 = [
    currentParams.phi,
    currentParams.halfLife,
    currentParams.tauD,
    currentParams.drainRate,
    currentParams.sensitivity,
  ];
  const cov0 = ensureCov5(currentUncertainty);

  const upd = ekfUpdateScalar5(
    theta0,
    cov0,
    [jPhi, jHL, jTau, jDrain, jSens],
    innovation,
    rObs,
    true
  );

  const clampedTheta = clampTheta5([
    upd.theta[0],
    upd.theta[1],
    upd.theta[2],
    upd.theta[3] + drainNudge,
    upd.theta[4],
  ]);

  const sigmas = extractSigmas5(upd.cov);
  const nextParams: ChronotypeParams = {
    ...currentParams,
    phi: Number(clampedTheta[0].toFixed(2)),
    halfLife: clampedTheta[1],
    tauD: clampedTheta[2],
    drainRate: clampedTheta[3],
    sensitivity: clampedTheta[4],
  };

  const predAfter = evalPredictedKssAt(
    time,
    nextParams,
    sleepBlocks,
    modulators,
    effortBlocks
  );

  return {
    params: nextParams,
    cov5x5: upd.cov,
    sigmas,
    predBefore,
    predAfter,
    innovation,
  };
}

/**
 * 阶 3a: 2秒极简 KSS (1-9级) + 主观耗能体感 -> 5×5 Joseph 稳定形式全协方差 EKF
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
  const drainNudge =
    drainFeedback === 'heavier' ? 0.11 : drainFeedback === 'lighter' ? -0.09 : 0;

  const res = run5x5AlertnessEkfUpdate(
    time,
    observedKss,
    0.65 ** 2,
    currentParams,
    currentUncertainty,
    sleepBlocks,
    modulators,
    effortBlocks,
    drainNudge
  );

  // 若用户主动给出耗能体感，适度收窄 drainRate 方差
  const cov = res.cov5x5.slice();
  if (drainFeedback !== 'normal') {
    cov[18] = Math.max(0.05 ** 2, cov[18] * 0.78);
  }
  const sigmas = extractSigmas5(cov);
  const checkInNum = currentUncertainty.kssCheckIns.length + 1;

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Number(Math.max(0.12, sigmas[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.max(0.18, sigmas[1]).toFixed(3)),
    sigmaTauD: Number(Math.max(0.15, sigmas[2]).toFixed(3)),
    sigmaDrainRate: Number(Math.max(0.055, sigmas[3]).toFixed(3)),
    sigmaSensitivity: Number(Math.max(0.045, sigmas[4]).toFixed(3)),
    cov5x5: cov,
    stage: 3,
    kssCheckIns: [
      ...currentUncertainty.kssCheckIns,
      {
        id: `kss-${checkInNum}-${Date.now()}`,
        time,
        observedKss,
        predictedBefore: Number(res.predBefore.toFixed(1)),
        predictedAfter: Number(res.predAfter.toFixed(1)),
        drainFeedback,
        timestampLabel,
      },
    ],
    uncertaintyHistory: [...currentUncertainty.uncertaintyHistory],
  };

  const band = computeConfidenceBand(
    res.params,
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
    params: res.params,
    uncertainty: nextUncertainty,
    residual: Number(res.innovation.toFixed(2)),
    deltaPhi: Number(circularDiffHours(res.params.phi, currentParams.phi).toFixed(2)),
    deltaHalfLife: Number((res.params.halfLife - currentParams.halfLife).toFixed(2)),
    deltaDrainRate: Number((res.params.drainRate - currentParams.drainRate).toFixed(2)),
  };
}

/**
 * 阶 3b: 15 秒微版 PVT 客观反应时锚点校准 + Van Dongen 隐性疲劳盲区检测
 */
export function calibrateWithPvt(
  time: number,
  rtMsList: number[],
  currentParams: ChronotypeParams,
  currentUncertainty: ParameterUncertainty,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  timestampLabel: string,
  effortBlocks: EffortBlock[] = [],
  explicitSubjectiveKss?: number
): {
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  pvtSummary: PvtSummary;
  blindSpot: BlindSpotAlert;
} {
  const pvtSummary = evaluatePvtTrials(rtMsList);
  const latestSubj =
    explicitSubjectiveKss ??
    currentUncertainty.kssCheckIns[currentUncertainty.kssCheckIns.length - 1]?.observedKss ??
    evalPredictedKssAt(time, currentParams, sleepBlocks, modulators, effortBlocks);

  const blindSpot = detectFatigueBlindSpot(latestSubj, pvtSummary.equivalentKss);

  // 客观反应时测试噪声更小 (R_PVT = 0.40^2)，比主观 KSS 拥有更强的贝叶斯收敛权重
  const res = run5x5AlertnessEkfUpdate(
    time,
    pvtSummary.equivalentKss,
    0.4 ** 2,
    currentParams,
    currentUncertainty,
    sleepBlocks,
    modulators,
    effortBlocks,
    blindSpot.isBlindSpot ? 0.08 : 0
  );

  // 若发现主观钝化盲区，同步微幅上修慢性睡眠债 L(0)
  const nextParams: ChronotypeParams = {
    ...res.params,
    chronicDebtL: blindSpot.isBlindSpot
      ? Number(clamp(res.params.chronicDebtL + 0.04, -0.15, 0.45).toFixed(3))
      : res.params.chronicDebtL,
  };

  const sigmas = extractSigmas5(res.cov5x5);
  const prevPvt = currentUncertainty.pvtCheckIns ?? [];
  const pvtNum = prevPvt.length + 1;

  const nextUncertainty: ParameterUncertainty = {
    ...currentUncertainty,
    sigmaPhi: Number(Math.max(0.11, sigmas[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.max(0.16, sigmas[1]).toFixed(3)),
    sigmaTauD: Number(Math.max(0.14, sigmas[2]).toFixed(3)),
    sigmaDrainRate: Number(Math.max(0.05, sigmas[3]).toFixed(3)),
    sigmaSensitivity: Number(Math.max(0.04, sigmas[4]).toFixed(3)),
    cov5x5: res.cov5x5,
    stage: 3,
    pvtCheckIns: [
      ...prevPvt,
      {
        id: `pvt-${pvtNum}-${Date.now()}`,
        time,
        meanRtMs: pvtSummary.meanRtMs,
        lapses: pvtSummary.lapses,
        equivalentKss: pvtSummary.equivalentKss,
        blindSpotDetected: blindSpot.isBlindSpot,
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
    label: `PVT #${pvtNum}`,
    width: avgWidth,
  });

  return {
    params: nextParams,
    uncertainty: nextUncertainty,
    pvtSummary,
    blindSpot,
  };
}
