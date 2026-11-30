// Clean, decoupled Mock Data & lightweight visual curve synthesizer for NeuroPace v2.
// All fields stay structured for Step 3 (传话清单) & Step 4 (真实引擎对接), while copy speaks plain human language.

export type ScenarioId = 'cramming' | 'stoploss' | 'calibrated';

export interface PrototypeControls {
  /** 喝咖啡时刻 (小时, 8.0 - 23.5) */
  coffeeHour: number;
  /** 单次咖啡因剂量 (mg, 0 - 300) */
  coffeeMg: number;
  /** 每晚睡眠时长 (小时, 4.0 - 8.5) */
  sleepHours: number;
  /** 考前 3 天总复习时长 (小时, 4 - 14) */
  studyHours: number;
  /** 是否开启智能重排作息 */
  stopLossEnabled: boolean;
  /** 考试时刻 (小时, 默认 60 = 第 3 天中午 12:00) */
  examHour: number;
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
  score: number; // maps cleanly to 1-9 KSS under the hood
  bandAfter: number;
}

export interface CalibrationMockState {
  stage: 0 | 1 | 2 | 3;
  phi: number;
  halfLife: number;
  tauD: number;
  confidenceHalfWidth: number;
  chronotypeLabel: string;
  coldStartDone: boolean;
  wearable: WearableMockSummary | null;
  checkIns: FeelingCheckInMock[];
}

export interface TimelinePointMock {
  t: number;
  alertness: number;
  alertnessLow: number;
  alertnessHigh: number;
  retention: number;
  caffeineMgL: number;
  predictedKss: number;
  isSleeping: boolean;
  isStudying: boolean;
  isCrash: boolean;
}

export interface WindowBlockMock {
  id: string;
  start: number;
  end: number;
  label: string;
}

export interface CoffeeEventMock {
  id: string;
  hour: number;
  mg: number;
  dayIndex: number;
  isLate: boolean;
}

export interface InsightNoteMock {
  id: string;
  tone: 'positive' | 'warning' | 'critical';
  headline: string;
  detail: string;
}

export interface SimulationMockOutput {
  points: TimelinePointMock[];
  baselinePoints: TimelinePointMock[];
  sleepWindows: WindowBlockMock[];
  studyWindows: WindowBlockMock[];
  coffeeEvents: CoffeeEventMock[];
  cutoffHour: number;
  kpis: {
    examRetention: number;
    examRetentionDelta: number;
    encodingEfficiency: number;
    encodingEfficiencyDelta: number;
    deepSleepRate: number;
    deepSleepRateDelta: number;
    crashHours: number;
    crashHoursDelta: number;
  };
  verdict: InsightNoteMock;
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
  crashDropPct: number;
  bins: BenchmarkBinMock[];
}

export const DEFAULT_CONTROLS: PrototypeControls = {
  coffeeHour: 21.0,
  coffeeMg: 200,
  sleepHours: 5.0,
  studyHours: 10,
  stopLossEnabled: false,
  examHour: 60,
};

