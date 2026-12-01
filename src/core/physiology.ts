import { circularDiffHours, wrap24 } from './ekf';
import { evaluateModulatorsAt } from './modulators';
import type {
  CaffeineDose,
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  SleepBlock,
} from './types';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function isTimeInBlocks(t: number, blocks: Array<{ start: number; end: number }>): boolean {
  for (let i = 0; i < blocks.length; i++) {
    if (t >= blocks[i].start && t < blocks[i].end) {
      return true;
    }
  }
  return false;
}

export function findActiveEffortIntensity(t: number, effortBlocks: EffortBlock[]): number {
  let maxInt = 0;
  for (let i = 0; i < effortBlocks.length; i++) {
    const b = effortBlocks[i];
    if (t >= b.start && t < b.end) {
      if (b.intensity > maxInt) maxInt = b.intensity;
    }
  }
  return maxInt;
}

export function computeCaffeineMgL(
  t: number,
  doses: CaffeineDose[],
  halfLife: number,
  weightKg: number
): number {
  const ka = 1.8;
  const ke = Math.LN2 / Math.max(1.5, halfLife);
  const vd = Math.max(25, 0.6 * weightKg);
  let total = 0;

  for (let i = 0; i < doses.length; i++) {
    const dose = doses[i];
    if (t <= dose.time) continue;
    const dt = t - dose.time;
    const denom = ka - ke;
    let plasma = 0;
    if (Math.abs(denom) < 1e-4) {
      plasma = (dose.mg / vd) * ka * dt * Math.exp(-ke * dt);
    } else {
      plasma =
        (dose.mg / vd) *
        (ka / denom) *
        (Math.exp(-ke * dt) - Math.exp(-ka * dt));
    }
    if (plasma > 0) total += plasma;
  }
  return total;
}

export function computeProcessC(t: number, phi: number): number {
  const omega = (2 * Math.PI) / 24;
  const h1 = 0.8 * Math.cos(omega * (t - (phi + 12)));
  const h2 = 0.2 * Math.cos(2 * omega * (t - (phi + 14.5)));
  return h1 + h2;
}

export function computeCaffeineMaskFactor(caffeineMgL: number): number {
  if (caffeineMgL <= 0) return 1.0;
  const ec50 = 2.0;
  const hill = 1.6;
  const cPow = Math.pow(caffeineMgL, hill);
  const ePow = Math.pow(ec50, hill);
  return 1.0 - (0.52 * cPow) / (ePow + cPow);
}

export function computeEffectiveSleepQuality(
  baseQuality: number,
  caffeineMgL: number,
  modSleepMult = 1.0,
  caffeineSleepSensitivity = 1.0
): number {
  return (baseQuality * modSleepMult) / (1 + 0.35 * caffeineSleepSensitivity * Math.max(0, caffeineMgL));
}

export interface AlertnessSeriesOutput {
  times: number[];
  processS: number[];
  processC: number[];
  caffeineMgL: number[];
  fatigueF: number[];
  chronicDebtL: number[];
  circadianAmplitude: number[];
  modulatorDelta: number[];
  phaseShiftHours: number[];
  sleepQualityMult: number[];
  alertness01: number[];
  predictedKss: number[];
  sleeping: boolean[];
}

