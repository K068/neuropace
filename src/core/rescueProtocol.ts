import { clamp } from './physiology';
import { computeCaffeineCutoffHour, runSimulation } from './simulator';
import type {
  ChronotypeParams,
  EffortBlock,
  EnergyModulatorEvent,
  ParameterUncertainty,
  SimulationResult,
  SleepBlock,
} from './types';

export interface LockedBattleBlock {
  id: string;
  title: string;
  startHour: number;
  endHour: number;
  load: 1 | 2 | 3;
}

export interface AllNighterRescueInput {
  params: ChronotypeParams;
  uncertainty?: ParameterUncertainty;
  /** 昨晚实际入睡时刻（24h+ 制，如 26.5 表示凌晨 02:30） */
  lastNightBedHour?: number;
  /** 昨晚实际睡眠时长（小时，如 4.0） */
  lastNightSleepHours?: number;
  /** 今日与明日不可移动的硬仗锚点 */
  lockedBlocks?: LockedBattleBlock[];
  /** 核心验收关键节点（相对 Day1 00:00 小时，默认 Day2 09:00 = 33.0） */
  targetKeyHour?: number;
  durationHours?: number;
}

export interface RescueActionStep {
  id: string;
  timeHour: number;
  clockLabel: string;
  kind: 'bright_light' | 'micro_caffeine' | 'nap_20m' | 'recovery_sleep' | 'guardrail';
  title: string;
  detail: string;
  badge: string;
}

export interface AllNighterRescueResult {
  baselineSim: SimulationResult;
  rescueSim: SimulationResult;
  steps: RescueActionStep[];
  keyHour: number;
  napHour: number;
  lightHour: number;
  keyHourAlertnessBaseline: number;
  keyHourAlertnessRescue: number;
  keyHourAlertnessGainPct: number;
  crashMinutesAvoided: number;
  fsrsRetentionBaseline: number;
  fsrsRetentionRescue: number;
  fsrsRetentionGainPct: number;
  deepSleepGainPct: number;
  summaryHeadline: string;
}

