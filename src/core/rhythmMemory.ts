import {
  circularDiffHours,
  createDiagCov5,
  ekfPredict5,
  ekfUpdateScalar5,
  extractSigmas5,
  type Theta5,
  wrap24,
} from './ekf';
import { clamp, computeAverageBandWidth, computeConfidenceBand } from './physiology';
import type {
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  RhythmEpoch,
  RhythmMemoryStore,
  SleepBlock,
} from './types';

export const RHYTHM_MEMORY_STORAGE_KEY = 'neuropace_rhythm_memory_v3';

export interface DriftComparisonPoint {
  day: number;
  truePhi: number;
  adaptivePhi: number;
  staticAvgPhi: number;
}

const DAILY_DRIFT_Q: Theta5 = [0.0028, 0.0022, 0.0018, 0.0014, 0.0008];

export function computeMaturityScore(
  totalDays: number,
  uncertainty: ParameterUncertainty
): number {
  const daysScore = 1 - Math.exp(-Math.max(0, totalDays) / 14.0);
  const phiPrecision = clamp(1 - (uncertainty.sigmaPhi - 0.12) / 1.25, 0, 1);
  const hlPrecision = clamp(1 - (uncertainty.sigmaHalfLife - 0.18) / 1.48, 0, 1);
  const drainPrecision = clamp(1 - ((uncertainty.sigmaDrainRate ?? 0.28) - 0.055) / 0.25, 0, 1);
  const tauPrecision = clamp(1 - (uncertainty.sigmaTauD - 0.14) / 0.82, 0, 1);
  const precisionAvg = (phiPrecision + hlPrecision + drainPrecision + tauPrecision) / 4;
  return Number(clamp(12 + 44 * daysScore + 44 * precisionAvg, 12, 99.5).toFixed(1));
}

export function createInitialRhythmMemory(
  params: ChronotypeParams,
  uncertainty: ParameterUncertainty,
  bandHalfWidth: number
): RhythmMemoryStore {
  const maturityScore = computeMaturityScore(0, uncertainty);
  const now = new Date().toISOString();
  const cov =
    uncertainty.cov5x5 && uncertainty.cov5x5.length === 25
      ? uncertainty.cov5x5.slice()
      : createDiagCov5([
          uncertainty.sigmaPhi,
          uncertainty.sigmaHalfLife,
          uncertainty.sigmaTauD,
          uncertainty.sigmaDrainRate ?? 0.28,
          uncertainty.sigmaSensitivity,
        ]);

  return {
    version: 3,
    totalDays: 0,
    totalObservations: 0,
    maturityScore,
    socialJetlagHours: 1.1,
    params: { ...params },
    uncertainty: { ...uncertainty, cov5x5: cov },
    epochs: [
      {
        id: 'epoch-0',
        dayIndex: 0,
        timestamp: now,
        source: 'prior',
        summary: '初始化群体先验基线',
        phi: params.phi,
        halfLife: params.halfLife,
        tauD: params.tauD,
        drainRate: params.drainRate,
        chronicDebtL: params.chronicDebtL,
        circadianAmplitude: params.circadianAmplitude,
        bandHalfWidth: Number(bandHalfWidth.toFixed(1)),
        maturityScore,
      },
    ],
    updatedAt: now,
  };
}

