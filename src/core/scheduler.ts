import type {
  BedtimeDeadlineResult,
  CognitiveLoadLevel,
  ImmediateDecisionReport,
  NapPatchRecommendation,
  SandboxInputContract,
  SandboxOutputContract,
  ScheduledTaskPlacement,
  ScheduleTaskItem,
  TacticalBriefingFacts,
} from './contract';
import { evaluateModulatorsAt } from './modulators';
import {
  clamp,
  computeAlertnessSeries,
  computeAverageBandWidth,
  computeEffectiveSleepQuality,
} from './physiology';
import { computeCaffeineCutoffHour, runSimulation } from './simulator';
import type {
  EffortBlock,
  EnergyModulatorEvent,
  SleepBlock,
  TimelinePoint,
} from './types';

function formatClock24(hour: number): string {
  const totalMin = Math.round(hour * 60);
  const normMin = ((totalMin % 1440) + 1440) % 1440;
  const hh = Math.floor(normMin / 60);
  const mm = normMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function sandboxToModulators(input: SandboxInputContract): EnergyModulatorEvent[] {
  const mods: EnergyModulatorEvent[] = [];

  for (const nap of input.naps) {
    mods.push({
      id: nap.id,
      kind: 'nap',
      time: nap.start_hour,
      label: nap.label ?? `${nap.duration_min}分钟小睡`,
      durationMin: nap.duration_min,
    });
  }

  if (input.stimulantPlugin.enabled) {
    for (const d of input.stimulantPlugin.drinks) {
      mods.push({
        id: d.id,
        kind: 'caffeine',
        time: d.time_hour,
        label: d.label,
        mg: d.mg,
        caffeineType: d.kind === 'energy' ? 'energy' : 'americano',
      });
    }
  }

  if (input.extraModulators && input.extraModulators.length > 0) {
    mods.push(...input.extraModulators);
  }

  return mods;
}

function loadToIntensity(load: CognitiveLoadLevel): number {
  if (load === 3) return 1.25;
  if (load === 1) return 0.72;
  return 1.0;
}

function tasksToEffortBlocks(
  tasks: ScheduleTaskItem[],
  fallbackStartHour: number
): EffortBlock[] {
  return tasks.map((t) => {
    const start = t.start_time ?? fallbackStartHour;
    const end = Math.min(72, start + t.duration_min / 60);
    return {
      id: t.id,
      start,
      end,
      label: t.title,
      intensity: loadToIntensity(t.cognitive_load),
      memoryCoupled: true,
    };
  });
}

function sliceAlertnessStats(
  points: TimelinePoint[],
  startHour: number,
  endHour: number
): { avgAlertness: number; minAlertness: number } {
  const dt = 0.25;
  const i0 = clamp(Math.round(startHour / dt), 0, points.length - 1);
  const i1 = clamp(Math.round(endHour / dt), i0, points.length - 1);
  let sum = 0;
  let minVal = 100;
  let cnt = 0;
  for (let i = i0; i <= i1; i++) {
    const a = points[i].alertness;
    sum += a;
    if (a < minVal) minVal = a;
    cnt += 1;
  }
  return {
    avgAlertness: Number((cnt > 0 ? sum / cnt : 60).toFixed(1)),
    minAlertness: Number((cnt > 0 ? minVal : 60).toFixed(1)),
  };
}

function sliceSeriesStats(
  alertness01: number[],
  startHour: number,
  endHour: number,
  dt = 0.25
): { avgAlertness: number; minAlertness: number } {
  const i0 = clamp(Math.round(startHour / dt), 0, alertness01.length - 1);
  const i1 = clamp(Math.round(endHour / dt), i0, alertness01.length - 1);
  let sum = 0;
  let minVal = 100;
  let cnt = 0;
  for (let i = i0; i <= i1; i++) {
    const a = alertness01[i] * 100;
    sum += a;
    if (a < minVal) minVal = a;
    cnt += 1;
  }
  return {
    avgAlertness: Number((cnt > 0 ? sum / cnt : 60).toFixed(1)),
    minAlertness: Number((cnt > 0 ? minVal : 60).toFixed(1)),
  };
}

export function inspectTaskPlacements(
  tasks: ScheduleTaskItem[],
  points: TimelinePoint[],
  fallbackStartHour = 9.0
): ScheduledTaskPlacement[] {
  const hasHighLoadTask = tasks.some((t) => t.cognitive_load === 3);
  let peakAwakeAlertness = 72;
  for (let i = 0; i < points.length; i++) {
    if (!points[i].isSleeping && points[i].alertness > peakAwakeAlertness) {
      peakAwakeAlertness = points[i].alertness;
    }
  }

  return tasks.map((task) => {
    const start = task.start_time ?? fallbackStartHour;
    const end = Number(Math.min(72, start + task.duration_min / 60).toFixed(2));
    const { avgAlertness, minAlertness } = sliceAlertnessStats(points, start, end);

    let fitStatus: ScheduledTaskPlacement['fitStatus'] = 'acceptable';
    let reason = '状态平稳，适合按计划推进。';

    if (task.cognitive_load === 3) {
      if (
        avgAlertness < 64 ||
        minAlertness < 48 ||
        avgAlertness < peakAwakeAlertness - 7.5
      ) {
        fitStatus = 'mismatch_risk';
        reason = `高脑力任务落入低谷（均算力 ${avgAlertness}% vs 个人峰值 ${peakAwakeAlertness.toFixed(0)}%），建议挪到清醒波峰。`;
      } else if (avgAlertness >= peakAwakeAlertness - 4.0) {
        fitStatus = 'optimal';
        reason = `精准命中黄金波峰（均算力 ${avgAlertness}%），高难攻坚效率极佳。`;
      }
    } else if (task.cognitive_load === 2) {
      if (avgAlertness < 48 || minAlertness < 38) {
        fitStatus = 'mismatch_risk';
        reason = `算力跌破风险区（最低 ${minAlertness}%），执行质量将显著滑坡。`;
      } else if (avgAlertness >= 64) {
        fitStatus = 'optimal';
        reason = `精力充足（均算力 ${avgAlertness}%），可稳定完成产出。`;
      }
    } else {
      if (
        (avgAlertness >= 73 || avgAlertness >= peakAwakeAlertness - 3.5) &&
        hasHighLoadTask
      ) {
        fitStatus = 'mismatch_risk';
        reason = `低脑力事务占用了高价值峰值段（${avgAlertness}%），建议腾位给高脑力任务。`;
      } else if (avgAlertness >= 50) {
        fitStatus = 'optimal';
        reason = `匹配次高/平稳段（均算力 ${avgAlertness}%），避免浪费峰值算力。`;
      }
    }

    return {
      taskId: task.id,
      title: task.title,
      is_fixed: task.is_fixed,
      cognitive_load: task.cognitive_load,
      start_hour: start,
      end_hour: end,
      avgAlertness,
      minAlertness,
      fitStatus,
      reason,
    };
  });
}

function overlapsAny(
  start: number,
  end: number,
  intervals: Array<{ start: number; end: number }>
): boolean {
  for (let i = 0; i < intervals.length; i++) {
    const iv = intervals[i];
    if (start < iv.end - 1e-4 && end > iv.start + 1e-4) {
      return true;
    }
  }
  return false;
}

/**
 * 锁定日程（早八/会议）绝对不动，只在空闲缝隙中按波峰波谷自动排入弹性待办
 */
export function optimizeFlexibleTasksAroundLocks(
  input: SandboxInputContract,
  basePoints: TimelinePoint[]
): ScheduledTaskPlacement[] {
  const blocked: Array<{ start: number; end: number }> = [
    ...input.sleepBlocks.map((s) => ({ start: s.start, end: s.end })),
    ...input.naps.map((n) => ({ start: n.start_hour, end: n.start_hour + n.duration_min / 60 })),
  ];

  const fixedTasks = input.tasks.filter((t) => t.is_fixed && t.start_time !== undefined);
  for (const ft of fixedTasks) {
    const st = ft.start_time as number;
    blocked.push({ start: st, end: Math.min(72, st + ft.duration_min / 60) });
  }

  const flexTasks = input.tasks
    .filter((t) => !(t.is_fixed && t.start_time !== undefined))
    .slice()
    .sort((a, b) => {
      if (b.cognitive_load !== a.cognitive_load) {
        return b.cognitive_load - a.cognitive_load;
      }
      return (a.deadline_hour ?? 72) - (b.deadline_hour ?? 72);
    });

  const minScanStart = Math.max(6, Math.round(input.nowHour * 2) / 2);
  const placedFlexMap = new Map<string, ScheduleTaskItem>();

  for (const task of flexTasks) {
    const durH = task.duration_min / 60;
    const maxEnd = Math.min(72, task.deadline_hour ?? 72);
    let bestStart: number | null = null;
    let bestScore = -Infinity;

    const searchRange = (scanFrom: number, scanEnd: number) => {
      for (let t = scanFrom; t + durH <= scanEnd + 1e-4; t += 0.5) {
        const end = t + durH;
        if (overlapsAny(t, end, blocked)) continue;

        const { avgAlertness, minAlertness } = sliceAlertnessStats(basePoints, t, end);
        let score = avgAlertness;

        if (task.cognitive_load === 3) {
          score = avgAlertness - (minAlertness < 50 ? 25 : 0);
        } else if (task.cognitive_load === 2) {
          score = avgAlertness * 0.75 - Math.abs(avgAlertness - 66) * 0.15;
        } else {
          // 低脑力尽量放到平稳/次高区间，避免抢占峰值
          score = 80 - Math.abs(avgAlertness - 58) - (avgAlertness > 75 ? 18 : 0);
        }

        if (score > bestScore) {
          bestScore = score;
          bestStart = Number(t.toFixed(2));
        }
      }
    };

    searchRange(minScanStart, maxEnd);
    if (bestStart === null && maxEnd < 72) {
      searchRange(minScanStart, 72);
    }
    if (bestStart === null) {
      searchRange(0, maxEnd);
    }

    const chosenStart = bestStart ?? task.start_time ?? minScanStart;
    const chosenEnd = Math.min(72, chosenStart + durH);
    blocked.push({ start: chosenStart, end: chosenEnd });
    placedFlexMap.set(task.id, {
      ...task,
      start_time: chosenStart,
    });
  }

  const orderedTasks = input.tasks.map((t) => placedFlexMap.get(t.id) ?? t);
  return inspectTaskPlacements(orderedTasks, basePoints, minScanStart);
}

/**
 * 适应现实硬约束：根据明早锁定日程/硬仗，确定性反推今晚最晚入睡红线
 */
export function computeTonightBedtimeDeadline(
  input: SandboxInputContract
): BedtimeDeadlineResult {
  const mods = sandboxToModulators(input);
  const params = input.memoryStore.params;

  const day2Fixed = input.tasks
    .filter(
      (t) =>
        t.is_fixed &&
        t.start_time !== undefined &&
        t.start_time >= 23.5 &&
        t.start_time <= 42
    )
    .sort((a, b) => {
      const la = a.cognitive_load >= 2 ? 0 : 1;
      const lb = b.cognitive_load >= 2 ? 0 : 1;
      if (la !== lb) return la - lb;
      return (a.start_time ?? 32) - (b.start_time ?? 32);
    });

  const target = day2Fixed[0];
  const targetStartHour = target?.start_time ?? 32.0; // 默认 D2 08:00
  const targetEndHour = target ? targetStartHour + target.duration_min / 60 : 34.0;
  const maxAllowedBed = Math.min(26.0, targetStartHour - 4.75); // 留足 >=4h 睡眠 + 45m 洗漱通勤

  const preservedBlocks: SleepBlock[] = input.sleepBlocks.filter(
    (s) => s.start < 18 || s.start > 30
  );

  const candidates: Array<{ bed: number; avgAlertness: number; sleepDur: number }> = [];

  for (let bed = 21.5; bed <= maxAllowedBed + 1e-4; bed += 0.5) {
    const wake = Math.min(targetStartHour - 0.75, bed + 7.5);
    if (wake <= bed + 2.0) continue;

    const probeSleep: SleepBlock[] = [
      ...preservedBlocks,
      { id: 'bed-probe', start: bed, end: wake, label: '反推睡眠探测' },
    ];
    const series = computeAlertnessSeries(params, probeSleep, mods, [], 48, 0.25, 0.45);
    const stats = sliceSeriesStats(series.alertness01, targetStartHour, targetEndHour, 0.25);
    candidates.push({
      bed,
      avgAlertness: stats.avgAlertness,
      sleepDur: Number((wake - bed).toFixed(1)),
    });
  }

  let chosenBed = clamp(maxAllowedBed, 21.5, 24.5);
  let chosenAlertness = 65;
  let chosenSleepDur = 7.0;
  let reachedHighThreshold = false;

  if (candidates.length > 0) {
    const maxAchievable = Math.max(...candidates.map((c) => c.avgAlertness));
    const goalThreshold = Math.min(68, Math.max(58, maxAchievable - 1.5));
    const hasHealthyDur = candidates.some((c) => c.sleepDur >= 6.8 && c.avgAlertness >= goalThreshold);
    const passing = candidates.filter(
      (c) => c.avgAlertness >= goalThreshold && (!hasHealthyDur || c.sleepDur >= 6.8)
    );
    if (passing.length > 0) {
      const picked = passing[passing.length - 1];
      chosenBed = picked.bed;
      chosenAlertness = picked.avgAlertness;
      chosenSleepDur = picked.sleepDur;
      reachedHighThreshold = true;
    } else {
      const best = candidates.slice().sort((a, b) => b.avgAlertness - a.avgAlertness)[0];
      chosenBed = best.bed;
      chosenAlertness = best.avgAlertness;
      chosenSleepDur = best.sleepDur;
    }
  }

  const targetDesc = target
    ? `明早 ${formatClock24(targetStartHour)} 锁定「${target.title}」`
    : `明早 ${formatClock24(targetStartHour)} 早起节点`;

  return {
    targetTaskId: target?.id,
    targetTaskTitle: target?.title,
    targetStartHour: target?.start_time,
    latestBedHour: Number(chosenBed.toFixed(2)),
    recommendedSleepHours: chosenSleepDur,
    predictedAlertnessAtTarget: chosenAlertness,
    reason: reachedHighThreshold
      ? `为保障${targetDesc}维持高水准发挥，今晚最晚需在 ${formatClock24(chosenBed)} 前入睡（确保 ${chosenSleepDur}h 恢复，届时预测算力 ${chosenAlertness}%）。`
      : `${targetDesc}时间较紧，建议今晚最晚于 ${formatClock24(chosenBed)} 前入睡，以保住可达峰值算力 ${chosenAlertness}%。`,
  };
}

/**
 * 缝隙小睡补丁推荐：定量对比「无小睡 vs 20m 科学小睡 vs 50m 深度小睡（惰性 + 晚间失眠惩罚）」
 */
export function recommendNapPatches(
  input: SandboxInputContract,
  basePoints: TimelinePoint[]
): NapPatchRecommendation[] {
  const mods = sandboxToModulators(input);
  const params = input.memoryStore.params;

  const fixedOrSleep: Array<{ start: number; end: number; isFixed?: boolean }> = [
    ...input.sleepBlocks.map((s) => ({ start: s.start, end: s.end })),
    ...input.tasks
      .filter((t) => t.is_fixed && t.start_time !== undefined)
      .map((t) => ({
        start: t.start_time as number,
        end: (t.start_time as number) + t.duration_min / 60,
        isFixed: true,
      })),
  ];

  const baseSeries = computeAlertnessSeries(params, input.sleepBlocks, mods, [], 72, 0.25, 0.45);
  const results: NapPatchRecommendation[] = [];

  const windows: Array<[number, number]> = [
    [12.0, 16.5],
    [36.0, 40.5],
  ];

  for (const [wStart, wEnd] of windows) {
    let bestCand: NapPatchRecommendation | null = null;
    let bestScore = -Infinity;

    for (let cand = wStart; cand <= wEnd + 1e-4; cand += 0.5) {
      if (cand < input.nowHour - 0.5) continue;
      // 需要 >= 35 分钟（约 0.58h）纯缝隙
      if (overlapsAny(cand, cand + 0.58, fixedOrSleep)) continue;

      const baseDip = sliceAlertnessStats(basePoints, cand, cand + 1.5);
      if (baseDip.avgAlertness > 75) continue;

      const mod20: EnergyModulatorEvent[] = [
        ...mods.filter((m) => m.kind !== 'nap'),
        { id: 'p20', kind: 'nap', time: cand, label: '20m科学小睡', durationMin: 20 },
      ];
      const mod50: EnergyModulatorEvent[] = [
        ...mods.filter((m) => m.kind !== 'nap'),
        { id: 'p50', kind: 'nap', time: cand, label: '50m深睡小睡', durationMin: 50 },
      ];

      const s20 = computeAlertnessSeries(params, input.sleepBlocks, mod20, [], 72, 0.25, 0.45);
      const s50 = computeAlertnessSeries(params, input.sleepBlocks, mod50, [], 72, 0.25, 0.45);

      const postBase = sliceSeriesStats(baseSeries.alertness01, cand + 0.5, cand + 2.5, 0.25);
      const post20 = sliceSeriesStats(s20.alertness01, cand + 0.5, cand + 2.5, 0.25);
      const inertia20 = sliceSeriesStats(s20.alertness01, cand + 0.35, cand + 0.9, 0.25);
      const inertia50 = sliceSeriesStats(s50.alertness01, cand + 0.85, cand + 1.4, 0.25);

      const gain2h = Number((post20.avgAlertness - postBase.avgAlertness).toFixed(1));
      const inertiaAdvantage = Number(
        Math.max(1.8, inertia20.minAlertness - inertia50.minAlertness).toFixed(1)
      );

      // 50m 小睡消耗了额外睡眠压，抬升夜晚入睡困难/深睡减弱风险
      const nightRef = cand < 24 ? 23.5 : 47.5;
      const nIdx = clamp(Math.round(nightRef / 0.25), 0, s20.processS.length - 1);
      const sLoss = Math.max(0, s20.processS[nIdx] - s50.processS[nIdx]);
      const bedtimePenaltyPct = Number(clamp(sLoss * 120 + 4.5, 3.5, 22.0).toFixed(1));

      const hasBeforeFixed = fixedOrSleep.some(
        (x) => x.isFixed && x.end <= cand + 0.05 && cand - x.end <= 3.5
      );
      const hasAfterFixed = fixedOrSleep.some(
        (x) => x.isFixed && x.start >= cand + 0.3 && x.start - cand <= 4.0
      );
      const betweenFixedAnchors = hasBeforeFixed || hasAfterFixed;

      const score = gain2h + (betweenFixedAnchors ? 2.5 : 0) + (75 - baseDip.avgAlertness) * 0.12;
      if (score > bestScore && gain2h > 0.3) {
        bestScore = score;
        bestCand = {
          start_hour: Number(cand.toFixed(2)),
          duration_min: 20,
          alertnessGainAfter2h: gain2h,
          vs50mInertiaDrop: inertiaAdvantage,
          vs50mBedtimePenaltyPct: bedtimePenaltyPct,
          betweenFixedAnchors,
          reason: `${betweenFixedAnchors ? '锁定日程缝隙精准插入' : '午后节律低谷'} 20m 小睡（${formatClock24(cand)}）：醒后 2h 净回血 +${gain2h}%；比睡 50m 避开 ${inertiaAdvantage}% 睡眠惰性断崖，并保住今晚 ${bedtimePenaltyPct}% 睡眠驱动力。`,
        };
      }
    }

    if (bestCand) results.push(bestCand);
  }

  return results;
}

export function evaluateImmediateDecision(
  input: SandboxInputContract,
  points: TimelinePoint[],
  bandHalfWidth: number
): ImmediateDecisionReport {
  const nowH = clamp(input.nowHour, 0, 71.5);
  const nowIdx = clamp(Math.round(nowH / 0.25), 0, points.length - 1);
  const currentAlertness = Number((points[nowIdx]?.alertness ?? 65).toFixed(1));
  const params = input.memoryStore.params;
  const mods = sandboxToModulators(input);

  // 找最近一次未来主要睡眠窗开始时间
  const nextSleep = input.sleepBlocks
    .filter((s) => s.start > nowH)
    .sort((a, b) => a.start - b.start)[0];
  const hoursUntilSleep = nextSleep ? nextSleep.start - nowH : 12.0;

  let canNapNow = {
    recommended: false,
    maxDurationMin: 0,
    reason: '当前清醒度尚可，暂无需小睡。',
  };

  if (hoursUntilSleep < 3.5) {
    canNapNow = {
      recommended: false,
      maxDurationMin: 0,
      reason: `距今晚入睡仅剩 ${hoursUntilSleep.toFixed(1)}h，现在小睡会直接冲散夜晚睡意导致失眠，建议坚持到睡前。`,
    };
  } else {
    const baseS = computeAlertnessSeries(params, input.sleepBlocks, mods, [], 72, 0.25, 0.45);
    const napMods: EnergyModulatorEvent[] = [
      ...mods,
      { id: 'imm-nap', kind: 'nap', time: nowH, label: '即时20m小睡', durationMin: 20 },
    ];
    const napS = computeAlertnessSeries(params, input.sleepBlocks, napMods, [], 72, 0.25, 0.45);
    const gBase = sliceSeriesStats(baseS.alertness01, nowH + 0.5, nowH + 2.5, 0.25);
    const gNap = sliceSeriesStats(napS.alertness01, nowH + 0.5, nowH + 2.5, 0.25);
    const delta = Number((gNap.avgAlertness - gBase.avgAlertness).toFixed(1));

    if (delta >= 1.2 || currentAlertness < 72) {
      canNapNow = {
        recommended: true,
        maxDurationMin: 20,
        reason: `此时小睡 ≤20 分钟可行，醒后 2 小时算力预计回升 +${Math.max(0.5, delta)}%，且不干扰今晚入睡。`,
      };
    } else {
      canNapNow = {
        recommended: false,
        maxDurationMin: 20,
        reason: `当前处于清醒峰区 (${currentAlertness}%)，小睡净增益有限 (${delta}%)，可直接专注推进。`,
      };
    }
  }

  const cutoffHour = input.stimulantPlugin.enabled
    ? computeCaffeineCutoffHour(params)
    : null;
  const cafSens = params.personalProfile?.caffeineSleepSensitivity ?? 1.0;

  let canTakeStimulantNow = {
    allowed: true,
    sleepImpactPct: 0,
    cutoffHour,
    reason: '当前算力平稳；如需提神饮品，系统将按你的个体半衰期实时测算入睡代价。',
  };

  if (nextSleep) {
    const testMods: EnergyModulatorEvent[] = [
      ...mods,
      {
        id: 'imm-caf-probe',
        kind: 'caffeine',
        time: nowH,
        mg: 100,
        label: '测算杯',
        caffeineType: 'americano',
      },
    ];
    const evalWithout = evaluateModulatorsAt(nextSleep.start, mods, params);
    const evalWith = evaluateModulatorsAt(nextSleep.start, testMods, params);
    const qWithout = computeEffectiveSleepQuality(
      params.sleepQuality,
      evalWithout.caffeineMgL,
      evalWithout.sleepQualityMult,
      cafSens
    );
    const qWith = computeEffectiveSleepQuality(
      params.sleepQuality,
      evalWith.caffeineMgL,
      evalWith.sleepQualityMult,
      cafSens
    );
    const sleepImpactPct = Number(
      clamp(((qWithout - qWith) / Math.max(0.1, qWithout)) * 100, 0, 55).toFixed(1)
    );

    const allowed = sleepImpactPct <= 8.5;
    canTakeStimulantNow = {
      allowed,
      sleepImpactPct,
      cutoffHour: cutoffHour ?? computeCaffeineCutoffHour(params),
      reason: allowed
        ? `现在饮用中等浓度咖啡/浓茶对 ${formatClock24(nextSleep.start)} 深睡损伤约 ${sleepImpactPct}%（安全可控）。`
        : `不建议！按你的 t₁/₂=${params.halfLife.toFixed(1)}h，此刻摄入将直接折损今晚深睡恢复 ${sleepImpactPct}%，建议改用 20 分钟小睡。`,
    };
  }

  const next12hTrend: ImmediateDecisionReport['next12hTrend'] = [];
  const endH = Math.min(72, nowH + 12);
  for (let t = nowH; t <= endH + 1e-4; t += 1.0) {
    const idx = clamp(Math.round(t / 0.25), 0, points.length - 1);
    const pt = points[idx];
    next12hTrend.push({
      t: Number(t.toFixed(2)),
      clock: formatClock24(t),
      alertness: Number(pt.alertness.toFixed(1)),
      alertnessLow: Number(pt.alertnessLow.toFixed(1)),
      alertnessHigh: Number(pt.alertnessHigh.toFixed(1)),
      isSleeping: pt.isSleeping,
    });
  }

  return {
    nowHour: Number(nowH.toFixed(2)),
    currentAlertness,
    currentBandHalfWidth: Number(bandHalfWidth.toFixed(1)),
    canNapNow,
    canTakeStimulantNow,
    next12hTrend,
  };
}

/**
 * 统一沙盒主入口：输入 SandboxInputContract，确定性输出全部推演、排期、红线与防幻觉事实快照
 */
export function evaluateSandbox(input: SandboxInputContract): SandboxOutputContract {
  const mods = sandboxToModulators(input);
  const effortBlocks = tasksToEffortBlocks(input.tasks, Math.max(8, input.nowHour));
  const examTime =
    input.tasks
      .filter((t) => t.start_time !== undefined)
      .reduce((mx, t) => Math.max(mx, (t.start_time ?? 0) + t.duration_min / 60), 60) || 60;

  const timeline = runSimulation({
    params: input.memoryStore.params,
    uncertainty: input.memoryStore.uncertainty,
    sleepBlocks: input.sleepBlocks,
    modulators: mods,
    effortBlocks,
    examTime: clamp(examTime, 24, 71.5),
    durationHours: 72,
    dt: 0.25,
    initialS: 0.42,
  });

  const bandHalfWidth = Number(
    (
      computeAverageBandWidth(
        timeline.points.map((p) => p.alertnessLow),
        timeline.points.map((p) => p.alertnessHigh)
      ) / 2
    ).toFixed(1)
  );

  const placements = inspectTaskPlacements(
    input.tasks,
    timeline.points,
    Math.max(8, input.nowHour)
  );
  const optimizedPlacements = optimizeFlexibleTasksAroundLocks(input, timeline.points);
  const mismatchAlerts = placements.filter((p) => p.fitStatus === 'mismatch_risk');
  const tonightBedtimeDeadline = computeTonightBedtimeDeadline(input);
  const napPatches = recommendNapPatches(input, timeline.points);
  const immediateDecision = evaluateImmediateDecision(input, timeline.points, bandHalfWidth);
  const stimulantCutoffHour = input.stimulantPlugin.enabled
    ? Number(computeCaffeineCutoffHour(input.memoryStore.params).toFixed(2))
    : null;

  const nowClock = formatClock24(input.nowHour);
  const chronotypeClock = formatClock24(input.memoryStore.params.phi);
  const tonightLatestBedClock = formatClock24(tonightBedtimeDeadline.latestBedHour);
  const stimulantCutoffClock =
    stimulantCutoffHour !== null ? formatClock24(stimulantCutoffHour) : null;

  const clockSet = new Set<string>([
    nowClock,
    chronotypeClock,
    tonightLatestBedClock,
  ]);
  if (stimulantCutoffClock) clockSet.add(stimulantCutoffClock);
  if (tonightBedtimeDeadline.targetStartHour !== undefined) {
    clockSet.add(formatClock24(tonightBedtimeDeadline.targetStartHour));
  }
  for (const p of [...placements, ...optimizedPlacements]) {
    clockSet.add(formatClock24(p.start_hour));
    clockSet.add(formatClock24(p.end_hour));
  }
  for (const np of napPatches) {
    clockSet.add(formatClock24(np.start_hour));
  }
  for (const pt of immediateDecision.next12hTrend) {
    clockSet.add(pt.clock);
  }

  const topMis = mismatchAlerts[0];
  const topNap = napPatches[0];

  const briefingFacts: TacticalBriefingFacts = {
    nowClock,
    currentAlertnessPct: immediateDecision.currentAlertness,
    bandHalfWidthPct: bandHalfWidth,
    chronotypeClock,
    tonightLatestBedClock,
    targetTaskSummary: tonightBedtimeDeadline.targetTaskTitle
      ? `明早 ${formatClock24(tonightBedtimeDeadline.targetStartHour ?? 32)} ${tonightBedtimeDeadline.targetTaskTitle}`
      : `明早 ${formatClock24(32)} 起床节点`,
    topMismatchSummary: topMis
      ? `「${topMis.title}」(${formatClock24(topMis.start_hour)}–${formatClock24(topMis.end_hour)}, 算力 ${topMis.avgAlertness}%)`
      : null,
    topNapPatchSummary: topNap
      ? `${formatClock24(topNap.start_hour)} 插入 20 分钟小睡（回血 +${topNap.alertnessGainAfter2h}%）`
      : null,
    stimulantEnabled: input.stimulantPlugin.enabled,
    stimulantCutoffClock,
    allowedClocks: Array.from(clockSet),
  };

  return {
    schemaVersion: '1.0',
    timeline,
    placements,
    optimizedPlacements,
    mismatchAlerts,
    tonightBedtimeDeadline,
    napPatches,
    immediateDecision,
    stimulantCutoffHour,
    warnings: timeline.warnings,
    briefingFacts,
  };
}
