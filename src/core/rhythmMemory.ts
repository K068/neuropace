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

export const RHYTHM_MEMORY_STORAGE_KEY = 'neuropace_rhythm_memory_v2';

export interface DriftComparisonPoint {
  day: number;
  truePhi: number;
  adaptivePhi: number;
  staticAvgPhi: number;
}

/**
 * 依据累计沉淀天数与 5 维后验不确定度收敛情况计算长期节律成熟度 (0-100%)
 */
export function computeMaturityScore(
  totalDays: number,
  uncertainty: ParameterUncertainty
): number {
  const daysScore = 1 - Math.exp(-Math.max(0, totalDays) / 14.0);
  const phiPrecision = clamp(1 - (uncertainty.sigmaPhi - 0.14) / 1.25, 0, 1);
  const hlPrecision = clamp(1 - (uncertainty.sigmaHalfLife - 0.2) / 1.45, 0, 1);
  const drainPrecision = clamp(1 - ((uncertainty.sigmaDrainRate ?? 0.28) - 0.06) / 0.25, 0, 1);
  const tauPrecision = clamp(1 - (uncertainty.sigmaTauD - 0.16) / 0.82, 0, 1);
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
  return {
    version: 2,
    totalDays: 0,
    totalObservations: 0,
    maturityScore,
    params: { ...params },
    uncertainty: { ...uncertainty },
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
      parsed.version === 2 &&
      parsed.params &&
      parsed.uncertainty &&
      Array.isArray(parsed.epochs)
    ) {
      return parsed;
    }
  } catch {
    // 忽略沙盒/隐私模式 localStorage 异常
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
    // ignore storage quota errors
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

/**
 * 增量写入一次新观测纪元（融合卡尔曼过程漂移噪声 Q·Δd 与新后验分布，防止长期先验僵化）
 */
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
  }
): RhythmMemoryStore {
  const daysElapsed = Math.max(0, input.daysElapsed ?? 0);
  const nextTotalDays = Number((store.totalDays + daysElapsed).toFixed(1));
  const nextTotalObs = store.totalObservations + (input.observationsAdded ?? 1);

  const qPhi = 0.002 * daysElapsed;
  const qTauD = 0.0015 * daysElapsed;
  const qDrain = 0.0012 * daysElapsed;

  const fusedUncertainty: ParameterUncertainty = {
    ...input.nextUncertainty,
    sigmaPhi: Number(clamp(Math.sqrt(input.nextUncertainty.sigmaPhi ** 2 + qPhi), 0.12, 1.5).toFixed(3)),
    sigmaTauD: Number(clamp(Math.sqrt(input.nextUncertainty.sigmaTauD ** 2 + qTauD), 0.14, 1.0).toFixed(3)),
    sigmaDrainRate: Number(
      clamp(Math.sqrt((input.nextUncertainty.sigmaDrainRate ?? 0.28) ** 2 + qDrain), 0.05, 0.35).toFixed(3)
    ),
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
    bandHalfWidth: Number(input.bandHalfWidth.toFixed(1)),
    maturityScore,
  };

  const nextEpochs = [...store.epochs, epoch].slice(-45);
  return {
    version: 2,
    totalDays: nextTotalDays,
    totalObservations: nextTotalObs,
    maturityScore,
    params: { ...input.nextParams },
    uncertainty: fusedUncertainty,
    epochs: nextEpochs,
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
 * 增量长期沉淀推演：模拟持续使用 addDays 天（如 +7天 / +30天）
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

  const truePhi = clamp(store.params.phi + (rng() - 0.5) * 0.9, 2.2, 7.0);
  const trueTauD = clamp(store.params.tauD + (rng() - 0.5) * 0.65, 3.2, 5.4);
  const trueHalfLife = clamp(store.params.halfLife + (rng() - 0.5) * 1.1, 3.5, 8.2);
  const trueDrainRate = clamp(store.params.drainRate + (rng() - 0.5) * 0.35, 0.72, 1.38);

  let curParams: ChronotypeParams = { ...store.params };
  let curUnc: ParameterUncertainty = {
    ...store.uncertainty,
    stage: Math.max(store.uncertainty.stage, 2) as 0 | 1 | 2 | 3,
  };
  let curStore = { ...store, epochs: [...store.epochs] };

  const milestoneInterval = addDays <= 10 ? 2 : 5;

  for (let d = 1; d <= addDays; d++) {
    const pPhi = curUnc.sigmaPhi ** 2 + 0.0028;
    const pTauD = curUnc.sigmaTauD ** 2 + 0.002;
    const pHL = curUnc.sigmaHalfLife ** 2 + 0.0025;
    const pDrain = (curUnc.sigmaDrainRate ?? 0.28) ** 2 + 0.0018;

    const obsPhi = truePhi + (rng() - 0.5) * 0.55;
    const obsTauD = trueTauD + (rng() - 0.5) * 0.42;
    const obsHL = trueHalfLife + (rng() - 0.5) * 0.75;
    const obsDrain = trueDrainRate + (rng() - 0.5) * 0.22;

    const rPhi = 0.28 ** 2;
    const rTauD = 0.26 ** 2;
    const rHL = 0.45 ** 2;
    const rDrain = 0.14 ** 2;

    const kPhi = pPhi / (pPhi + rPhi);
    const kTauD = pTauD / (pTauD + rTauD);
    const kHL = pHL / (pHL + rHL);
    const kDrain = pDrain / (pDrain + rDrain);

    curParams = {
      ...curParams,
      phi: Number(clamp(curParams.phi + kPhi * (obsPhi - curParams.phi), 1.5, 7.8).toFixed(2)),
      tauD: Number(clamp(curParams.tauD + kTauD * (obsTauD - curParams.tauD), 3.0, 5.9).toFixed(2)),
      halfLife: Number(clamp(curParams.halfLife + kHL * (obsHL - curParams.halfLife), 2.8, 9.2).toFixed(2)),
      drainRate: Number(clamp(curParams.drainRate + kDrain * (obsDrain - curParams.drainRate), 0.55, 1.65).toFixed(2)),
    };

    curUnc = {
      ...curUnc,
      sigmaPhi: Number(Math.max(0.11, Math.sqrt((1 - kPhi) * pPhi)).toFixed(3)),
      sigmaTauD: Number(Math.max(0.14, Math.sqrt((1 - kTauD) * pTauD)).toFixed(3)),
      sigmaHalfLife: Number(Math.max(0.19, Math.sqrt((1 - kHL) * pHL)).toFixed(3)),
      sigmaDrainRate: Number(Math.max(0.055, Math.sqrt((1 - kDrain) * pDrain)).toFixed(3)),
      sigmaSensitivity: Number(Math.max(0.05, curUnc.sigmaSensitivity * 0.96).toFixed(3)),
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
        summary: `连续第 ${Math.round(curStore.totalDays + (d % milestoneInterval || milestoneInterval))} 天增量贝叶斯沉淀`,
        daysElapsed: d === addDays && d % milestoneInterval !== 0 ? d % milestoneInterval : milestoneInterval,
        observationsAdded: milestoneInterval * 2,
        bandHalfWidth: halfWidth,
      });
    }
  }

  return curStore;
}

