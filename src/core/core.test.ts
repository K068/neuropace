import { describe, expect, it } from 'vitest';
import { runMonteCarloBenchmark } from './benchmark';
import {
  calibrateColdStart,
  calibrateFromWearable,
  calibrateWithKss,
  calibrateWithPvt,
} from './calibration';
import {
  circularDiffHours,
  createDiagCov5,
  ekfUpdateScalar5,
  wrap24,
} from './ekf';
import {
  BUILTIN_WEARABLE_PROFILES,
  generateSampleAppleHealthXml,
  generateSampleAppleHealthZip,
  parseAppleHealthXmlChunks,
  parseAppleHealthZipBytes,
  parseSleepCsvText,
  parseSleepJsonText,
} from './healthParser';
import { computeEncodingEfficiency, fsrsRetrievability } from './memory';
import { evaluateModulatorsAt } from './modulators';
import {
  buildActiveCheckInPrompt,
  buildProductMemoryInsights,
  calibrateFromSelfSleepLog,
  calibrateWithRichFeelFeedback,
  updateSubjectiveBiasFromPvt,
} from './personalMemory';
import {
  computeAlertnessSeries,
  computeAverageBandWidth,
  computeConfidenceBand,
} from './physiology';
import {
  detectFatigueBlindSpot,
  evaluatePvtTrials,
  PVT_PRESET_ALERT,
  PVT_PRESET_BLINDSPOT,
} from './pvt';
import {
  createInitialRhythmMemory,
  parseRhythmMemoryJson,
  serializeRhythmMemory,
  simulateChronicDebtScenario,
  simulateLongTermPrecipitation,
  simulateScheduleShiftDrift,
  simulateWatchFreePrecipitation,
} from './rhythmMemory';
import { createDefaultPreset, optimizeDdlSchedule, runSimulation } from './simulator';