export function loadRhythmMemory(
  fallbackParams: ChronotypeParams,
  fallbackUncertainty: ParameterUncertainty,
  fallbackBandHalfWidth: number
): RhythmMemoryStore {
  try {
    const raw = globalThis.localStorage?.getItem(RHYTHM_MEMORY_STORAGE_KEY);
    if (!raw) {
      return createInitialRhythmMemory(
        fallbackParams,
        fallbackUncertainty,
        fallbackBandHalfWidth
      );
    }
    const parsed = JSON.parse(raw) as RhythmMemoryStore;
    if (
      parsed &&
      parsed.version === 3 &&
      parsed.params &&
      parsed.uncertainty &&
      Array.isArray(parsed.epochs)
    ) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return createInitialRhythmMemory(
    fallbackParams,
    fallbackUncertainty,
    fallbackBandHalfWidth
  );
}

export function saveRhythmMemory(store: RhythmMemoryStore): void {
  try {
    globalThis.localStorage?.setItem(RHYTHM_MEMORY_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore
  }
}

export function clearRhythmMemory(
  params: ChronotypeParams,
  uncertainty: ParameterUncertainty,
  bandHalfWidth: number
): RhythmMemoryStore {
  try {
    globalThis.localStorage?.removeItem(RHYTHM_MEMORY_STORAGE_KEY);
  } catch {
    // ignore
  }
  return createInitialRhythmMemory(params, uncertainty, bandHalfWidth);
}

export function applyIncrementalEpoch(
  store: RhythmMemoryStore,
  input: {
    nextParams: ChronotypeParams;
    nextUncertainty: ParameterUncertainty;
    source: RhythmEpoch['source'];
    summary: string;
    daysElapsed?: number;
    observationsAdded?: number;
    bandHalfWidth: number;
    socialJetlagHours?: number;
  }
): RhythmMemoryStore {
  const daysElapsed = Math.max(0, input.daysElapsed ?? 0);
  const nextTotalDays = Number((store.totalDays + daysElapsed).toFixed(1));
  const nextTotalObs = store.totalObservations + (input.observationsAdded ?? 1);

  const baseCov =
    input.nextUncertainty.cov5x5 && input.nextUncertainty.cov5x5.length === 25
      ? input.nextUncertainty.cov5x5
      : createDiagCov5([
          input.nextUncertainty.sigmaPhi,
          input.nextUncertainty.sigmaHalfLife,
          input.nextUncertainty.sigmaTauD,
          input.nextUncertainty.sigmaDrainRate ?? 0.28,
          input.nextUncertainty.sigmaSensitivity,
        ]);

  const predictedCov = ekfPredict5(baseCov, DAILY_DRIFT_Q, daysElapsed);
  const sigmas = extractSigmas5(predictedCov);

  const fusedUncertainty: ParameterUncertainty = {
    ...input.nextUncertainty,
    sigmaPhi: Number(clamp(sigmas[0], 0.11, 1.5).toFixed(3)),
    sigmaHalfLife: Number(clamp(sigmas[1], 0.16, 1.7).toFixed(3)),
    sigmaTauD: Number(clamp(sigmas[2], 0.14, 1.0).toFixed(3)),
    sigmaDrainRate: Number(clamp(sigmas[3], 0.05, 0.35).toFixed(3)),
    sigmaSensitivity: Number(clamp(sigmas[4], 0.04, 0.3).toFixed(3)),
    cov5x5: predictedCov,
  };

  const maturityScore = computeMaturityScore(nextTotalDays, fusedUncertainty);
  const now = new Date().toISOString();

  const epoch: RhythmEpoch = {
    id: `epoch-${store.epochs.length}-${Date.now()}`,
    dayIndex: nextTotalDays,
    timestamp: now,
    source: input.source,
    summary: input.summary,
    phi: input.nextParams.phi,
    halfLife: input.nextParams.halfLife,
    tauD: input.nextParams.tauD,
    drainRate: input.nextParams.drainRate,
    chronicDebtL: input.nextParams.chronicDebtL,
    circadianAmplitude: input.nextParams.circadianAmplitude,
    bandHalfWidth: Number(input.bandHalfWidth.toFixed(1)),
    maturityScore,
  };

  return {
    version: 3,
    totalDays: nextTotalDays,
    totalObservations: nextTotalObs,
    maturityScore,
    socialJetlagHours: input.socialJetlagHours ?? store.socialJetlagHours ?? 1.1,
    params: { ...input.nextParams },
    uncertainty: fusedUncertainty,
    epochs: [...store.epochs, epoch].slice(-45),
    updatedAt: now,
  };
}

function createMulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 增量长期沉淀推演 (使用 5×5 Joseph EKF + 圆周相位差 + McCauley L(t) 慢过程演化)
 */
export function simulateLongTermPrecipitation(
  store: RhythmMemoryStore,
  addDays: number,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[],
  seed = 20261201
): RhythmMemoryStore {
  const rng = createMulberry(seed + Math.round(store.totalDays * 100));

  const truePhi = wrap24(store.params.phi + (rng() - 0.5) * 0.9);
  const trueHalfLife = clamp(store.params.halfLife + (rng() - 0.5) * 1.1, 3.5, 8.2);
  const trueTauD = clamp(store.params.tauD + (rng() - 0.5) * 0.65, 3.2, 5.4);
  const trueDrainRate = clamp(store.params.drainRate + (rng() - 0.5) * 0.35, 0.72, 1.38);

  let curParams: ChronotypeParams = { ...store.params };
  let curCov =
    store.uncertainty.cov5x5 && store.uncertainty.cov5x5.length === 25
      ? store.uncertainty.cov5x5.slice()
      : createDiagCov5([
          store.uncertainty.sigmaPhi,
          store.uncertainty.sigmaHalfLife,
          store.uncertainty.sigmaTauD,
          store.uncertainty.sigmaDrainRate ?? 0.28,
          store.uncertainty.sigmaSensitivity,
        ]);

  let curUnc: ParameterUncertainty = {
    ...store.uncertainty,
    cov5x5: curCov,
    stage: 3,
  };
  let curStore = { ...store, epochs: [...store.epochs] };

  const milestoneInterval = addDays <= 10 ? 2 : 5;

  for (let d = 1; d <= addDays; d++) {
    // 1. 过程漂移预测 P_{k|k-1}
    curCov = ekfPredict5(curCov, DAILY_DRIFT_Q, 1);
    let theta: Theta5 = [
      curParams.phi,
      curParams.halfLife,
      curParams.tauD,
      curParams.drainRate,
      curParams.sensitivity,
    ];

    // 2. 逐通道 5×5 Joseph 更新 (相位圆周差、半衰期、τ_d、κ_drain)
    const obsPhi = wrap24(truePhi + (rng() - 0.5) * 0.55);
    const u1 = ekfUpdateScalar5(
      theta,
      curCov,
      [1, 0, 0, 0, 0],
      circularDiffHours(obsPhi, theta[0]),
      0.28 ** 2,
      true
    );
    theta = u1.theta;
    curCov = u1.cov;

    const obsHL = trueHalfLife + (rng() - 0.5) * 0.75;
    const u2 = ekfUpdateScalar5(theta, curCov, [0, 1, 0, 0, 0], obsHL - theta[1], 0.45 ** 2, true);
    theta = u2.theta;
    curCov = u2.cov;

    const obsTau = trueTauD + (rng() - 0.5) * 0.42;
    const u3 = ekfUpdateScalar5(theta, curCov, [0, 0, 1, 0, 0], obsTau - theta[2], 0.26 ** 2, true);
    theta = u3.theta;
    curCov = u3.cov;

    const obsDrain = trueDrainRate + (rng() - 0.5) * 0.22;
    const u4 = ekfUpdateScalar5(theta, curCov, [0, 0, 0, 1, 0], obsDrain - theta[3], 0.14 ** 2, true);
    theta = u4.theta;
    curCov = u4.cov;

    const sigmas = extractSigmas5(curCov);
    curParams = {
      ...curParams,
      phi: Number(wrap24(theta[0]).toFixed(2)),
      halfLife: Number(clamp(theta[1], 2.8, 9.2).toFixed(2)),
      tauD: Number(clamp(theta[2], 3.0, 5.9).toFixed(2)),
      drainRate: Number(clamp(theta[3], 0.55, 1.65).toFixed(2)),
      sensitivity: Number(clamp(theta[4], 0.65, 1.55).toFixed(2)),
      // 规律长期同步使慢性睡眠债逐渐回归平稳健康区间、节律振幅回升
      chronicDebtL: Number(clamp(curParams.chronicDebtL * 0.92, -0.05, 0.45).toFixed(3)),
      circadianAmplitude: Number(clamp(curParams.circadianAmplitude + 0.015 * (1.06 - curParams.circadianAmplitude), 0.55, 1.15).toFixed(2)),
    };

    curUnc = {
      ...curUnc,
      sigmaPhi: Number(Math.max(0.11, sigmas[0]).toFixed(3)),
      sigmaHalfLife: Number(Math.max(0.18, sigmas[1]).toFixed(3)),
      sigmaTauD: Number(Math.max(0.14, sigmas[2]).toFixed(3)),
      sigmaDrainRate: Number(Math.max(0.055, sigmas[3]).toFixed(3)),
      sigmaSensitivity: Number(Math.max(0.05, sigmas[4]).toFixed(3)),
      cov5x5: curCov,
      stage: 3,
    };

    if (d % milestoneInterval === 0 || d === addDays) {
      const band = computeConfidenceBand(
        curParams,
        curUnc,
        sleepBlocks,
        modulators,
        effortBlocks,
        72,
        0.5
      );
      const halfWidth = computeAverageBandWidth(band.low, band.high) / 2;
      curStore = applyIncrementalEpoch(curStore, {
        nextParams: curParams,
        nextUncertainty: curUnc,
        source: 'daily_sync',
        summary: `连续第 ${Math.round(curStore.totalDays + (d % milestoneInterval || milestoneInterval))} 天 5×5 EKF 沉淀`,
        daysElapsed: d === addDays && d % milestoneInterval !== 0 ? d % milestoneInterval : milestoneInterval,
        observationsAdded: milestoneInterval * 2,
        bandHalfWidth: halfWidth,
        socialJetlagHours: Number(clamp((curStore.socialJetlagHours ?? 1.4) * 0.97, 0.35, 2.5).toFixed(2)),
      });
    }
  }

  return curStore;
}

/**
 * 模拟连续慢性睡眠限制 (连熬5天每晚5h) 或 考前存觉 (连续3晚9.5h) 对 L(t) 与 R_C 的直接影响
 */
export function simulateChronicDebtScenario(
  store: RhythmMemoryStore,
  mode: 'restrict_5d' | 'bank_3d',
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[]
): RhythmMemoryStore {
  const days = mode === 'restrict_5d' ? 5 : 3;
  const targetL =
    mode === 'restrict_5d'
      ? clamp(store.params.chronicDebtL + 0.14, 0.08, 0.36)
      : clamp(store.params.chronicDebtL - 0.14, -0.14, 0.05);
  const targetRc =
    mode === 'restrict_5d'
      ? clamp(store.params.circadianAmplitude - 0.14, 0.65, 1.1)
      : clamp(store.params.circadianAmplitude + 0.08, 0.75, 1.15);

  const nextParams: ChronotypeParams = {
    ...store.params,
    chronicDebtL: Number(targetL.toFixed(3)),
    circadianAmplitude: Number(targetRc.toFixed(2)),
  };

  const band = computeConfidenceBand(
    nextParams,
    store.uncertainty,
    sleepBlocks,
    modulators,
    effortBlocks,
    72,
    0.5
  );
  const halfWidth = computeAverageBandWidth(band.low, band.high) / 2;

  return applyIncrementalEpoch(store, {
    nextParams,
    nextUncertainty: store.uncertainty,
    source: 'daily_sync',
    summary:
      mode === 'restrict_5d'
        ? '连熬5天每晚5h：慢性睡眠债 L(t) 上升、节律振幅衰减'
        : '考前3天存觉修复：慢性睡眠债清零并储备负债务缓冲',
    daysElapsed: days,
    observationsAdded: days,
    bandHalfWidth: halfWidth,
  });
}

/**
 * 作息突变 / 节律漂移追踪对照仿真 (使用圆周时钟差与突发过程噪声 Q_burst)
 */
export function simulateScheduleShiftDrift(
  store: RhythmMemoryStore,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[],
  shiftHours = -1.5,
  days = 14,
  seed = 20261205
): {
  store: RhythmMemoryStore;
  driftComparison: DriftComparisonPoint[];
} {
  const rng = createMulberry(seed + Math.round(store.totalDays * 31));
  const initialPhi = store.params.phi;

  let curParams: ChronotypeParams = { ...store.params };
  let curCov =
    store.uncertainty.cov5x5 && store.uncertainty.cov5x5.length === 25
      ? store.uncertainty.cov5x5.slice()
      : createDiagCov5([
          Math.max(store.uncertainty.sigmaPhi, 0.36),
          store.uncertainty.sigmaHalfLife,
          store.uncertainty.sigmaTauD,
          store.uncertainty.sigmaDrainRate ?? 0.28,
          store.uncertainty.sigmaSensitivity,
        ]);
  curCov[0] = Math.max(curCov[0], 0.36 ** 2);

  let curUnc: ParameterUncertainty = {
    ...store.uncertainty,
    sigmaPhi: Math.max(store.uncertainty.sigmaPhi, 0.36),
    cov5x5: curCov,
    stage: 3,
  };
  let curStore = { ...store, epochs: [...store.epochs] };

  const staticPriorWeight = Math.max(20, store.totalDays);
  let staticSum = initialPhi * staticPriorWeight;
  let staticCount = staticPriorWeight;

  const driftComparison: DriftComparisonPoint[] = [
    {
      day: 0,
      truePhi: Number(initialPhi.toFixed(2)),
      adaptivePhi: Number(curParams.phi.toFixed(2)),
      staticAvgPhi: Number(initialPhi.toFixed(2)),
    },
  ];

  for (let d = 1; d <= days; d++) {
    const stepFrac = d <= 3 ? d / 3 : 1;
    const truePhi = wrap24(initialPhi + shiftHours * stepFrac);
    const obsPhi = wrap24(truePhi + (rng() - 0.5) * 0.32);

    staticSum += initialPhi + circularDiffHours(obsPhi, initialPhi);
    staticCount += 1;
    const staticAvgPhi = wrap24(staticSum / staticCount);

    const innovation = circularDiffHours(obsPhi, curParams.phi);
    const qBurst = Math.abs(innovation) > 0.45 ? 0.08 : 0.008;
    curCov = ekfPredict5(curCov, [qBurst, 0.001, 0.001, 0.001, 0.0005], 1);

    const theta: Theta5 = [
      curParams.phi,
      curParams.halfLife,
      curParams.tauD,
      curParams.drainRate,
      curParams.sensitivity,
    ];
    const upd = ekfUpdateScalar5(theta, curCov, [1, 0, 0, 0, 0], innovation, 0.24 ** 2, true);
    curCov = upd.cov;
    const sigmas = extractSigmas5(curCov);

    curParams = {
      ...curParams,
      phi: Number(wrap24(upd.theta[0]).toFixed(2)),
    };
    curUnc = {
      ...curUnc,
      sigmaPhi: Number(Math.max(0.13, sigmas[0]).toFixed(3)),
      cov5x5: curCov,
    };

    driftComparison.push({
      day: d,
      truePhi: Number(truePhi.toFixed(2)),
      adaptivePhi: curParams.phi,
      staticAvgPhi: Number(staticAvgPhi.toFixed(2)),
    });

    if (d % 3 === 0 || d === days) {
      const band = computeConfidenceBand(
        curParams,
        curUnc,
        sleepBlocks,
        modulators,
        effortBlocks,
        72,
        0.5
      );
      const halfWidth = computeAverageBandWidth(band.low, band.high) / 2;
      curStore = applyIncrementalEpoch(curStore, {
        nextParams: curParams,
        nextUncertainty: curUnc,
        source: 'daily_sync',
        summary: `作息突变追踪 Day +${d} (ψ → ${curParams.phi.toFixed(2)}h)`,
        daysElapsed: d === days && d % 3 !== 0 ? d % 3 : 3,
        observationsAdded: 3,
        bandHalfWidth: halfWidth,
      });
    }
  }

  return { store: curStore, driftComparison };
}

export function serializeRhythmMemory(store: RhythmMemoryStore): string {
  return JSON.stringify(store, null, 2);
}

export function parseRhythmMemoryJson(jsonText: string): RhythmMemoryStore | null {
  try {
    const parsed = JSON.parse(jsonText) as RhythmMemoryStore;
    if (
      parsed &&
      (parsed.version === 2 || parsed.version === 3) &&
      parsed.params &&
      typeof parsed.params.phi === 'number' &&
      typeof parsed.params.drainRate === 'number' &&
      parsed.uncertainty &&
      Array.isArray(parsed.epochs)
    ) {
      return {
        ...parsed,
        version: 3,
        params: {
          ...parsed.params,
          circadianAmplitude: parsed.params.circadianAmplitude ?? 1.0,
          chronicDebtL: parsed.params.chronicDebtL ?? 0.0,
          forgettingRate: parsed.params.forgettingRate ?? 1.0,
        },
      };
    }
    return null;
  } catch {
    return null;
  }
}