export function computeAlertnessSeries(
  params: ChronotypeParams,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[] = [],
  durationHours = 72,
  dt = 0.25,
  initialS = 0.56
): AlertnessSeriesOutput {
  const steps = Math.floor(durationHours / dt) + 1;
  const times = new Array<number>(steps);
  const processS = new Array<number>(steps);
  const processC = new Array<number>(steps);
  const caffeineMgL = new Array<number>(steps);
  const fatigueF = new Array<number>(steps);
  const chronicDebtL = new Array<number>(steps);
  const circadianAmplitude = new Array<number>(steps);
  const modulatorDelta = new Array<number>(steps);
  const phaseShiftHours = new Array<number>(steps);
  const sleepQualityMult = new Array<number>(steps);
  const alertness01 = new Array<number>(steps);
  const predictedKss = new Array<number>(steps);
  const sleeping = new Array<boolean>(steps);

  let s = clamp(initialS, 0.05, 0.98);
  let f = 0.04;
  let lDebt = clamp(params.chronicDebtL ?? 0, -0.15, 0.45);
  let rc = clamp(params.circadianAmplitude ?? 1.0, 0.45, 1.25);

  for (let i = 0; i < steps; i++) {
    const t = Number((i * dt).toFixed(4));
    const hourOfDay = wrap24(t);
    const mod = evaluateModulatorsAt(t, modulators, params);
    const isMainSleep = isTimeInBlocks(t, sleepBlocks);
    const isSleep = isMainSleep || mod.isNapping;
    const effortInt = isSleep ? 0 : findActiveEffortIntensity(t, effortBlocks);

    const effectivePhi = wrap24(params.phi + mod.phaseShiftHours);
    const cVal = rc * computeProcessC(t, effectivePhi);
    const mCaf = computeCaffeineMaskFactor(mod.caffeineMgL);
    const sEff = s * mCaf;
    // McCauley 慢稳态慢性睡眠债 L(t) 叠加至有效稳态压力
    const sTotal = sEff + 0.65 * lDebt;

    const rawDrive =
      0.52 +
      0.36 * cVal -
      0.85 * (sTotal - 0.4) * params.sensitivity -
      0.95 * f +
      mod.acuteDelta;
    const alertness = 0.05 + 0.93 / (1 + Math.exp(-4.2 * (rawDrive - 0.48)));
    const kss = clamp(9.2 - 8.2 * alertness, 1.0, 9.0);

    times[i] = t;
    processS[i] = s;
    processC[i] = cVal;
    caffeineMgL[i] = mod.caffeineMgL;
    fatigueF[i] = f;
    chronicDebtL[i] = lDebt;
    circadianAmplitude[i] = rc;
    modulatorDelta[i] = mod.acuteDelta;
    phaseShiftHours[i] = mod.phaseShiftHours;
    sleepQualityMult[i] = mod.sleepQualityMult;
    alertness01[i] = alertness;
    predictedKss[i] = kss;
    sleeping[i] = isMainSleep;

    if (i < steps - 1) {
      const distFromBioNadir = Math.abs(circularDiffHours(hourOfDay, effectivePhi));
      const inBioNight = distFromBioNadir < 3.5;

      if (isSleep) {
        const cafSleepSens = params.personalProfile?.caffeineSleepSensitivity ?? 1.0;
        const qEff = Math.max(
          0.35,
          computeEffectiveSleepQuality(
            params.sleepQuality,
            mod.caffeineMgL,
            mod.sleepQualityMult,
            cafSleepSens
          )
        );
        const tauDEff = params.tauD / qEff;
        s = 0.05 + (s - 0.05) * Math.exp(-dt / tauDEff);
        f = f * Math.exp(-dt / 0.85);
        // 慢时间尺度恢复 (8h 正常睡眠刚好平衡 16h 清醒积累)
        lDebt = clamp(
          lDebt - 0.0044 * qEff * (1 + lDebt * 0.6) * dt,
          -0.15,
          0.45
        );
        if (inBioNight) {
          // 顺应生物钟的夜间睡眠略微修复极限环振幅 R_C
          rc = clamp(rc + 0.008 * (1.08 - rc) * dt, 0.45, 1.25);
        }
      } else {
        const effortLoad = effortInt * params.drainRate * mod.drainMult;
        const tauIEff = params.tauI / (1 + 0.14 * effortLoad);
        s = 1.0 - (1.0 - s) * Math.exp(-dt / tauIEff);
        if (effortInt > 0) {
          f = clamp(f + 0.042 * effortLoad * dt, 0, 0.45);
        } else {
          f = f * Math.exp(-dt / 2.2);
        }
        lDebt = clamp(
          lDebt + 0.0022 * (1 + 0.12 * effortLoad) * (1 - lDebt / 0.55) * dt,
          -0.15,
          0.45
        );
        // 夜间生物低谷期仍清醒或强光/蓝光抑制会衰减昼夜节律振幅 R_C
        if (inBioNight) {
          rc = clamp(rc - 0.015 * (rc - 0.55) * dt, 0.45, 1.25);
        } else if (mod.phaseShiftHours < -0.05) {
          // 晨间强光锚点巩固节律振幅
          rc = clamp(rc + 0.006 * (1.12 - rc) * dt, 0.45, 1.25);
        }
      }
    }
  }

  return {
    times,
    processS,
    processC,
    caffeineMgL,
    fatigueF,
    chronicDebtL,
    circadianAmplitude,
    modulatorDelta,
    phaseShiftHours,
    sleepQualityMult,
    alertness01,
    predictedKss,
    sleeping,
  };
}

