import { describe, expect, it } from 'vitest';
import {
  CAMPUS_DRINKS_DB,
  HUST_DEMO_TEAM,
  HUST_SAMPLE_ICS,
  assessDrinkSleepRisk,
  buildSampleCampusIcs,
  computeAllNighterRescueProtocol,
  computeTeamResonance,
  createUniversalDefaultParams,
  createUniversalDefaultSandbox,
  decodeResonanceCode,
  encodeResonanceCode,
  evaluateSandbox,
  exportPlacementsToIcs,
  fallbackParseChineseSchedule,
  getCampusDrinkBrands,
  parseIcsToLockedTasks,
  searchCampusDrinks,
  type TeamMemberProfile,
} from './index';
import { formatClock, formatDayClock, formatTimeSpan } from '../app/utils/timeFormat';

describe('NeuroPace Gold-Medal Core Modules', () => {
  it('provides 25+ campus drinks, filters by brand/keyword, and catches late Chagee hidden caffeine risk', () => {
    expect(CAMPUS_DRINKS_DB.length).toBeGreaterThanOrEqual(25);
    const brands = getCampusDrinkBrands();
    expect(brands).toContain('霸王茶姬');
    expect(brands).toContain('瑞幸咖啡');

    const boyaMatches = searchCampusDrinks('伯牙绝弦', '霸王茶姬');
    expect(boyaMatches.length).toBeGreaterThanOrEqual(2);
    const boyaLarge = boyaMatches.find((d) => d.sizeLabel.includes('大杯'))!;
    expect(boyaLarge.mg).toBeGreaterThanOrEqual(120);

    const slowParams = { ...createUniversalDefaultParams(), halfLife: 7.0 };
    const risk = assessDrinkSleepRisk(boyaLarge, 17.33, 23.5, slowParams);
    expect(risk.isLate).toBe(true);
    expect(risk.deepSleepLossPct).toBeGreaterThan(8.5);
    expect(risk.saferAlternative.mg).toBeLessThan(30);

    const zeroLemon = searchCampusDrinks('柠檬水')[0];
    const safeRisk = assessDrinkSleepRisk(zeroLemon, 21.5, 23.5, slowParams);
    expect(safeRisk.isLate).toBe(false);
    expect(safeRisk.deepSleepLossPct).toBe(0);
  });

  it('computes all-nighter ICU rescue protocol with positive alertness, crash, and FSRS gains across chronotypes', () => {
    for (const phi of [2.5, 4.0, 5.5]) {
      const params = { ...createUniversalDefaultParams(), phi, halfLife: 5.5 };
      const rescue = computeAllNighterRescueProtocol({
        params,
        lastNightBedHour: 26.5,
        lastNightSleepHours: 4.0,
      });

      expect(rescue.steps.length).toBe(4);
      expect(rescue.keyHourAlertnessGainPct).toBeGreaterThan(0);
      expect(rescue.crashMinutesAvoided).toBeGreaterThanOrEqual(0);
      expect(rescue.fsrsRetentionGainPct).toBeGreaterThanOrEqual(0);
      expect(rescue.deepSleepGainPct).toBeGreaterThan(0);
    }
  });

  it('encodes/decodes UTF-8 resonance codes and discovers team golden co-creation windows', () => {
    const member: TeamMemberProfile = {
      id: 'me-1',
      nickname: '华科测试员',
      roleTag: '算法 · 夜猫',
      phi: 5.2,
      halfLife: 6.5,
      bedHour: 24.5,
      sleepDuration: 7.5,
      lockedSlots: [{ startHour: 8.0, endHour: 9.75, label: '早八课程' }],
    };

    const code = encodeResonanceCode(member);
    expect(code.startsWith('NP1-')).toBe(true);
    const decoded = decodeResonanceCode(code);
    expect(decoded).not.toBeNull();
    expect(decoded!.nickname).toBe('华科测试员');
    expect(decoded!.phi).toBeCloseTo(5.2, 1);
    expect(decoded!.lockedSlots.length).toBe(1);
    // Privacy check: private label is stripped in code
    expect(decoded!.lockedSlots[0].label).not.toBe('早八课程');

    expect(decodeResonanceCode('invalid-code')).toBeNull();

    const report = computeTeamResonance(HUST_DEMO_TEAM, 48);
    expect(report.members.length).toBe(4);
    expect(report.goldenWindows.length).toBeGreaterThan(0);
    expect(report.goldenWindows[0].minTeamAlertness).toBeGreaterThanOrEqual(70);
  });

  it('parses HUST sample ICS and exports ICS with VALARM, caffeine cutoff, and bedtime guardrails', () => {
    const locked = parseIcsToLockedTasks(HUST_SAMPLE_ICS, '2026-12-05', { horizonDays: 3 });
    expect(locked.length).toBeGreaterThanOrEqual(4);
    expect(locked.every((t) => t.is_fixed)).toBe(true);

    const sandbox = createUniversalDefaultSandbox('2026-12-05', 13.5);
    const out = evaluateSandbox(sandbox);
    const ics = exportPlacementsToIcs(out.optimizedPlacements, out.napPatches, '2026-12-05', {
      includeAlarms: true,
      caffeineCutoffHour: 15.0,
      tonightBedtimeHour: out.tonightBedtimeDeadline.latestBedHour,
      bedtimeTargetSummary: out.briefingFacts.targetTaskSummary,
      halfLifeHours: 6.5,
    });

    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(ics).toContain('🛑 今日个人咖啡因截断红线');
    expect(ics).toContain('🌙 保明日关键任务最晚入睡红线');
  });

  it('parses Chinese numerals, inherits day offsets, rolls past times, and builds upcoming sample ICS', () => {
    const parsed = fallbackParseChineseSchedule(
      '明早八点微积分小测，下午两点大物实验',
      20.0
    );
    expect(parsed.length).toBe(2);
    expect(parsed[0].start_time).toBe(32.0);
    expect(parsed[0].is_fixed).toBe(true);
    expect(parsed[1].start_time).toBe(38.0);
    expect(parsed[1].is_fixed).toBe(true);

    const earlyRoll = fallbackParseChineseSchedule('早八高数课', 20.0);
    expect(earlyRoll[0].start_time).toBe(32.0);

    expect(formatClock(19.995)).toBe('20:00');
    expect(formatDayClock(23.995)).toBe('明天 00:00');
    expect(formatTimeSpan(23.0, 24.5)).toBe('今天 23:00–明天 00:30');

    const dynamicIcs = buildSampleCampusIcs('2026-12-07', 20.0);
    const dynamicTasks = parseIcsToLockedTasks(dynamicIcs, '2026-12-07', { horizonDays: 3 });
    expect(dynamicTasks.length).toBeGreaterThanOrEqual(4);
    expect(dynamicTasks.every((t) => (t.start_time ?? 0) > 20.0)).toBe(true);
    expect(dynamicTasks.some((t) => t.start_time === 32.0)).toBe(true);
  });
});
