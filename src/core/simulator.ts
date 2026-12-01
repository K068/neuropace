import { createDiagCov5 } from './ekf';
import { computeEncodingEfficiency, stepMemoryState } from './memory';
import { caffeineDosesToModulators, modulatorsToCaffeineDoses } from './modulators';
import {
  clamp,
  computeAlertnessSeries,
  computeConfidenceBand,
  computeEffectiveSleepQuality,
  isTimeInBlocks,
} from './physiology';
import type {
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  SimulationConfig,
  SimulationResult,
  SimulationWarning,
  SleepBlock,
  TimelinePoint,
} from './types';

export function formatSimTime(t: number): string {
  const day = Math.floor(t / 24) + 1;
  const hourFloat = ((t % 24) + 24) % 24;
  const hh = Math.floor(hourFloat);
  const mm = Math.round((hourFloat - hh) * 60) % 60;
  return `D${day} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function computeCaffeineCutoffHour(params: ChronotypeParams): number {
  const typicalBedtime = ((params.phi - 3.25) % 24 + 24) % 24;
  const cutoff = typicalBedtime - 1.6 * params.halfLife;
  return ((cutoff % 24) + 24) % 24;
}

function resolveModulators(config: SimulationConfig): EnergyModulatorEvent[] {
  if (config.modulators) return config.modulators;
  if (config.caffeineDoses) return caffeineDosesToModulators(config.caffeineDoses);
  return [];
}

function resolveEffortBlocks(config: SimulationConfig): EffortBlock[] {
  if (config.effortBlocks) return config.effortBlocks;
  if (config.reviewSessions) {
    return config.reviewSessions.map((r) => ({
      id: r.id,
      start: r.start,
      end: r.end,
      label: r.label,
      intensity: r.intensity ?? 1.0,
      memoryCoupled: true,
    }));
  }
  return [];
}

export function runSimulation(config: SimulationConfig): SimulationResult {
  const durationHours = config.durationHours ?? 72;
  const dt = config.dt ?? 0.25;
  const initialS = config.initialS ?? 0.56;
  const modulators = resolveModulators(config);
  const effortBlocks = resolveEffortBlocks(config);
  const memoryBlocks = effortBlocks.filter((b) => b.memoryCoupled !== false);

  const series = computeAlertnessSeries(
    config.params,
    config.sleepBlocks,
    modulators,
    effortBlocks,
    durationHours,
    dt,
    initialS
  );

  const band = computeConfidenceBand(
    config.params,
    config.uncertainty,
    config.sleepBlocks,
    modulators,
    effortBlocks,
    durationHours,
    dt,
    initialS
  );

  let stabilityDays = config.initialStabilityDays ?? 0.14;
  let elapsedDays = 0.32;
  const points: TimelinePoint[] = new Array(series.times.length);

  let alertnessSum = 0;
  let minAlertness = 100;
  let reviewEtaSum = 0;
  let reviewPointCount = 0;
  let sleepQualitySum = 0;
  let sleepPointCount = 0;
  let crashSteps = 0;
  let examRetention = 0;
  let bestExamDist = Infinity;
  let peakFatigue = 0;
  let peakFatigueTime = -1;
  let minAmplitude = 1.25;

  let worstDeepSleep = { time: -1, penaltyPct: 0, caf: 0 };
  let worstCrash = { time: -1, etaPct: 100, alertness: 100 };

  for (let i = 0; i < series.times.length; i++) {
    const t = series.times[i];
    const s = series.processS[i];
    const c = series.processC[i];
    const caf = series.caffeineMgL[i];
    const f = series.fatigueF[i];
    const lDebt = series.chronicDebtL[i];
    const rc = series.circadianAmplitude[i];
    const modDelta = series.modulatorDelta[i];
    const phaseShift = series.phaseShiftHours[i];
    const qMult = series.sleepQualityMult[i];
    const a01 = series.alertness01[i];
    const a100 = a01 * 100;
    const isSleeping = series.sleeping[i];
    const isReviewing = !isSleeping && isTimeInBlocks(t, memoryBlocks);
    const cafSleepSens = config.params.personalProfile?.caffeineSleepSensitivity ?? 1.0;
    const qEff = computeEffectiveSleepQuality(
      config.params.sleepQuality,
      caf,
      qMult,
      cafSleepSens
    );

    if (rc < minAmplitude) minAmplitude = rc;

    const mem = stepMemoryState({
      stabilityDays,
      elapsedDays,
      alertness01: a01,
      isSleeping,
      isReviewing,
      effectiveSleepQuality: qEff,
      forgettingRate: config.params.forgettingRate,
      dtHours: dt,
    });
    stabilityDays = mem.stabilityDays;
    elapsedDays = mem.elapsedDays;

    const eta100 = computeEncodingEfficiency(a01) * 100;
    const ret100 = mem.retrievability * 100;

    if (f > peakFatigue) {
      peakFatigue = f;
      peakFatigueTime = t;
    }

    const hasPriorCaffeine = modulators.some(
      (d) => d.kind === 'caffeine' && d.time < t && t - d.time <= 18
    );
    const isCrashZone =
      !isSleeping &&
      ((s > 0.66 && a100 < 34) ||
        (hasPriorCaffeine && s > 0.62 && caf < 1.3 && a100 < 38) ||
        (f > 0.3 && a100 < 36));
    const isDeepSleepPenalty = isSleeping && (caf > 0.95 || qMult < 0.88);

    if (isCrashZone) {
      crashSteps += 1;
      if (a100 < worstCrash.alertness) {
        worstCrash = { time: t, etaPct: eta100, alertness: a100 };
      }
    }

    if (isDeepSleepPenalty) {
      const penaltyPct = (1 - qEff / config.params.sleepQuality) * 100;
      if (penaltyPct > worstDeepSleep.penaltyPct) {
        worstDeepSleep = { time: t, penaltyPct, caf };
      }
    }

    if (isSleeping) {
      sleepQualitySum += qEff / config.params.sleepQuality;
      sleepPointCount += 1;
    }

    if (isReviewing) {
      reviewEtaSum += eta100;
      reviewPointCount += 1;
    }

    alertnessSum += a100;
    if (a100 < minAlertness) minAlertness = a100;

    const examDist = Math.abs(t - config.examTime);
    if (examDist < bestExamDist) {
      bestExamDist = examDist;
      examRetention = ret100;
    }

    points[i] = {
      t,
      processS: s,
      processC: c,
      caffeineMgL: caf,
      fatigueF: f,
      chronicDebtL: lDebt,
      circadianAmplitude: rc,
      modulatorDelta: modDelta,
      phaseShiftHours: phaseShift,
      alertness: a100,
      alertnessLow: band.low[i],
      alertnessHigh: band.high[i],
      predictedKss: series.predictedKss[i],
      retention: ret100,
      encodingEfficiency: eta100,
      isSleeping,
      isReviewing,
      isCrashZone,
      isDeepSleepPenalty,
    };
  }

  const endChronicDebtL =
    points.length > 0 ? points[points.length - 1].chronicDebtL : config.params.chronicDebtL;

  const warnings: SimulationWarning[] = [];
  if (worstDeepSleep.time >= 0) {
    warnings.push({
      id: 'deep-sleep-penalty',
      severity: 'critical',
      time: worstDeepSleep.time,
      title: `睡前节律干扰（咖啡因 ${worstDeepSleep.caf.toFixed(1)} mg/L / 夜间蓝光）`,
      detail: `在 ${formatSimTime(worstDeepSleep.time)} 入睡期预计抑制深睡恢复速率 ${Math.round(worstDeepSleep.penaltyPct)}%，拉长 τ_d 并削弱跨夜记忆巩固。`,
    });
  }
  if (worstCrash.time >= 0) {
    warnings.push({
      id: 'adenosine-crash',
      severity: 'critical',
      time: worstCrash.time,
      title: `${formatSimTime(worstCrash.time)} 触发算力崩溃 / 反噬悬崖`,
      detail: `此时认知算力跌至 ${Math.round(worstCrash.alertness)}%，有效产出效率仅剩 ${Math.round(worstCrash.etaPct)}%，建议拆分负荷并插入恢复窗口。`,
    });
  }
  if (endChronicDebtL > 0.14) {
    warnings.push({
      id: 'chronic-debt-high',
      severity: 'warning',
      time: durationHours,
      title: `McCauley 慢性睡眠债 L(t) 累积超标 (+${(endChronicDebtL * 100).toFixed(0)}%)`,
      detail: `连续缺觉导致慢时间尺度稳态上限抬高，建议提前 2-3 晚执行“存觉”或保证 8h 连续修复睡眠。`,
    });
  } else if (minAmplitude < 0.78) {
    warnings.push({
      id: 'amplitude-damped',
      severity: 'warning',
      time: durationHours,
      title: `昼夜节律振幅 R_C 塌陷 (${minAmplitude.toFixed(2)})`,
      detail: `生物低谷期强迫清醒导致极限环振幅衰减，白天峰值算力被压低，建议晨间固定强光锚定。`,
    });
  } else if (peakFatigue > 0.27 && peakFatigueTime >= 0) {
    warnings.push({
      id: 'fatigue-overload',
      severity: 'warning',
      time: peakFatigueTime,
      title: `${formatSimTime(peakFatigueTime)} 认知疲劳储量 F(t) 过载`,
      detail: `连续高强度投入使疲劳储量达到 ${Math.round((peakFatigue / 0.45) * 100)}%，可通过 20 分钟小睡或间隔留白泄压。`,
    });
  }
  if (warnings.length === 0) {
    warnings.push({
      id: 'schedule-healthy',
      severity: 'info',
      time: config.examTime,
      title: '多维精力-记忆双通道处于受控安全区',
      detail: `无显著深睡抑制或崩溃悬崖，目标节点留存率稳定在 ${examRetention.toFixed(1)}%。`,
    });
  }

  const caffeineDoses = modulatorsToCaffeineDoses(modulators);
  const totalCaffeineMg = caffeineDoses.reduce((acc, d) => acc + d.mg, 0);
  const netPhaseShiftHours =
    points.length > 0 ? points[points.length - 1].phaseShiftHours : 0;

  return {
    points,
    examTime: config.examTime,
    examRetention,
    avgAlertness: alertnessSum / points.length,
    minAlertness,
    avgEncodingEfficiency: reviewPointCount > 0 ? reviewEtaSum / reviewPointCount : 0,
    deepSleepEfficiency: sleepPointCount > 0 ? (sleepQualitySum / sleepPointCount) * 100 : 100,
    peakFatiguePct: Math.round((peakFatigue / 0.45) * 100),
    endChronicDebtL: Number(endChronicDebtL.toFixed(3)),
    minAmplitude: Number(minAmplitude.toFixed(2)),
    netPhaseShiftHours: Number(netPhaseShiftHours.toFixed(2)),
    crashMinutes: Math.round(crashSteps * dt * 60),
    totalCaffeineMg,
    cutoffHour: computeCaffeineCutoffHour(config.params),
    warnings,
  };
}

export function optimizeDdlSchedule(
  params: ChronotypeParams,
  examTime: number,
  totalStudyHours: number
): {
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
} {
  const sleepDuration = 7.5;
  const bedHour = ((params.phi - 3.25) % 24 + 24) % 24;

  const sleepBlocks: SleepBlock[] = [];
  for (let day = 0; day < 3; day++) {
    const start = day * 24 + bedHour;
    const end = start + sleepDuration;
    if (end < examTime - 1.5 && start < 70) {
      sleepBlocks.push({
        id: `opt-sleep-${day}`,
        start,
        end: Math.min(end, 72),
        label: '节律保护睡眠窗',
      });
    }
  }

  const modulators: EnergyModulatorEvent[] = [];
  const morningLight1 = clamp(bedHour + sleepDuration + 0.5, 7.0, 10.5);
  if (morningLight1 < examTime - 4) {
    modulators.push({
      id: 'opt-light-1',
      kind: 'bright_light',
      time: Number(morningLight1.toFixed(2)),
      label: '晨间强光锚点',
      durationMin: 45,
      intensity: 1.0,
    });
  }
  const morningLight2 = 24 + morningLight1;
  if (morningLight2 < examTime - 4) {
    modulators.push({
      id: 'opt-light-2',
      kind: 'bright_light',
      time: Number(morningLight2.toFixed(2)),
      label: '次日晨间强光',
      durationMin: 45,
      intensity: 1.0,
    });
  }

  const nap1 = clamp(bedHour + 13.5, 12.5, 15.0);
  if (nap1 < examTime - 5) {
    modulators.push({
      id: 'opt-nap-1',
      kind: 'nap',
      time: Number(nap1.toFixed(2)),
      label: '20分钟战略小睡',
      durationMin: 20,
    });
  }

  const cafWindow1 = Math.min(bedHour + 24 - 1.8 * params.halfLife, bedHour + 11.5);
  if (cafWindow1 > 9 && cafWindow1 < examTime - 4) {
    modulators.push({
      id: 'opt-caf-1',
      kind: 'caffeine',
      time: Number(clamp(cafWindow1, 9.5, 15.5).toFixed(2)),
      mg: 95,
      label: '战略低剂冰美式',
      caffeineType: 'americano',
    });
  }
  const cafWindow2 = 24 + clamp(cafWindow1, 9.5, 15.5);
  if (cafWindow2 < examTime - 4 && cafWindow2 < 24 + bedHour + 24 - 1.8 * params.halfLife) {
    modulators.push({
      id: 'opt-caf-2',
      kind: 'caffeine',
      time: Number(cafWindow2.toFixed(2)),
      mg: 75,
      label: '考前精准浓缩补能',
      caffeineType: 'espresso',
    });
  }

  const probeSeries = computeAlertnessSeries(params, sleepBlocks, modulators, [], 72, 0.5, 0.56);
  const candidateSlots: Array<{ start: number; score: number }> = [];

  for (let t = 8; t <= examTime - 1.0; t += 0.5) {
    if (isTimeInBlocks(t, sleepBlocks) || isTimeInBlocks(t + 0.45, sleepBlocks)) continue;
    const idx = Math.min(probeSeries.alertness01.length - 1, Math.round(t / 0.5));
    const a = probeSeries.alertness01[idx];
    const recencyWeight = 1 + 0.25 * (t / Math.max(1, examTime));
    candidateSlots.push({ start: t, score: a * recencyWeight });
  }

  candidateSlots.sort((a, b) => b.score - a.score);
  const desiredSlots = Math.max(2, Math.round(totalStudyHours / 0.5));
  const chosenTimes = candidateSlots
    .slice(0, Math.min(desiredSlots, candidateSlots.length))
    .map((s) => s.start)
    .sort((a, b) => a - b);

  const effortBlocks: EffortBlock[] = [];
  for (const t of chosenTimes) {
    const last = effortBlocks[effortBlocks.length - 1];
    if (last && Math.abs(last.end - t) < 1e-3 && last.end - last.start < 3.0) {
      last.end = t + 0.5;
    } else {
      effortBlocks.push({
        id: `opt-eff-${effortBlocks.length + 1}`,
        start: t,
        end: t + 0.5,
        label: `高算力专注块 #${effortBlocks.length + 1}`,
        intensity: 1.0,
        memoryCoupled: true,
      });
    }
  }

  return { sleepBlocks, modulators, effortBlocks };
}