export function computeConfidenceBand(
  params: ChronotypeParams,
  uncertainty: ParameterUncertainty | undefined,
  sleepBlocks: SleepBlock[],
  modulators: EnergyModulatorEvent[],
  effortBlocks: EffortBlock[] = [],
  durationHours = 72,
  dt = 0.25,
  initialS = 0.56
): { low: number[]; high: number[] } {
  const base = computeAlertnessSeries(
    params,
    sleepBlocks,
    modulators,
    effortBlocks,
    durationHours,
    dt,
    initialS
  );
  const n = base.alertness01.length;

  if (!uncertainty) {
    return {
      low: base.alertness01.map((a) => clamp(a * 100 - 3, 2, 99)),
      high: base.alertness01.map((a) => clamp(a * 100 + 3, 2, 99)),
    };
  }

  const sigmaDrain = uncertainty.sigmaDrainRate ?? 0.24;
  const perturbations: ChronotypeParams[] = [
    { ...params, phi: wrap24(params.phi - 1.96 * uncertainty.sigmaPhi) },
    { ...params, phi: wrap24(params.phi + 1.96 * uncertainty.sigmaPhi) },
    {
      ...params,
      halfLife: clamp(params.halfLife - 1.96 * uncertainty.sigmaHalfLife, 2.0, 12.0),
    },
    {
      ...params,
      halfLife: clamp(params.halfLife + 1.96 * uncertainty.sigmaHalfLife, 2.0, 12.0),
    },
    {
      ...params,
      tauD: clamp(params.tauD - 1.96 * uncertainty.sigmaTauD, 2.5, 7.0),
    },
    {
      ...params,
      tauD: clamp(params.tauD + 1.96 * uncertainty.sigmaTauD, 2.5, 7.0),
    },
    {
      ...params,
      sensitivity: clamp(params.sensitivity - 1.96 * uncertainty.sigmaSensitivity, 0.55, 1.65),
    },
    {
      ...params,
      sensitivity: clamp(params.sensitivity + 1.96 * uncertainty.sigmaSensitivity, 0.55, 1.65),
    },
    {
      ...params,
      drainRate: clamp(params.drainRate - 1.96 * sigmaDrain, 0.45, 1.85),
    },
    {
      ...params,
      drainRate: clamp(params.drainRate + 1.96 * sigmaDrain, 0.45, 1.85),
    },
  ];

  const seriesList = perturbations.map((p) =>
    computeAlertnessSeries(p, sleepBlocks, modulators, effortBlocks, durationHours, dt, initialS).alertness01
  );

  const low = new Array<number>(n);
  const high = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    const center = base.alertness01[i];
    let varSum = 0;
    for (let k = 0; k < 5; k++) {
      const minus = seriesList[2 * k][i];
      const plus = seriesList[2 * k + 1][i];
      const halfSpan = Math.max(
        Math.abs(plus - center),
        Math.abs(minus - center),
        Math.abs(plus - minus) * 0.5
      );
      varSum += halfSpan * halfSpan;
    }
    const radius = Math.sqrt(varSum) * 100;
    low[i] = clamp(center * 100 - radius, 2, 99);
    high[i] = clamp(center * 100 + radius, 2, 99);
  }

  return { low, high };
}

export function computeAverageBandWidth(low: number[], high: number[]): number {
  if (low.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < low.length; i++) {
    sum += high[i] - low[i];
  }
  return sum / low.length;
}