/**
 * 作息突变 / 节律漂移追踪对照仿真：
 * 模拟开学早八/倒时差导致内源谷值 φ 突然前移 (默认 -1.5h)，
 * 对比「带自适应漂移噪声 Q + 突变检测的卡尔曼记忆」vs「静态历史均值」的追踪速度。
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
  const targetPhi = clamp(initialPhi + shiftHours, 1.8, 7.2);

  let curParams: ChronotypeParams = { ...store.params };
  let curUnc: ParameterUncertainty = {
    ...store.uncertainty,
    // 突变发生时创新残差触发自适应过程噪声膨胀 Q_burst，避免长久沉淀后的先验锁死
    sigmaPhi: Math.max(store.uncertainty.sigmaPhi, 0.36),
    stage: 3,
  };
  let curStore = { ...store, epochs: [...store.epochs] };

  // 静态历史均值基线（假设此前已累积了至少 20 天历史权重，因而滞后严重）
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
    // 真实节律在前 3 天内迅速过渡至新的早起相位
    const truePhi =
      d <= 3
        ? initialPhi + (targetPhi - initialPhi) * (d / 3)
        : targetPhi;
    const obsPhi = truePhi + (rng() - 0.5) * 0.32;

    // 静态平均法被过去历史牢牢拖住
    staticSum += obsPhi;
    staticCount += 1;
    const staticAvgPhi = staticSum / staticCount;

    // 自适应漂移卡尔曼：检测连续残差较大时注入过程漂移噪声 Q
    const innovation = obsPhi - curParams.phi;
    const qBurst = Math.abs(innovation) > 0.45 ? 0.08 : 0.008;
    const pPred = curUnc.sigmaPhi ** 2 + qBurst;
    const rObs = 0.24 ** 2;
    const gain = pPred / (pPred + rObs);

    const nextPhi = clamp(curParams.phi + gain * innovation, 1.5, 7.8);
    curParams = {
      ...curParams,
      phi: Number(nextPhi.toFixed(2)),
    };
    curUnc = {
      ...curUnc,
      sigmaPhi: Number(Math.max(0.13, Math.sqrt((1 - gain) * pPred)).toFixed(3)),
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
        summary: `作息突变追踪 Day +${d} (φ → ${curParams.phi.toFixed(2)}h)`,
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
      parsed.version === 2 &&
      parsed.params &&
      typeof parsed.params.phi === 'number' &&
      typeof parsed.params.drainRate === 'number' &&
      parsed.uncertainty &&
      Array.isArray(parsed.epochs)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}