export const INITIAL_CALIBRATION: CalibrationMockState = {
  stage: 0,
  phi: 4.5,
  halfLife: 5.8,
  tauD: 4.3,
  confidenceHalfWidth: 14.2,
  chronotypeLabel: '还没测过作息（先按大众均值估算）',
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

/** 5 plain-language sleepy levels (internally mapped to KSS 1-9 for engine hookup) */
export const FEELING_LEVELS: Array<{ label: string; score: number; hint: string }> = [
  { label: '很清醒', score: 2, hint: '思路清楚，适合啃难题' },
  { label: '还不错', score: 4, hint: '状态稳定，能专心看书' },
  { label: '有点累', score: 6, hint: '开始走神，效率在往下掉' },
  { label: '很困了', score: 7, hint: '眼皮打架，建议小睡或休息' },
  { label: '撑不住', score: 9, hint: '硬扛基本记不住，立刻去睡' },
];

export const BENCHMARK_MOCK_DATA: BenchmarkMockData = {
  sampleCount: 1000,
  baselineRetention: 64.2,
  neuropaceRetention: 83.6,
  retentionLift: 19.4,
  baselineCrashRate: 78.4,
  neuropaceCrashRate: 6.2,
  crashDropPct: 92,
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

export function formatDayClock(totalHours: number): string {
  const day = Math.floor(totalHours / 24) + 1;
  return `第 ${day} 天 ${formatHourClock(totalHours)}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function synthesizeRun(
  controls: PrototypeControls,
  calibration: CalibrationMockState,
  asOptimized: boolean
) {
  const effSleep = asOptimized ? Math.max(7.5, controls.sleepHours) : controls.sleepHours;
  const effCoffeeHour = asOptimized ? Math.min(14.0, controls.coffeeHour) : controls.coffeeHour;
  const effCoffeeMg = asOptimized ? Math.min(120, controls.coffeeMg > 0 ? 120 : 0) : controls.coffeeMg;

  const wakeBase = clamp(calibration.phi + 3.2, 6.5, 9.5);
  const bedBase = (wakeBase - effSleep + 24) % 24;
  const rawCutoff = bedBase - Math.min(8.5, calibration.halfLife * 1.25);
  const cutoffHour = clamp(rawCutoff < 12 ? rawCutoff + 24 : rawCutoff, 14.0, 18.5);

  const n1Start = asOptimized ? 23.5 : clamp(26.5 - (effSleep - 4.5) * 0.65, 23.0, 27.0);
  const n2Start = asOptimized ? 47.5 : clamp(50.5 - (effSleep - 4.5) * 0.65, 47.0, 51.0);
  const sleepWindows: WindowBlockMock[] = [
    { id: 'slp-1', start: n1Start, end: n1Start + effSleep, label: '第 1 晚睡觉' },
    { id: 'slp-2', start: n2Start, end: n2Start + effSleep, label: '考前夜睡觉' },
  ];

  const coffeeEvents: CoffeeEventMock[] = [];
  if (effCoffeeMg > 0) {
    coffeeEvents.push(
      {
        id: 'cof-d1',
        hour: effCoffeeHour,
        mg: effCoffeeMg,
        dayIndex: 1,
        isLate: effCoffeeHour > cutoffHour,
      },
      {
        id: 'cof-d2',
        hour: 24 + effCoffeeHour,
        mg: effCoffeeMg,
        dayIndex: 2,
        isLate: effCoffeeHour > cutoffHour,
      }
    );
  }

  const blockLen = clamp(controls.studyHours / 3, 1.5, 4.5);
  const studyWindows: WindowBlockMock[] = asOptimized
    ? [
        { id: 'stu-1', start: 9.5, end: 9.5 + blockLen, label: '高效复习' },
        { id: 'stu-2', start: 33.5, end: 33.5 + blockLen, label: '高效复习' },
        { id: 'stu-3', start: 56.0, end: Math.min(controls.examHour - 0.5, 56.0 + blockLen * 0.9), label: '考前回顾' },
      ]
    : [
        { id: 'stu-1', start: 20.0, end: 20.0 + blockLen, label: '夜间硬扛' },
        { id: 'stu-2', start: 44.0, end: 44.0 + blockLen, label: '深夜硬扛' },
        { id: 'stu-3', start: 55.5, end: Math.min(controls.examHour - 0.5, 55.5 + blockLen * 0.8), label: '考前突击' },
      ];

  const latePast = Math.max(0, effCoffeeHour - cutoffHour);
  const cafPenalty =
    effCoffeeMg > 0
      ? clamp((latePast / 5.5) * (effCoffeeMg / 200) * (calibration.halfLife / 5.8), 0, 1)
      : 0;
  const debtFactor = clamp((7.5 - effSleep) / 3.5, 0, 1);
  const deepSleepRate = clamp(
    94 - cafPenalty * 24 - debtFactor * 16 - (calibration.tauD - 4.0) * 3,
    46,
    96
  );

  const points: TimelinePointMock[] = [];
  let sleepPressure = 0.24;
  let retention = 54;
  let crashSteps = 0;
  let studyEffSum = 0;
  let studySteps = 0;
  let examRetention = 65;

  const dt = 0.5;
  const halfWidth = calibration.confidenceHalfWidth;

  for (let i = 0; i <= 144; i++) {
    const t = i * dt;
    const isSleeping = sleepWindows.some((w) => t >= w.start && t <= w.end);
    const isStudying = studyWindows.some((w) => t >= w.start && t <= w.end);

    let caffeineMgL = 0;
    for (const c of coffeeEvents) {
      if (t >= c.hour) {
        const dtC = t - c.hour;
        const absorption = 1 - Math.exp(-dtC / 0.45);
        const elimination = Math.exp((-Math.LN2 * dtC) / calibration.halfLife);
        caffeineMgL += (c.mg / 40) * absorption * elimination;
      }
    }

    if (isSleeping) {
      const recoveryBoost = (deepSleepRate / 92) * (4.1 / calibration.tauD);
      sleepPressure = sleepPressure * Math.exp((-dt * recoveryBoost) / 3.6);
    } else {
      const studyLoad = isStudying ? 1.24 : 1.0;
      sleepPressure = 1 - (1 - sleepPressure) * Math.exp((-dt * studyLoad) / 18.5);
    }
    sleepPressure = clamp(sleepPressure, 0.05, 0.96);

    const phaseAngle = ((t - (calibration.phi + 11.5)) / 24) * 2 * Math.PI;
    const circadian = 0.5 + 0.5 * Math.cos(phaseAngle);
    const hod = t % 24;
    const postLunchDip = 0.07 * Math.exp(-Math.pow((hod - 14.5) / 1.8, 2));

    const rebound =
      !isSleeping && t > 28 && cafPenalty > 0.25 && caffeineMgL < 1.2
        ? (cafPenalty * 14 + debtFactor * 10) * Math.exp(-Math.pow((hod - 13.5) / 4.2, 2))
        : 0;

    const rawAlertness =
      36 +
      (1 - sleepPressure) * 44 +
      (circadian - postLunchDip) * 24 +
      Math.min(18, caffeineMgL * 4.4) -
      rebound -
      (asOptimized ? 0 : debtFactor * 6);

    const alertness = clamp(isSleeping ? rawAlertness * 0.55 + 14 : rawAlertness, 12, 97);
    const isCrash = !isSleeping && alertness < 44;
    if (isCrash) crashSteps += 1;

    const encodingEff = clamp((alertness - 15) * 1.12, 18, 96);
    if (isStudying) {
      studyEffSum += encodingEff;
      studySteps += 1;
      const gain = (encodingEff / 100) * (asOptimized ? 4.4 : 3.2) * dt;
      retention = clamp(retention + gain * ((100 - retention) / 42), 20, 96);
    } else if (isSleeping) {
      const consolidation = ((deepSleepRate - 65) / 100) * 1.1 * dt;
      retention = clamp(retention + Math.max(-0.25, consolidation), 20, 96);
    } else {
      const decayRate = asOptimized ? 0.32 : 0.48;
      retention = clamp(retention - decayRate * dt, 20, 96);
    }

    if (Math.abs(t - controls.examHour) < dt * 0.6) {
      examRetention = retention;
    }

    const localHalf = halfWidth * (isSleeping ? 0.65 : 1.0);
    points.push({
      t,
      alertness,
      alertnessLow: clamp(alertness - localHalf, 6, 98),
      alertnessHigh: clamp(alertness + localHalf, 8, 99),
      retention,
      caffeineMgL,
      predictedKss: clamp(9.2 - (alertness / 100) * 7.8, 1.2, 8.9),
      isSleeping,
      isStudying,
      isCrash,
    });
  }

  return {
    points,
    sleepWindows,
    studyWindows,
    coffeeEvents,
    cutoffHour,
    examRetention,
    encodingEfficiency: studySteps > 0 ? studyEffSum / studySteps : 72,
    deepSleepRate,
    crashHours: crashSteps * dt,
  };
}

export function buildMockSimulation(
  controls: PrototypeControls,
  calibration: CalibrationMockState
): SimulationMockOutput {
  const baseline = synthesizeRun(controls, calibration, false);
  const current = controls.stopLossEnabled
    ? synthesizeRun(controls, calibration, true)
    : baseline;

  const lift = Math.max(0, current.examRetention - baseline.examRetention);
  let verdict: InsightNoteMock;

  if (controls.stopLossEnabled) {
    verdict = {
      id: 'v-opt',
      tone: 'positive',
      headline: `已避开深夜无效消耗，考前预计多记住 ${lift.toFixed(0)}%`,
      detail: `把重点复习挪到上午精力最好的时候，咖啡提前到 ${formatHourClock(current.coffeeEvents[0]?.hour ?? 14)} 前喝，晚上睡够 7.5 小时帮大脑把知识存稳。`,
    };
  } else if (current.coffeeEvents.some((c) => c.isLate)) {
    const late = current.coffeeEvents[0];
    verdict = {
      id: 'v-coffee',
      tone: 'warning',
      headline: `${formatHourClock(late.hour)} 喝咖啡太晚了，会影响今晚深睡`,
      detail: `按你的代谢速度，最好在 ${formatHourClock(current.cutoffHour)} 前喝完最后一杯。现在这个时间点喝，睡着后大脑恢复变差，明天白天会明显犯困、记不住东西。`,
    };
  } else if (current.crashHours >= 1.5) {
    verdict = {
      id: 'v-crash',
      tone: 'critical',
      headline: `睡得太短，未来 3 天会出现 ${current.crashHours.toFixed(1)} 小时严重犯困期`,
      detail: `每晚只睡 ${controls.sleepHours.toFixed(1)} 小时再硬背书，脑子吸收效率会大幅滑坡。点一下「帮我重排作息」，看看少熬夜能多记住多少。`,
    };
  } else {
    verdict = {
      id: 'v-safe',
      tone: 'positive',
      headline: '这套作息比较稳，白天精力不会突然崩盘',
      detail: `喝咖啡和睡觉的时间没有互相打架，考前还能稳稳记住大约 ${current.examRetention.toFixed(0)}% 的内容。`,
    };
  }

  return {
    points: current.points,
    baselinePoints: baseline.points,
    sleepWindows: current.sleepWindows,
    studyWindows: current.studyWindows,
    coffeeEvents: current.coffeeEvents,
    cutoffHour: current.cutoffHour,
    kpis: {
      examRetention: current.examRetention,
      examRetentionDelta: current.examRetention - baseline.examRetention,
      encodingEfficiency: current.encodingEfficiency,
      encodingEfficiencyDelta: current.encodingEfficiency - baseline.encodingEfficiency,
      deepSleepRate: current.deepSleepRate,
      deepSleepRateDelta: current.deepSleepRate - baseline.deepSleepRate,
      crashHours: current.crashHours,
      crashHoursDelta: current.crashHours - baseline.crashHours,
    },
    verdict,
  };
}
