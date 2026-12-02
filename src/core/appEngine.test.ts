import { describe, expect, it } from 'vitest';
import {
  calibrateFromBehavioralAnchor,
  createUniversalDefaultSandbox,
  evaluateSandbox,
  exportPlacementsToIcs,
  fallbackParseChineseSchedule,
  formatCopyableBriefing,
  generateTacticalBriefing,
  parseIcsToLockedTasks,
  parseScheduleFromNaturalLanguage,
  parseUserBackup,
  serializeUserBackup,
  validateAiParsedTasksJson,
} from './index';

describe('NeuroPace Windows/Android App Core Framework', () => {
  it('defaults to universal watch-free + caffeine-plugin-disabled mode and activates PK when enabled', () => {
    const sandbox = createUniversalDefaultSandbox('2026-12-02', 13.5);
    expect(sandbox.stimulantPlugin.enabled).toBe(false);
    expect(sandbox.memoryStore.usageMode).toBe('watch_free');

    const baseOut = evaluateSandbox(sandbox);
    expect(baseOut.stimulantCutoffHour).toBeNull();

    const withDrink = {
      ...sandbox,
      stimulantPlugin: {
        enabled: true,
        drinks: [
          {
            id: 'd1',
            time_hour: 21.0,
            kind: 'coffee' as const,
            mg: 180,
            label: '深夜大杯美式',
          },
        ],
      },
    };
    const drinkOut = evaluateSandbox(withDrink);
    expect(drinkOut.stimulantCutoffHour).not.toBeNull();
    const t22Base = baseOut.timeline.points[Math.round(22.5 / 0.25)].alertness;
    const t22Drink = drinkOut.timeline.points[Math.round(22.5 / 0.25)].alertness;
    expect(t22Drink).toBeGreaterThan(t22Base);
  });

  it('never moves locked is_fixed tasks while rescheduling flexible high-load tasks into optimal peak windows', () => {
    const sandbox = createUniversalDefaultSandbox('2026-12-02', 8.5);
    const fixedOrig = sandbox.tasks.filter((t) => t.is_fixed);

    const out = evaluateSandbox(sandbox);
    expect(out.mismatchAlerts.some((m) => m.taskId === 't-flex-1' || m.taskId === 't-flex-2')).toBe(
      true
    );

    for (const orig of fixedOrig) {
      const optFixed = out.optimizedPlacements.find((p) => p.taskId === orig.id);
      expect(optFixed?.is_fixed).toBe(true);
      expect(optFixed?.start_hour).toBe(orig.start_time);
    }

    const flexHighOrig = out.placements.find((p) => p.taskId === 't-flex-1');
    const flexHighOpt = out.optimizedPlacements.find((p) => p.taskId === 't-flex-1');
    expect(flexHighOpt).toBeDefined();
    expect(flexHighOpt!.avgAlertness).toBeGreaterThanOrEqual(flexHighOrig!.avgAlertness);
  });

  it('infers tonight latest bedtime deadline from tomorrow morning locked anchor', () => {
    const earlyClassSandbox = createUniversalDefaultSandbox('2026-12-02', 14.0);
    earlyClassSandbox.tasks = [
      {
        id: 'morning-8',
        title: '早八高数期中测验',
        is_fixed: true,
        start_time: 32.0, // D2 08:00
        duration_min: 120,
        cognitive_load: 3,
      },
    ];
    const outEarly = evaluateSandbox(earlyClassSandbox);

    const lateClassSandbox = createUniversalDefaultSandbox('2026-12-02', 14.0);
    lateClassSandbox.tasks = [
      {
        id: 'morning-10',
        title: '上午十点项目评审',
        is_fixed: true,
        start_time: 34.0, // D2 10:00
        duration_min: 120,
        cognitive_load: 3,
      },
    ];
    const outLate = evaluateSandbox(lateClassSandbox);

    expect(outEarly.tonightBedtimeDeadline.targetStartHour).toBe(32.0);
    expect(outEarly.tonightBedtimeDeadline.latestBedHour).toBeLessThanOrEqual(
      outLate.tonightBedtimeDeadline.latestBedHour
    );
    expect(outEarly.tonightBedtimeDeadline.reason).toContain('最晚');
  });

  it('recommends 20m gap nap patches and quantifies 50m sleep inertia vs bedtime penalty', () => {
    const sandbox = createUniversalDefaultSandbox('2026-12-02', 12.0);
    sandbox.memoryStore.params.chronicDebtL = 0.14;
    sandbox.tasks = [
      {
        id: 'f-morning',
        title: '上午实验课',
        is_fixed: true,
        start_time: 9.0,
        duration_min: 180,
        cognitive_load: 3,
      },
      {
        id: 'f-afternoon',
        title: '下午固定研讨会',
        is_fixed: true,
        start_time: 14.5,
        duration_min: 120,
        cognitive_load: 2,
      },
    ];

    const out = evaluateSandbox(sandbox);
    expect(out.napPatches.length).toBeGreaterThanOrEqual(1);
    const d1Patch = out.napPatches[0];
    expect(d1Patch.duration_min).toBe(20);
    expect(d1Patch.alertnessGainAfter2h).toBeGreaterThan(0);
    expect(d1Patch.vs50mInertiaDrop).toBeGreaterThan(0);
    expect(d1Patch.vs50mBedtimePenaltyPct).toBeGreaterThan(0);
    expect(d1Patch.betweenFixedAnchors).toBe(true);
  });

  it('computes mobile 5-second immediate decision for nap/stimulant safety across times of day', () => {
    const afternoon = createUniversalDefaultSandbox('2026-12-02', 13.5);
    afternoon.memoryStore.params.chronicDebtL = 0.12;
    const outAfternoon = evaluateSandbox(afternoon);
    expect(outAfternoon.immediateDecision.canNapNow.recommended).toBe(true);
    expect(outAfternoon.immediateDecision.canNapNow.maxDurationMin).toBe(20);
    expect(outAfternoon.immediateDecision.next12hTrend.length).toBe(13);

    const lateNight = createUniversalDefaultSandbox('2026-12-02', 21.5);
    lateNight.memoryStore.params.halfLife = 6.5;
    const outNight = evaluateSandbox(lateNight);
    expect(outNight.immediateDecision.canNapNow.recommended).toBe(false);
    expect(outNight.immediateDecision.canTakeStimulantNow.allowed).toBe(false);
    expect(outNight.immediateDecision.canTakeStimulantNow.sleepImpactPct).toBeGreaterThan(8.5);
  });

  it('calibrates EKF from objective binary behavioral anchors with caffeine vs phase disambiguation', () => {
    const base = createUniversalDefaultSandbox('2026-12-02', 9.0);

    // Branch A: sleep_onset_over_30m WITH recent stimulant -> increases halfLife & caffeineSleepSensitivity
    const withCoffee = {
      ...base,
      stimulantPlugin: {
        enabled: true,
        drinks: [{ id: 'd-late', time_hour: 17.0, kind: 'coffee' as const, mg: 150, label: '晚茶' }],
      },
    };
    const resCaf = calibrateFromBehavioralAnchor(
      { kind: 'sleep_onset_over_30m', hour: 23.5 },
      withCoffee.memoryStore,
      withCoffee
    );
    expect(resCaf.store.params.halfLife).toBeGreaterThan(withCoffee.memoryStore.params.halfLife);
    expect(resCaf.store.params.personalProfile?.caffeineSleepSensitivity).toBeGreaterThan(1.0);

    // Branch B: sleep_onset_over_30m WITHOUT stimulant -> shifts endogenous phase phi later
    const resNoCaf = calibrateFromBehavioralAnchor(
      { kind: 'sleep_onset_over_30m', hour: 23.5 },
      base.memoryStore,
      base
    );
    expect(resNoCaf.store.params.phi).toBeGreaterThan(base.memoryStore.params.phi);

    // Woke before alarm tightens sigmaPhi & reduces chronicDebtL
    const resWake = calibrateFromBehavioralAnchor(
      { kind: 'woke_before_alarm', hour: 7.0 },
      resNoCaf.store,
      base
    );
    expect(resWake.store.uncertainty.sigmaPhi).toBeLessThan(base.memoryStore.uncertainty.sigmaPhi);
    expect(resWake.store.params.chronicDebtL).toBeLessThan(base.memoryStore.params.chronicDebtL);

    // Afternoon crash bumps chronicDebtL
    const resCrash = calibrateFromBehavioralAnchor(
      { kind: 'afternoon_focus_crash', hour: 14.5 },
      resWake.store,
      base
    );
    expect(resCrash.store.params.chronicDebtL).toBeGreaterThan(resWake.store.params.chronicDebtL);
  });

  it('parses local .ics schedules with weekly RRULE and round-trips exported placements and naps', () => {
    const icsInput = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:course-math',
      'DTSTART:20261202T080000',
      'DTEND:20261202T094000',
      'RRULE:FREQ=WEEKLY;BYDAY=WE,TH',
      'SUMMARY:高等数学(一)',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:meeting-1',
      'DTSTART:20261202T150000',
      'DURATION:PT1H30M',
      'SUMMARY:常规项目组周会',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    // 2026-12-02 is Wednesday (WE), 2026-12-03 is Thursday (TH)
    const parsed = parseIcsToLockedTasks(icsInput, '2026-12-02', { horizonDays: 3 });
    expect(parsed.length).toBe(3);
    expect(parsed[0].title).toBe('高等数学(一)');
    expect(parsed[0].is_fixed).toBe(true);
    expect(parsed[0].start_time).toBe(8.0);
    expect(parsed[0].cognitive_load).toBe(3);
    expect(parsed[2].start_time).toBe(32.0);

    const sandbox = createUniversalDefaultSandbox('2026-12-02', 8.5);
    sandbox.tasks = [...parsed, sandbox.tasks[2]];
    const out = evaluateSandbox(sandbox);
    const exported = exportPlacementsToIcs(out.optimizedPlacements, out.napPatches, '2026-12-02');
    expect(exported).toContain('BEGIN:VCALENDAR');
    expect(exported).toContain('SUMMARY:[NeuroPace 排期] 高难核心方案设计');

    const reImported = parseIcsToLockedTasks(exported, '2026-12-02', { horizonDays: 3 });
    expect(reImported.length).toBeGreaterThanOrEqual(1);
    expect(reImported.some((t) => t.title.includes('高难核心方案设计'))).toBe(true);
  });

  it('validates AI sandwich input/output, enforces anti-hallucination clock guard, and preserves backups', async () => {
    const badValidation = validateAiParsedTasksJson({
      tasks: [
        { title: '早八没写时间', is_fixed: true, duration_min: 90, cognitive_load: 5 },
      ],
    });
    expect(badValidation.tasks[0].is_fixed).toBe(false);
    expect(badValidation.tasks[0].cognitive_load).toBe(3);
    expect(badValidation.warnings.length).toBe(1);

    const offlineTasks = fallbackParseChineseSchedule(
      '明天早八高数课2小时，另外还要写3小时毕业论文，下午3点半开会',
      9.0
    );
    expect(offlineTasks.length).toBe(3);
    expect(offlineTasks[0].is_fixed).toBe(true);
    expect(offlineTasks[0].start_time).toBe(32.0);
    expect(offlineTasks[1].is_fixed).toBe(false);
    expect(offlineTasks[1].duration_min).toBe(180);

    const parsedApi = await parseScheduleFromNaturalLanguage(
      '今天下午两点开会',
      '2026-12-02',
      9.0,
      async () => 'not-valid-json'
    );
    expect(parsedApi.usedFallback).toBe(true);
    expect(parsedApi.tasks.length).toBe(1);

    const sandbox = createUniversalDefaultSandbox('2026-12-02', 13.5);
    const out = evaluateSandbox(sandbox);

    const copyable = formatCopyableBriefing(out, sandbox.memoryStore);
    expect(copyable).toContain('NeuroPace 个人生理状态简报');
    expect(copyable).toContain(out.briefingFacts.tonightLatestBedClock);

    // Output guard catches fabricated time 19:47 not present in allowedClocks
    const guarded = await generateTacticalBriefing(
      out,
      sandbox.memoryStore,
      async () => '建议在 19:47 喝一杯双份浓缩然后再干到半夜！'
    );
    expect(guarded.usedFallback).toBe(true);
    expect(guarded.offendingClocks).toContain('19:47');

    // Valid brief mentioning approved clock passes through
    const validBrief = await generateTacticalBriefing(
      out,
      sandbox.memoryStore,
      async () => `今晚最晚 ${out.briefingFacts.tonightLatestBedClock} 前睡，确保明天高峰状态！`
    );
    expect(validBrief.usedFallback).toBe(false);

    // Unified user backup roundtrip
    const { memoryStore, ...restSandbox } = sandbox;
    const serialized = serializeUserBackup({
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      memoryStore,
      lastSandboxInput: restSandbox,
    });
    const restored = parseUserBackup(serialized);
    expect(restored).not.toBeNull();
    expect(restored?.memoryStore.version).toBe(4);
    expect(restored?.lastSandboxInput?.anchorDateIso).toBe('2026-12-02');
  });
});