describe('NeuroPace First-Principles Core Engine', () => {
  it('computes Borbely alertness, bedtime caffeine/blue-light deep-sleep penalty, and rebound crash', () => {
    const preset = createDefaultPreset();
    const res = runSimulation({
      params: preset.params,
      uncertainty: preset.uncertainty,
      sleepBlocks: preset.sleepBlocks,
      modulators: preset.modulators,
      effortBlocks: preset.effortBlocks,
      examTime: preset.examTime,
    });

    expect(res.points.length).toBe(289);
    for (const p of res.points) {
      expect(Number.isNaN(p.alertness)).toBe(false);
      expect(Number.isNaN(p.retention)).toBe(false);
      expect(Number.isNaN(p.fatigueF)).toBe(false);
      expect(Number.isNaN(p.chronicDebtL)).toBe(false);
      expect(Number.isNaN(p.circadianAmplitude)).toBe(false);
      expect(p.alertness).toBeGreaterThanOrEqual(5);
      expect(p.alertness).toBeLessThanOrEqual(98);
      expect(p.retention).toBeGreaterThan(0);
      expect(p.retention).toBeLessThanOrEqual(100);
      expect(p.alertnessHigh).toBeGreaterThanOrEqual(p.alertnessLow);
    }

    expect(res.deepSleepEfficiency).toBeLessThan(95);
    expect(res.crashMinutes).toBeGreaterThan(0);
    expect(res.peakFatiguePct).toBeGreaterThan(30);
    expect(res.warnings.some((w) => w.severity === 'critical')).toBe(true);
  });

  it('models McCauley slow chronic sleep debt L(t) equilibrium, restriction buildup, and sleep banking', () => {
    const preset = createDefaultPreset();
    const cleanParams = { ...preset.params, chronicDebtL: 0.0, circadianAmplitude: 1.0 };

    // 8h sleep per 24h cycle -> L(t) stays near equilibrium ~0
    const balancedSleep = [
      { id: 'b1', start: 0, end: 8 },
      { id: 'b2', start: 24, end: 32 },
      { id: 'b3', start: 48, end: 56 },
    ];
    const eqSeries = computeAlertnessSeries(cleanParams, balancedSleep, [], [], 72, 0.25, 0.2);
    expect(Math.abs(eqSeries.chronicDebtL[eqSeries.chronicDebtL.length - 1])).toBeLessThan(0.02);

    // 5h chronic restriction -> L(t) builds up positively
    const restrictedSleep = [
      { id: 'r1', start: 2, end: 7 },
      { id: 'r2', start: 26, end: 31 },
      { id: 'r3', start: 50, end: 55 },
    ];
    const csrSeries = computeAlertnessSeries(cleanParams, restrictedSleep, [], [], 72, 0.25, 0.2);
    expect(csrSeries.chronicDebtL[csrSeries.chronicDebtL.length - 1]).toBeGreaterThan(0.04);

    // 9.5h sleep banking -> L(t) turns negative (protective buffer)
    const bankingSleep = [
      { id: 'bk1', start: 0, end: 9.5 },
      { id: 'bk2', start: 24, end: 33.5 },
      { id: 'bk3', start: 48, end: 57.5 },
    ];
    const bankSeries = computeAlertnessSeries(cleanParams, bankingSleep, [], [], 72, 0.25, 0.2);
    expect(bankSeries.chronicDebtL[bankSeries.chronicDebtL.length - 1]).toBeLessThan(-0.015);
  });

  it('handles circular S^1 phase wraparound and damps circadian amplitude R_C during biological night wakefulness', () => {
    expect(wrap24(-1.5)).toBeCloseTo(22.5, 5);
    expect(circularDiffHours(23.8, 0.2)).toBeCloseTo(-0.4, 5);
    expect(circularDiffHours(0.2, 23.8)).toBeCloseTo(0.4, 5);

    const preset = createDefaultPreset();
    const baseParams = { ...preset.params, phi: 4.5, circadianAmplitude: 1.0 };
    // Pulling an all-nighter across biological nadir 01:00-08:00 damps circadian amplitude R_C
    const noSleepSeries = computeAlertnessSeries(baseParams, [], [], [], 24, 0.25, 0.35);
    expect(noSleepSeries.circadianAmplitude[noSleepSeries.circadianAmplitude.length - 1]).toBeLessThan(0.96);
  });

  it('preserves symmetry, positive diagonal, and off-diagonal cross-covariance in 5x5 Joseph EKF', () => {
    const cov0 = createDiagCov5([1.2, 1.5, 0.9, 0.25, 0.2]);
    const upd = ekfUpdateScalar5(
      [4.5, 6.0, 4.2, 1.0, 1.0],
      cov0,
      [0.6, -0.4, 0.1, 0.3, 0.1],
      1.4,
      0.65 ** 2,
      true
    );
    // Symmetry & positive diagonal
    for (let i = 0; i < 5; i++) {
      expect(upd.cov[i * 5 + i]).toBeGreaterThan(0);
      expect(upd.cov[i * 5 + i]).toBeLessThanOrEqual(cov0[i * 5 + i]);
      for (let j = 0; j < 5; j++) {
        expect(upd.cov[i * 5 + j]).toBeCloseTo(upd.cov[j * 5 + i], 10);
      }
    }
    // Off-diagonal cross-covariance between phi (0) and halfLife (1) is non-zero
    expect(Math.abs(upd.cov[1])).toBeGreaterThan(1e-4);
  });

  it('scores Mini-PVT objectively and flags hidden fatigue blind spots when subjective KSS underestimates delay', () => {
    const alertSummary = evaluatePvtTrials(PVT_PRESET_ALERT);
    expect(alertSummary.lapses).toBe(0);
    expect(alertSummary.equivalentKss).toBeLessThan(3.0);

    const blindSummary = evaluatePvtTrials(PVT_PRESET_BLINDSPOT);
    expect(blindSummary.lapses).toBe(1);
    expect(blindSummary.equivalentKss).toBeGreaterThan(6.0);

    const blind = detectFatigueBlindSpot(3.0, blindSummary.equivalentKss);
    expect(blind.isBlindSpot).toBe(true);
    expect(blind.gap).toBeGreaterThanOrEqual(1.8);

    const preset = createDefaultPreset();
    const pvtCal = calibrateWithPvt(
      27.5,
      PVT_PRESET_BLINDSPOT,
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      'D2 03:30',
      preset.effortBlocks,
      3.0
    );
    expect(pvtCal.blindSpot.isBlindSpot).toBe(true);
    expect(pvtCal.params.chronicDebtL).toBeGreaterThan(preset.params.chronicDebtL);
    expect(pvtCal.uncertainty.pvtCheckIns?.length).toBe(1);
  });

  it('evaluates multi-modal modulators (nap inertia, light PRC, heavy meal, exercise, stress)', () => {
    const preset = createDefaultPreset();
    const nap20 = evaluateModulatorsAt(
      14.0,
      [{ id: 'n1', kind: 'nap', time: 13.5, label: '20m小睡', durationMin: 20 }],
      preset.params
    );
    const nap45 = evaluateModulatorsAt(
      14.35,
      [{ id: 'n2', kind: 'nap', time: 13.5, label: '45m深睡惰性', durationMin: 45 }],
      preset.params
    );
    expect(nap45.acuteDelta).toBeLessThan(nap20.acuteDelta);

    const bright = evaluateModulatorsAt(
      12.0,
      [{ id: 'l1', kind: 'bright_light', time: 8.0, label: '晨光', durationMin: 45 }],
      preset.params
    );
    const blue = evaluateModulatorsAt(
      24.5,
      [{ id: 'l2', kind: 'blue_light', time: 23.0, label: '蓝光', durationMin: 90 }],
      preset.params
    );
    expect(bright.phaseShiftHours).toBeLessThan(0);
    expect(blue.phaseShiftHours).toBeGreaterThan(0);
    expect(blue.sleepQualityMult).toBeLessThan(1.0);

    const meal = evaluateModulatorsAt(
      13.5,
      [{ id: 'm1', kind: 'heavy_meal', time: 12.5, label: '重餐' }],
      preset.params
    );
    const exer = evaluateModulatorsAt(
      18.5,
      [{ id: 'x1', kind: 'exercise', time: 17.5, label: '有氧' }],
      preset.params
    );
    const stress = evaluateModulatorsAt(
      23.0,
      [{ id: 'st1', kind: 'stress', time: 20.0, label: '应激' }],
      preset.params
    );
    expect(meal.acuteDelta).toBeLessThan(-0.08);
    expect(exer.acuteDelta).toBeGreaterThan(0.05);
    expect(stress.acuteDelta).toBeLessThan(0);
    expect(stress.drainMult).toBeGreaterThan(1.1);
  });

  it('FSRS power-law forgetting and physiological encoding coupling behave monotonically', () => {
    const r1 = fsrsRetrievability(0.5, 1.0);
    const r2 = fsrsRetrievability(2.0, 1.0);
    expect(r1).toBeGreaterThan(r2);

    const etaHigh = computeEncodingEfficiency(0.85);
    const etaLow = computeEncodingEfficiency(0.25);
    expect(etaHigh).toBeGreaterThan(etaLow * 2);
  });

  it('DDL stop-loss optimization beats cramming baseline on retention and crash avoidance', () => {
    const preset = createDefaultPreset();
    const baseRes = runSimulation({
      params: preset.params,
      uncertainty: preset.uncertainty,
      sleepBlocks: preset.sleepBlocks,
      modulators: preset.modulators,
      effortBlocks: preset.effortBlocks,
      examTime: preset.examTime,
    });

    const opt = optimizeDdlSchedule(preset.params, preset.examTime, preset.totalStudyHours);
    const optRes = runSimulation({
      params: preset.params,
      uncertainty: preset.uncertainty,
      sleepBlocks: opt.sleepBlocks,
      modulators: opt.modulators,
      effortBlocks: opt.effortBlocks,
      examTime: preset.examTime,
    });

    expect(optRes.examRetention).toBeGreaterThan(baseRes.examRetention);
    expect(optRes.deepSleepEfficiency).toBeGreaterThan(baseRes.deepSleepEfficiency);
    expect(optRes.crashMinutes).toBeLessThanOrEqual(baseRes.crashMinutes);
  });

  it('3-stage calibration + subjective drainRate adaptation shrinks confidence band', () => {
    const preset = createDefaultPreset();
    const baseBand = computeConfidenceBand(
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w0 = computeAverageBandWidth(baseBand.low, baseBand.high);

    const stage1 = calibrateColdStart(
      {
        workBedHour: 1.0,
        workWakeHour: 7.5,
        freeBedHour: 2.0,
        freeWakeHour: 10.5,
        rMeqScore: 10,
        dailyCups: 2,
        afternoonDisturbance: 2,
        jitterSensitivity: 1,
      },
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    expect(stage1.sdWork).toBeCloseTo(6.5, 1);
    expect(stage1.sdFree).toBeCloseTo(8.5, 1);
    expect(stage1.msfScHour).toBeCloseTo(5.54, 1);
    expect(stage1.socialJetlagHours).toBeGreaterThan(1.5);

    const band1 = computeConfidenceBand(
      stage1.params,
      stage1.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w1 = computeAverageBandWidth(band1.low, band1.high);
    expect(w1).toBeLessThan(w0);

    const stage2 = calibrateFromWearable(
      BUILTIN_WEARABLE_PROFILES.cramming.records,
      stage1.params,
      stage1.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    const band2 = computeConfidenceBand(
      stage2.params,
      stage2.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w2 = computeAverageBandWidth(band2.low, band2.high);
    expect(w2).toBeLessThan(w1);

    const stage3 = calibrateWithKss(
      25.5,
      8.5,
      stage2.params,
      stage2.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      'D2 01:30',
      preset.effortBlocks,
      'heavier'
    );
    expect(stage3.params.drainRate).toBeGreaterThan(stage2.params.drainRate);
    expect(stage3.uncertainty.sigmaDrainRate).toBeLessThan(stage2.uncertainty.sigmaDrainRate);
    const band3 = computeConfidenceBand(
      stage3.params,
      stage3.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w3 = computeAverageBandWidth(band3.low, band3.high);
    expect(w3).toBeLessThan(w2);
  });

  it('incremental long-term rhythm memory precipitates, supports chronic debt / banking scenarios, and tracks shift drift', () => {
    const preset = createDefaultPreset();
    const initBand = computeConfidenceBand(
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w0 = computeAverageBandWidth(initBand.low, initBand.high) / 2;
    const store0 = createInitialRhythmMemory(preset.params, preset.uncertainty, w0);

    const store7 = simulateLongTermPrecipitation(
      store0,
      7,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      20261201
    );
    expect(store7.totalDays).toBe(7);
    expect(store7.maturityScore).toBeGreaterThan(store0.maturityScore);
    expect(store7.epochs[store7.epochs.length - 1].bandHalfWidth).toBeLessThan(w0);

    const restricted = simulateChronicDebtScenario(
      store7,
      'restrict_5d',
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    expect(restricted.params.chronicDebtL).toBeGreaterThan(store7.params.chronicDebtL);
    expect(restricted.params.circadianAmplitude).toBeLessThanOrEqual(store7.params.circadianAmplitude);

    const banked = simulateChronicDebtScenario(
      restricted,
      'bank_3d',
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    expect(banked.params.chronicDebtL).toBeLessThan(restricted.params.chronicDebtL);

    const { store: shiftedStore, driftComparison } = simulateScheduleShiftDrift(
      store7,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      -1.5,
      14,
      20261205
    );
    const last = driftComparison[driftComparison.length - 1];
    expect(Math.abs(circularDiffHours(last.adaptivePhi, last.truePhi))).toBeLessThan(
      Math.abs(circularDiffHours(last.staticAvgPhi, last.truePhi))
    );
    expect(shiftedStore.params.phi).toBeLessThan(store7.params.phi);

    const json = serializeRhythmMemory(shiftedStore);
    const parsed = parseRhythmMemoryJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe(4);
  });

  it('parses Apple Health export.zip/XML including HR nadir & HRV SDNN alongside CSV and JSON', async () => {
    const zipBytes = generateSampleAppleHealthZip();
    const zipRecords = await parseAppleHealthZipBytes(zipBytes);
    expect(zipRecords.length).toBe(3);
    expect(zipRecords[0].source).toBe('Apple Health');
    expect(zipRecords[0].deepRatio).toBeGreaterThan(0.1);
    expect(zipRecords[0].hrNadirHour).toBeDefined();
    expect(zipRecords[0].hrvSdnnMs).toBeGreaterThan(30);

    const xml = generateSampleAppleHealthXml();
    const splitIdx = xml.indexOf('HKCategoryValueSleepAnalysisAsleepDeep') + 10;
    const xmlRecords = parseAppleHealthXmlChunks([xml.slice(0, splitIdx), xml.slice(splitIdx)]);
    expect(xmlRecords.length).toBe(3);
    expect(xmlRecords[0].hrNadirHour).toBeCloseTo(4.5, 1);

    const csv = [
      'date,bedTime,wakeTime,durationHours,deepRatio,remRatio',
      '2026-11-28,01:30,07:30,6.0,0.20,0.22',
      '2026-11-29,01:00,07:30,6.5,0.21,0.20',
    ].join('\n');
    const csvRecords = parseSleepCsvText(csv);
    expect(csvRecords.length).toBe(2);

    const jsonRecords = parseSleepJsonText(
      JSON.stringify([{ date: '2026-11-29', bedHour: 23.5, wakeHour: 7.0, deepRatio: 0.24, remRatio: 0.22 }])
    );
    expect(jsonRecords.length).toBe(1);
  });

  it('runs 1,000-subject Monte Carlo benchmark with positive retention gain and crash reduction', () => {
    const summary = runMonteCarloBenchmark(1000, 20261130);
    expect(summary.sampleCount).toBe(1000);
    expect(summary.neuropaceMeanRetention).toBeGreaterThan(summary.baselineMeanRetention);
    expect(summary.retentionGainPct).toBeGreaterThan(5);
    expect(summary.neuropaceCrashRatePct).toBeLessThan(summary.baselineCrashRatePct);
    expect(summary.cohensD).toBeGreaterThan(0.8);
    expect(summary.bins.length).toBe(14);
  });

  it('zero-watch morning self-sleep log calibrates phi, tauD, chronicDebtL and logs prediction review', () => {
    const preset = createDefaultPreset();
    const res = calibrateFromSelfSleepLog(
      {
        bedHour: 23.5,
        wakeHour: 5.5,
        wakeFeel: 'exhausted',
        nightAwakenings: 2,
      },
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    expect(res.durationHours).toBeCloseTo(6.0, 1);
    expect(res.params.tauD).toBeGreaterThan(preset.params.tauD);
    expect(res.params.chronicDebtL).toBeGreaterThan(preset.params.chronicDebtL);
    expect(res.uncertainty.sigmaPhi).toBeLessThan(preset.uncertainty.sigmaPhi);
    expect(res.feedbackRecord.source).toBe('sleep_self');
  });

  it('rich event feel tags adapt personal modulator gains and directly shift simulated alertness trajectory', () => {
    const preset = createDefaultPreset();
    const baseSeries = computeAlertnessSeries(
      preset.params,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      24,
      0.25
    );
    const lunchIdx = Math.round(13.5 / 0.25);

    const mealLearned = calibrateWithRichFeelFeedback({
      time: 13.5,
      rawObservedKss: 7.0,
      drainFeedback: 'normal',
      eventTag: 'post_meal_slump',
      currentParams: preset.params,
      currentUncertainty: preset.uncertainty,
      sleepBlocks: preset.sleepBlocks,
      modulators: preset.modulators,
      timestampLabel: 'D1 13:30',
      effortBlocks: preset.effortBlocks,
    });
    expect(mealLearned.params.personalProfile?.mealDipGain).toBeGreaterThan(1.1);

    const cafLearned = calibrateWithRichFeelFeedback({
      time: 23.0,
      rawObservedKss: 6.5,
      drainFeedback: 'heavier',
      eventTag: 'caffeine_insomnia',
      currentParams: mealLearned.params,
      currentUncertainty: mealLearned.uncertainty,
      sleepBlocks: preset.sleepBlocks,
      modulators: preset.modulators,
      timestampLabel: 'D1 23:00',
      effortBlocks: preset.effortBlocks,
    });
    expect(cafLearned.params.halfLife).toBeGreaterThan(mealLearned.params.halfLife);
    expect(cafLearned.params.personalProfile?.caffeineSleepSensitivity).toBeGreaterThan(1.1);

    const postMealSeries = computeAlertnessSeries(
      {
        ...preset.params,
        personalProfile: mealLearned.params.personalProfile,
      },
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      24,
      0.25
    );
    expect(postMealSeries.alertness01[lunchIdx]).toBeLessThan(baseSeries.alertness01[lunchIdx]);
  });

  it('learns subjective bias from Mini-PVT discrepancy and automatically compensates subsequent feel feedback', () => {
    const preset = createDefaultPreset();
    const biasRes = updateSubjectiveBiasFromPvt(
      preset.params,
      3.0,
      7.0,
      'D2 01:00'
    );
    expect(biasRes.nextBias).toBeGreaterThan(0.8);
    expect(biasRes.feedbackRecord.source).toBe('pvt');

    const adjusted = calibrateWithRichFeelFeedback({
      time: 24.0,
      rawObservedKss: 4.0,
      drainFeedback: 'normal',
      eventTag: 'none',
      currentParams: biasRes.nextParams,
      currentUncertainty: preset.uncertainty,
      sleepBlocks: preset.sleepBlocks,
      modulators: preset.modulators,
      timestampLabel: 'D2 00:00',
      effortBlocks: preset.effortBlocks,
    });
    expect(adjusted.appliedBiasCorrection).toBeCloseTo(biasRes.nextBias, 2);
    const lastKss = adjusted.uncertainty.kssCheckIns[adjusted.uncertainty.kssCheckIns.length - 1];
    expect(lastKss.observedKss).toBeCloseTo(4.0 + biasRes.nextBias, 1);
  });

  it('watch-free 14-day precipitation lowers MAE, shrinks bands, and builds natural-language product memory insights', () => {
    const preset = createDefaultPreset();
    const initBand = computeConfidenceBand(
      preset.params,
      preset.uncertainty,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const w0 = computeAverageBandWidth(initBand.low, initBand.high) / 2;
    const store0 = createInitialRhythmMemory(preset.params, preset.uncertainty, w0);

    const store14 = simulateWatchFreePrecipitation(
      store0,
      14,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks
    );
    expect(store14.usageMode).toBe('watch_free');
    expect(store14.totalDays).toBe(14);
    expect(store14.feedbackLogs.length).toBeGreaterThanOrEqual(4);
    expect(store14.accuracyHistory.length).toBeGreaterThan(2);
    const firstMae = store14.accuracyHistory[0].maeAlertness;
    const lastMae = store14.accuracyHistory[store14.accuracyHistory.length - 1].maeAlertness;
    expect(lastMae).toBeLessThan(firstMae);
    expect(store14.epochs[store14.epochs.length - 1].bandHalfWidth).toBeLessThan(w0);

    const insights = buildProductMemoryInsights(store14);
    expect(insights.length).toBeGreaterThanOrEqual(4);
    expect(insights.every((ins) => ins.adaptationAction.length > 5)).toBe(true);

    const prompt = buildActiveCheckInPrompt(store14, preset.modulators);
    expect(prompt.question.length).toBeGreaterThan(5);
    expect(prompt.quickOptions.length).toBeGreaterThanOrEqual(2);
  });
});
