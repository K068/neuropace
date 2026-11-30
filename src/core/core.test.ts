import { describe, expect, it } from 'vitest';
import { runMonteCarloBenchmark } from './benchmark';
import {
  calibrateColdStart,
  calibrateFromWearable,
  calibrateWithKss,
} from './calibration';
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
  computeAlertnessSeries,
  computeAverageBandWidth,
  computeConfidenceBand,
} from './physiology';
import {
  createInitialRhythmMemory,
  parseRhythmMemoryJson,
  serializeRhythmMemory,
  simulateLongTermPrecipitation,
  simulateScheduleShiftDrift,
} from './rhythmMemory';
import { createDefaultPreset, optimizeDdlSchedule, runSimulation } from './simulator';

describe('NeuroPace Core Engine', () => {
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

  it('evaluates multi-modal modulators (nap inertia, light PRC, heavy meal, exercise, stress)', () => {
    const preset = createDefaultPreset();
    // 45min nap causes stronger sleep inertia immediately on wake than 20min power nap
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

    // Morning bright light advances phase (< 0); late blue light delays phase (> 0) and hurts sleep quality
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

    // Heavy meal dip at +1h vs exercise boost at +1h vs stress drain multiplier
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

    // Report heavier fatigue during an active effort block -> drainRate adapts upward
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

    // Higher drainRate lowers alertness at the end of a generic effort block
    const lowDrainSeries = computeAlertnessSeries(
      { ...stage3.params, drainRate: 0.7 },
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const highDrainSeries = computeAlertnessSeries(
      { ...stage3.params, drainRate: 1.4 },
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      72,
      0.5
    );
    const idxAfterEffort = Math.round(26.5 / 0.5);
    expect(highDrainSeries.alertness01[idxAfterEffort]).toBeLessThan(
      lowDrainSeries.alertness01[idxAfterEffort]
    );
  });

  it('incremental long-term rhythm memory precipitates over +7d and +30d and round-trips JSON', () => {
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

    const store30 = simulateLongTermPrecipitation(
      store7,
      30,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      20261201
    );
    expect(store30.totalDays).toBe(37);
    expect(store30.maturityScore).toBeGreaterThan(store7.maturityScore);
    expect(store30.uncertainty.sigmaPhi).toBeLessThan(store0.uncertainty.sigmaPhi);

    const json = serializeRhythmMemory(store30);
    const parsed = parseRhythmMemoryJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed?.totalDays).toBe(37);
    expect(parsed?.epochs.length).toBe(store30.epochs.length);
  });

  it('tracks sudden schedule shift drift significantly closer than static averaging', () => {
    const preset = createDefaultPreset();
    const store0 = createInitialRhythmMemory(preset.params, preset.uncertainty, 15.6);
    const { store: shiftedStore, driftComparison } = simulateScheduleShiftDrift(
      store0,
      preset.sleepBlocks,
      preset.modulators,
      preset.effortBlocks,
      -1.5,
      14,
      20261205
    );
    const last = driftComparison[driftComparison.length - 1];
    expect(driftComparison.length).toBe(15);
    expect(Math.abs(last.adaptivePhi - last.truePhi)).toBeLessThan(
      Math.abs(last.staticAvgPhi - last.truePhi)
    );
    expect(shiftedStore.params.phi).toBeLessThan(store0.params.phi);
  });

  it('parses Apple Health export.zip via streaming unzip alongside XML/CSV/JSON', async () => {
    const zipBytes = generateSampleAppleHealthZip();
    const zipRecords = await parseAppleHealthZipBytes(zipBytes);
    expect(zipRecords.length).toBe(3);
    expect(zipRecords[0].source).toBe('Apple Health');
    expect(zipRecords[0].deepRatio).toBeGreaterThan(0.1);

    const xml = generateSampleAppleHealthXml();
    const splitIdx = xml.indexOf('HKCategoryValueSleepAnalysisAsleepDeep') + 10;
    const records = parseAppleHealthXmlChunks([xml.slice(0, splitIdx), xml.slice(splitIdx)]);
    expect(records.length).toBe(3);
    expect(records[0].source).toBe('Apple Health');
    expect(records[0].deepRatio).toBeGreaterThan(0.1);

    const csv = [
      'date,bedTime,wakeTime,durationHours,deepRatio,remRatio',
      '2026-11-28,01:30,07:30,6.0,0.20,0.22',
      '2026-11-29,01:00,07:30,6.5,0.21,0.20',
    ].join('\n');
    const csvRecords = parseSleepCsvText(csv);
    expect(csvRecords.length).toBe(2);
    expect(csvRecords[0].durationHours).toBeCloseTo(6.0, 1);

    const jsonRecords = parseSleepJsonText(
      JSON.stringify([{ date: '2026-11-29', bedHour: 23.5, wakeHour: 7.0, deepRatio: 0.24, remRatio: 0.22 }])
    );
    expect(jsonRecords.length).toBe(1);
    expect(jsonRecords[0].durationHours).toBeCloseTo(7.5, 1);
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
});