function formatDayClock24(simHour: number): string {
  const day = Math.floor(simHour / 24) + 1;
  const norm = ((simHour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `D${day} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatClockOnly(simHour: number): string {
  const norm = ((simHour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function overlapsLocked(start: number, end: number, blocks: LockedBattleBlock[]): boolean {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (start < b.endHour - 0.05 && end > b.startHour + 0.05) {
      return true;
    }
  }
  return false;
}

function findOptimalNapSlot(lockedBlocks: LockedBattleBlock[], minStart: number): number {
  const startScan = Math.max(11.5, minStart);
  const candidates = [12.5, 13.0, 12.0, 13.5, 14.0, 11.5, 14.5];
  for (const h of candidates) {
    if (h >= startScan && !overlapsLocked(h, h + 0.4, lockedBlocks)) {
      return h;
    }
  }
  for (let h = startScan; h <= 15.5; h += 0.5) {
    if (!overlapsLocked(h, h + 0.4, lockedBlocks)) {
      return Number(h.toFixed(2));
    }
  }
  return 12.5;
}

function sampleAlertnessAt(sim: SimulationResult, targetHour: number): number {
  let best = sim.points[0]?.alertness ?? 50;
  let bestDist = Infinity;
  for (let i = 0; i < sim.points.length; i++) {
    const d = Math.abs(sim.points[i].t - targetHour);
    if (d < bestDist) {
      bestDist = d;
      best = sim.points[i].alertness;
    }
  }
  return Number(best.toFixed(1));
}

const DEFAULT_LOCKED_BATTLES: LockedBattleBlock[] = [
  { id: 'battle-1', title: '早八微积分', startHour: 8.0, endHour: 9.75, load: 3 },
  { id: 'battle-2', title: '大物实验', startHour: 14.0, endHour: 16.0, load: 3 },
  { id: 'battle-3', title: '次日核心考场', startHour: 32.0, endHour: 34.0, load: 3 },
];

/**
 * 凌晨熬夜破防 ICU 最优止损求解器：
 * 对比「盲目硬扛（早起猛灌浓美式+55m深睡惰性午睡+傍晚高因晚睡）」
 * 与「NeuroPace ICU 科学止损协议（晨光锁相+分次微剂量咖啡因+20m缝隙浅睡+温和提前修复）」
 */
export function computeAllNighterRescueProtocol(
  input: AllNighterRescueInput
): AllNighterRescueResult {
  const durationHours = input.durationHours ?? 72;
  const lastBed = clamp(input.lastNightBedHour ?? 26.5, 24.5, 29.0);
  const sleepHours = clamp(input.lastNightSleepHours ?? 4.0, 2.5, 5.5);

  // Day1 凌晨真实睡眠窗（如 02:30 -> 06:30）
  const d1SleepStart = Number((lastBed - 24).toFixed(2));
  const d1SleepEnd = Number(clamp(d1SleepStart + sleepHours, 4.5, 8.0).toFixed(2));
  const lockedBlocks =
    input.lockedBlocks && input.lockedBlocks.length > 0
      ? input.lockedBlocks
      : DEFAULT_LOCKED_BATTLES;
  const targetKeyHour = clamp(input.targetKeyHour ?? 33.0, 14.0, durationHours - 4);

  // 熬夜破防后的高起始稳态压力与慢性债基线
  const stressedParams: ChronotypeParams = {
    ...input.params,
    chronicDebtL: Number(clamp(Math.max(input.params.chronicDebtL, 0.16), -0.15, 0.45).toFixed(3)),
  };

  const effortBlocks: EffortBlock[] = lockedBlocks.map((b) => ({
    id: b.id,
    start: b.startHour,
    end: b.endHour,
    label: b.title,
    intensity: b.load === 3 ? 1.25 : b.load === 1 ? 0.75 : 1.0,
    memoryCoupled: true,
  }));

  // === 对照组：盲目硬扛 (Baseline Crash) ===
  const baselineSleep: SleepBlock[] = [
    { id: 'base-d1', start: d1SleepStart, end: d1SleepEnd, label: '昨晚仅睡片段' },
    { id: 'base-n1', start: 25.5, end: 30.5, label: '晚睡失眠残睡 (5.0h)' },
    { id: 'base-n2', start: 48.5, end: 54.5, label: '次晚延迟恢复' },
  ];
  const baselineMods: EnergyModulatorEvent[] = [
    {
      id: 'base-caf-am',
      kind: 'caffeine',
      time: Number((d1SleepEnd + 0.75).toFixed(2)),
      mg: 220,
      label: '早起盲灌超大杯浓缩 (220mg)',
      caffeineType: 'espresso',
    },
    {
      id: 'base-nap-55',
      kind: 'nap',
      time: 12.5,
      durationMin: 55,
      label: '午后困极昏睡 55m（深睡惰性）',
    },
    {
      id: 'base-energy-pm',
      kind: 'caffeine',
      time: 18.5,
      mg: 200,
      label: '傍晚能量饮料硬扛 (200mg)',
      caffeineType: 'energy',
    },
    {
      id: 'base-blue',
      kind: 'blue_light',
      time: 23.5,
      durationMin: 90,
      intensity: 1.1,
      label: '深夜刷屏蓝光抑制褪黑素',
    },
  ];

  // === 实验组：NeuroPace ICU 科学止损协议 (Rescue Protocol) ===
  const rawCutoff = computeCaffeineCutoffHour(stressedParams);
  const safeCutoff = clamp(rawCutoff, 12.5, 16.0);
  const lightHour = Number((d1SleepEnd + 0.25).toFixed(2));
  const micro1Hour = Number(Math.max(d1SleepEnd + 0.75, Math.min(9.5, d1SleepEnd + 1.0)).toFixed(2));
  const napHour = findOptimalNapSlot(lockedBlocks, 11.5);
  const micro2Hour = Number(clamp(Math.min(safeCutoff - 0.3, napHour + 0.65), 11.0, safeCutoff).toFixed(2));
  const earlyRecoveryBed = Number(
    clamp(Math.min(23.0, stressedParams.phi + 18.8), 22.0, 23.5).toFixed(2)
  );
  const recoveryWake = Number(clamp(earlyRecoveryBed + 8.0, 30.0, 31.25).toFixed(2));

  const rescueSleep: SleepBlock[] = [
    { id: 'icu-d1', start: d1SleepStart, end: d1SleepEnd, label: '昨晚熬夜片段' },
    { id: 'icu-n1', start: earlyRecoveryBed, end: recoveryWake, label: 'ICU 提前修复睡眠 (8.0h)' },
    { id: 'icu-n2', start: earlyRecoveryBed + 24.5, end: recoveryWake + 24.5, label: '次晚巩固睡眠 (8.0h)' },
  ];

  const rescueMods: EnergyModulatorEvent[] = [
    {
      id: 'icu-light-d1',
      kind: 'bright_light',
      time: lightHour,
      durationMin: 45,
      intensity: 1.2,
      label: '晨间强光锁相防滞后',
    },
    {
      id: 'icu-caf-1',
      kind: 'caffeine',
      time: micro1Hour,
      mg: 75,
      label: '分次微剂量① (75mg)',
      caffeineType: 'espresso',
    },
    {
      id: 'icu-nap-20',
      kind: 'nap',
      time: napHour,
      durationMin: 20,
      label: '缝隙 20m 浅睡泄压',
    },
    {
      id: 'icu-caf-2',
      kind: 'caffeine',
      time: micro2Hour,
      mg: 65,
      label: '分次微剂量② (65mg·截断线前)',
      caffeineType: 'americano',
    },
    {
      id: 'icu-light-d2',
      kind: 'bright_light',
      time: Number((recoveryWake + 0.1).toFixed(2)),
      durationMin: 40,
      intensity: 1.1,
      label: '次晨强光唤醒',
    },
    {
      id: 'icu-caf-d2',
      kind: 'caffeine',
      time: Number((recoveryWake + 0.75).toFixed(2)),
      mg: 75,
      label: '考前温和补给 (75mg)',
      caffeineType: 'espresso',
    },
  ];

  const baselineSim = runSimulation({
    params: stressedParams,
    uncertainty: input.uncertainty,
    sleepBlocks: baselineSleep,
    modulators: baselineMods,
    effortBlocks,
    examTime: targetKeyHour,
    durationHours,
    dt: 0.5,
    initialS: 0.68,
  });

  const rescueSim = runSimulation({
    params: stressedParams,
    uncertainty: input.uncertainty,
    sleepBlocks: rescueSleep,
    modulators: rescueMods,
    effortBlocks,
    examTime: targetKeyHour,
    durationHours,
    dt: 0.5,
    initialS: 0.68,
  });

  const keyBase = sampleAlertnessAt(baselineSim, targetKeyHour);
  const keyRescue = sampleAlertnessAt(rescueSim, targetKeyHour);
  const keyGain = Number((keyRescue - keyBase).toFixed(1));
  const crashMinutesAvoided = Math.max(0, Math.round(baselineSim.crashMinutes - rescueSim.crashMinutes));
  const fsrsBase = Number(baselineSim.examRetention.toFixed(1));
  const fsrsRescue = Number(rescueSim.examRetention.toFixed(1));
  const fsrsGain = Number((fsrsRescue - fsrsBase).toFixed(1));
  const deepGain = Number((rescueSim.deepSleepEfficiency - baselineSim.deepSleepEfficiency).toFixed(1));

  const steps: RescueActionStep[] = [
    {
      id: 'step-light',
      timeHour: lightHour,
      clockLabel: formatDayClock24(lightHour),
      kind: 'bright_light',
      title: '① 晨间 45m 强光锁相',
      detail: `醒后立即接触自然光/强光，防止熬夜后内源相位 ψ 后移并平抑早间睡眠惰性。`,
      badge: 'PRC 锁相',
    },
    {
      id: 'step-micro-caf',
      timeHour: micro1Hour,
      clockLabel: `${formatClockOnly(micro1Hour)} + ${formatClockOnly(micro2Hour)}`,
      kind: 'micro_caffeine',
      title: '② 分次微剂量咖啡因 (75+65mg)',
      detail: `拆分为两剂小剂量，严守 ${formatClockOnly(safeCutoff)} 截断红线，避免早起猛灌 220mg 触发午后断崖反跳。`,
      badge: 'PK/PD 稳态',
    },
    {
      id: 'step-nap-20',
      timeHour: napHour,
      clockLabel: formatDayClock24(napHour),
      kind: 'nap_20m',
      title: '③ 缝隙精准 20m 浅睡泄压',
      detail: `避开锁定硬仗，严控 20 分钟内唤醒（避免 55m 午睡陷入深睡惰性反降战力）。`,
      badge: '20m 泄压',
    },
    {
      id: 'step-sleep-fix',
      timeHour: earlyRecoveryBed,
      clockLabel: formatDayClock24(earlyRecoveryBed),
      kind: 'recovery_sleep',
      title: '④ 今晚 8.0h 温和修复睡眠窗',
      detail: `无傍晚咖啡残余阻断腺苷，今晚深度睡眠恢复率提升 +${Math.max(0, deepGain).toFixed(1)}%，巩固 FSRS 记忆留存。`,
      badge: 'FSRS 巩固',
    },
  ];

  const summaryHeadline = `ICU 止损协议：关键节点算力 ${keyGain >= 0 ? '+' : ''}${keyGain}% · 少崩溃 ${crashMinutesAvoided} 分钟 · 考场记忆留存 ${fsrsGain >= 0 ? '+' : ''}${fsrsGain}%`;

  return {
    baselineSim,
    rescueSim,
    steps,
    keyHour: targetKeyHour,
    napHour,
    lightHour,
    keyHourAlertnessBaseline: keyBase,
    keyHourAlertnessRescue: keyRescue,
    keyHourAlertnessGainPct: keyGain,
    crashMinutesAvoided,
    fsrsRetentionBaseline: fsrsBase,
    fsrsRetentionRescue: fsrsRescue,
    fsrsRetentionGainPct: fsrsGain,
    deepSleepGainPct: deepGain,
    summaryHeadline,
  };
}
