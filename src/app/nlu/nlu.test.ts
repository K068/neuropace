import { describe, expect, it } from 'vitest';
import type { ScheduleTaskItem } from '../../core';
import {
  type DialogueEngineContext,
  respondToFeelingDialogue,
} from './feelingDialogueEngine';
import { parseLocalScheduleUtterance } from './scheduleNlu';

describe('Local High-Fidelity Schedule NLU (Zero-LLM)', () => {
  const existingTasks: ScheduleTaskItem[] = [
    {
      id: 't-fixed-1',
      title: '早八专业课（锁定）',
      is_fixed: true,
      start_time: 32,
      duration_min: 100,
      cognitive_load: 3,
      source: 'manual',
    },
    {
      id: 't-fixed-2',
      title: '下午项目例会（锁定）',
      is_fixed: true,
      start_time: 14,
      duration_min: 90,
      cognitive_load: 2,
      source: 'manual',
    },
  ];

  it('parses Chinese time ranges into exact start_time and duration_min', () => {
    const res = parseLocalScheduleUtterance(
      '明天下午两点半到四点开产品评审会',
      '2026-12-04',
      10,
      existingTasks
    );
    expect(res.tasks).toHaveLength(1);
    const t = res.tasks[0].task;
    expect(t.start_time).toBeCloseTo(38.5, 2); // 24 + 14.5
    expect(t.duration_min).toBe(90);
    expect(t.is_fixed).toBe(true);
    expect(res.tasks[0].missingSlots).toEqual([]);
  });

  it('resolves weekdays and relative hour offsets', () => {
    // 2026-12-04 is Friday (5) -> 周六 is tomorrow (offset 24)
    const res = parseLocalScheduleUtterance(
      '周六上午9点一刻整理周报一个半小时，另外半小时后拿快递',
      '2026-12-04',
      14,
      existingTasks
    );
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks[0].task.start_time).toBeCloseTo(33.25, 2); // 24 + 9.25
    expect(res.tasks[0].task.duration_min).toBe(90);
    expect(res.tasks[1].task.start_time).toBeCloseTo(14.5, 2);
  });

  it('routes nap, stimulant drink, reschedule, and delete intents', () => {
    const res = parseLocalScheduleUtterance(
      '下午两点午睡45分钟，刚喝了一杯冰美式，把下午项目例会往后推迟半小时',
      '2026-12-04',
      13.5,
      existingTasks
    );
    expect(res.naps).toHaveLength(1);
    expect(res.naps[0].durationMin).toBe(45);
    expect(res.naps[0].startHour).toBeCloseTo(14, 2);

    expect(res.drinks).toHaveLength(1);
    expect(res.drinks[0].kind).toBe('coffee');
    expect(res.drinks[0].mg).toBe(120);

    expect(res.mutations).toHaveLength(1);
    expect(res.mutations[0].action).toBe('reschedule');
    expect(res.mutations[0].targetTaskId).toBe('t-fixed-2');
    expect(res.mutations[0].newStartHour).toBeCloseTo(14.5, 2);
  });

  it('flags missing slots when user omits clock time or duration', () => {
    const res = parseLocalScheduleUtterance('明天写个方案', '2026-12-04', 10, existingTasks);
    expect(res.tasks).toHaveLength(1);
    expect(res.tasks[0].missingSlots).toContain('time');
    expect(res.tasks[0].missingSlots).toContain('duration');
    expect(res.needsClarification).toBe(true);
  });

  it('automatically rolls implicit morning schedules mentioned in the evening to tomorrow', () => {
    const morningRes = parseLocalScheduleUtterance('早八高数课', '2026-12-07', 20.0, []);
    expect(morningRes.tasks).toHaveLength(1);
    expect(morningRes.tasks[0].task.start_time).toBeCloseTo(32.0, 2);

    const meetingRes = parseLocalScheduleUtterance('上午9点开会', '2026-12-07', 19.0, []);
    expect(meetingRes.tasks).toHaveLength(1);
    expect(meetingRes.tasks[0].task.start_time).toBeCloseTo(33.0, 2);
  });
});

describe('Local Context-Aware Feeling Dialogue Engine (Zero-LLM)', () => {
  const ctx: DialogueEngineContext = {
    nowHour: 14.5,
    currentAlertness: 62,
    isSleeping: false,
    lastSleepHours: 5.5,
    chronicDebtPct: 16,
    latestBedHour: 23.0,
    recommendedSleepHours: 8.0,
    canNapRecommended: true,
    napMaxMin: 20,
    canDrinkAllowed: false,
    drinkSleepImpactPct: 18,
    stimulantCutoffHour: 14.0,
    stimulantEnabled: true,
    recentDrinkCount: 1,
    nextTaskTitle: '写方案',
    maturityScore: 76,
  };

  it('respects negation so "下午没怎么犯困" does NOT trigger fatigue crash', () => {
    const res = respondToFeelingDialogue('今天下午没怎么犯困，感觉还行', ctx);
    expect(res.understood).toBe(true);
    expect(res.matchedAnchors).toHaveLength(0);
    expect(res.secondaryIntent).toBe('positive_steady');
  });

  it('handles adversative clauses so post-clause wins ("小睡了20分钟但是醒来头很晕")', () => {
    const res = respondToFeelingDialogue('中午小睡了20分钟，但是醒来头很晕很懵', ctx);
    expect(res.understood).toBe(true);
    expect(res.matchedAnchors).toHaveLength(1);
    expect(res.matchedAnchors[0].kind).toBe('nap_groggy_over_20m');
  });

  it('answers live contextual Q&A about coffee and bedtime without jargon or formulas', () => {
    const coffeeRes = respondToFeelingDialogue('现在还能喝咖啡吗？', ctx);
    expect(coffeeRes.understood).toBe(true);
    expect(coffeeRes.secondaryIntent).toBe('drink_query');
    expect(coffeeRes.replySummary).toContain('18%');
    expect(coffeeRes.replySummary).not.toMatch(/EKF|L\(0\)|κ|t₁\/₂|CYP/);

    const bedRes = respondToFeelingDialogue('今晚最晚几点睡合适？', ctx);
    expect(bedRes.understood).toBe(true);
    expect(bedRes.secondaryIntent).toBe('bedtime_query');
    expect(bedRes.replySummary).toContain('23:00');
  });
});