export interface DemoPreset {
  id: string;
  name: string;
  subtitle: string;
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
  examTime: number;
  totalStudyHours: number;
}

export function createDefaultPreset(): DemoPreset {
  const sigmas: [number, number, number, number, number] = [1.35, 1.65, 0.95, 0.28, 0.22];
  return {
    id: 'cramming-night-owl',
    name: '高压熬夜 · 多维失衡模式',
    subtitle: '模拟连续高耗能投入 + 深夜能量饮/蓝光 + 午后重餐叠加下的生理崩溃',
    params: {
      phi: 4.8,
      tauI: 18.2,
      tauD: 4.4,
      halfLife: 6.2,
      sleepQuality: 0.96,
      sensitivity: 1.05,
      drainRate: 1.0,
      circadianAmplitude: 0.96,
      chronicDebtL: 0.06,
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
    },
    uncertainty: {
      sigmaPhi: sigmas[0],
      sigmaHalfLife: sigmas[1],
      sigmaTauD: sigmas[2],
      sigmaDrainRate: sigmas[3],
      sigmaSensitivity: sigmas[4],
      cov5x5: createDiagCov5(sigmas),
      stage: 0,
      kssCheckIns: [],
      pvtCheckIns: [],
      uncertaintyHistory: [{ label: '群体默认先验', width: 31.2 }],
    },
    sleepBlocks: [
      { id: 's1', start: 2.0, end: 7.5, label: '熬夜后短眠' },
      { id: 's2', start: 27.5, end: 31.5, label: '咖啡因/蓝光抑制睡眠' },
      { id: 's3', start: 52.0, end: 56.0, label: '目标前睡眠债睡' },
    ],
    modulators: [
      { id: 'm1', kind: 'heavy_meal', time: 12.5, label: '午间高碳重餐', intensity: 1.0 },
      { id: 'm2', kind: 'caffeine', time: 14.5, mg: 120, label: '午后冰美式', caffeineType: 'americano' },
      { id: 'm3', kind: 'caffeine', time: 23.0, mg: 200, label: '深夜能量饮料', caffeineType: 'energy' },
      { id: 'm4', kind: 'blue_light', time: 23.5, label: '深夜蓝光刷屏', durationMin: 90, intensity: 1.0 },
      { id: 'm5', kind: 'caffeine', time: 45.5, mg: 150, label: '二轮熬夜双倍浓缩', caffeineType: 'espresso' },
    ],
    effortBlocks: [
      { id: 'e1', start: 20.0, end: 27.0, label: '高强度投入 #1', intensity: 1.25, memoryCoupled: true },
      { id: 'e2', start: 42.0, end: 51.5, label: '连续超负荷 #2', intensity: 1.2, memoryCoupled: true },
      { id: 'e3', start: 58.0, end: 63.0, label: '最后冲刺 #3', intensity: 1.1, memoryCoupled: true },
    ],
    examTime: 65.0,
    totalStudyHours: 16,
  };
}
