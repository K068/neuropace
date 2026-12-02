import type { SandboxInputContract } from './contract';
import {
  circularDiffHours,
  createDiagCov5,
  ekfUpdateScalar5,
  extractSigmas5,
  type Theta5,
  wrap24,
} from './ekf';
import {
  calibrateWithRichFeelFeedback,
  getPersonalProfile,
  kssToAlertnessPct,
} from './personalMemory';
import { clamp, computeAverageBandWidth, computeConfidenceBand } from './physiology';
import { applyIncrementalEpoch } from './rhythmMemory';
import { sandboxToModulators } from './scheduler';
import type {
  ChronotypeParams,
  ParameterUncertainty,
  PredictionFeedbackRecord,
  RhythmMemoryStore,
} from './types';

export type BehavioralAnchorKind =
  | 'sleep_onset_over_30m'
  | 'afternoon_focus_crash'
  | 'nap_groggy_over_20m'
  | 'nap_refreshed'
  | 'woke_before_alarm'
  | 'midnight_second_wind';

export interface BehavioralAnchorCatalogItem {
  kind: BehavioralAnchorKind;
  question: string;
  positiveLabel: string;
  targetDescription: string;
}

export const BEHAVIORAL_ANCHOR_CATALOG: BehavioralAnchorCatalogItem[] = [
  {
    kind: 'sleep_onset_over_30m',
    question: '昨晚躺下超过 30 分钟还没睡着？',
    positiveLabel: '是，翻来覆去睡不着',
    targetDescription: '自动分流判别：咖啡因残余代谢过慢 vs 内源节律谷值偏晚',
  },
  {
    kind: 'afternoon_focus_crash',
    question: '下午是否出现明显走神/眼皮打架的瞬间？',
    positiveLabel: '是，下午明显犯困断电',
    targetDescription: '同步修正慢性睡眠债 L(0)、耗能系数 κ_drain 与餐后困倦权重',
  },
  {
    kind: 'nap_groggy_over_20m',
    question: '小睡醒来发懵超过 20 分钟？',
    positiveLabel: '是，醒来昏沉迟钝',
    targetDescription: '下修个体小睡回血增益并强控小睡上限 ≤20m',
  },
  {
    kind: 'nap_refreshed',
    question: '午间短睡 20 分钟后是否明显回血？',
    positiveLabel: '是，下午精力明显恢复',
    targetDescription: '提升个体小睡恢复权重，调度优先采用科学小睡',
  },
  {
    kind: 'woke_before_alarm',
    question: '今早是否在闹钟响前自然清醒？',
    positiveLabel: '是，自然提前清醒',
    targetDescription: '高置信度去遮蔽相位 ψ 锚点，精确收敛生物钟并减轻慢债务',
  },
  {
    kind: 'midnight_second_wind',
    question: '昨晚临近午夜是否反而越来越清醒？',
    positiveLabel: '是，深夜越熬越精神',
    targetDescription: '校准晚睡维持区（Wake Maintenance Zone）相位后移与节律振幅',
  },
];

export interface BehavioralAnchorEvent {
  kind: BehavioralAnchorKind;
  /** 事件发生时刻（0-72h 相对 Day1 00:00，缺省按 anchor 默认时段推断） */
  hour?: number;
  note?: string;
}

export interface BehavioralCalibrationOutput {
  store: RhythmMemoryStore;
  feedbackRecord: PredictionFeedbackRecord;
  deltaSummary: string;
  explanation: string;
}

function formatClock(hour: number): string {
  const norm = wrap24(hour);
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function ensureCov5(unc: ParameterUncertainty): number[] {
  if (unc.cov5x5 && unc.cov5x5.length === 25) return unc.cov5x5.slice();
  return createDiagCov5([
    unc.sigmaPhi,
    unc.sigmaHalfLife,
    unc.sigmaTauD,
    unc.sigmaDrainRate ?? 0.28,
    unc.sigmaSensitivity,
  ]);
}

function buildUpdatedUnc(
  prevUnc: ParameterUncertainty,
  cov: number[],
  historyLabel: string,
  nextParams: ChronotypeParams,
  sandbox: SandboxInputContract
): { uncertainty: ParameterUncertainty; bandHalfWidth: number } {
  const mods = sandboxToModulators(sandbox);
  const sigs = extractSigmas5(cov);
  const nextU: ParameterUncertainty = {
    ...prevUnc,
    sigmaPhi: Number(Math.max(0.11, sigs[0]).toFixed(3)),
    sigmaHalfLife: Number(Math.max(0.16, sigs[1]).toFixed(3)),
    sigmaTauD: Number(Math.max(0.14, sigs[2]).toFixed(3)),
    sigmaDrainRate: Number(Math.max(0.05, sigs[3]).toFixed(3)),
    sigmaSensitivity: Number(Math.max(0.04, sigs[4]).toFixed(3)),
    cov5x5: cov,
    stage: Math.max(prevUnc.stage, 1) as 0 | 1 | 2 | 3,
    uncertaintyHistory: [...prevUnc.uncertaintyHistory],
  };

  const band = computeConfidenceBand(
    nextParams,
    nextU,
    sandbox.sleepBlocks,
    mods,
    [],
    72,
    0.5,
    0.45
  );
  const fullWidth = Number(computeAverageBandWidth(band.low, band.high).toFixed(1));
  nextU.uncertaintyHistory.push({ label: historyLabel, width: fullWidth });
  return { uncertainty: nextU, bandHalfWidth: fullWidth / 2 };
}

/**
 * 客观二元行为锚点校准器：用“非黑即白的真实生活事件”替代主观 1-10 打分，驱动 5×5 EKF 拟合
 */
export function calibrateFromBehavioralAnchor(
  event: BehavioralAnchorEvent,
  store: RhythmMemoryStore,
  sandbox: SandboxInputContract
): BehavioralCalibrationOutput {
  const curParams = store.params;
  const curUnc = store.uncertainty;
  const mods = sandboxToModulators(sandbox);
  const prof = getPersonalProfile(curParams);

  if (event.kind === 'sleep_onset_over_30m') {
    const bedTime = event.hour ?? 23.5;
    const recentDrink =
      sandbox.stimulantPlugin.enabled &&
      sandbox.stimulantPlugin.drinks.some(
        (d) => bedTime - d.time_hour >= 1.0 && bedTime - d.time_hour <= 11.0
      );

    if (recentDrink) {
      const rich = calibrateWithRichFeelFeedback({
        time: bedTime,
        rawObservedKss: 3.0,
        drainFeedback: 'normal',
        eventTag: 'caffeine_insomnia',
        currentParams: curParams,
        currentUncertainty: curUnc,
        sleepBlocks: sandbox.sleepBlocks,
        modulators: mods,
        timestampLabel: `入睡困难(${formatClock(bedTime)})`,
      });
      const band = computeConfidenceBand(
        rich.params,
        rich.uncertainty,
        sandbox.sleepBlocks,
        mods,
        [],
        72,
        0.5,
        0.45
      );
      const halfW = computeAverageBandWidth(band.low, band.high) / 2;
      const nextStore = applyIncrementalEpoch(store, {
        nextParams: rich.params,
        nextUncertainty: rich.uncertainty,
        source: 'event_feel',
        summary: '客观事实：服提神饮品后躺下>30m未睡着',
        daysElapsed: 1,
        bandHalfWidth: halfW,
        feedbackRecord: rich.feedbackRecord,
      });
      return {
        store: nextStore,
        feedbackRecord: rich.feedbackRecord,
        deltaSummary: `t₁/₂ ${curParams.halfLife.toFixed(1)}h → ${nextStore.params.halfLife.toFixed(1)}h`,
        explanation:
          '检测到睡前 11h 内摄入过含咖啡因饮品且入睡困难 >30m，判定为咖啡因长尾残余：已上修半衰期 t₁/₂ 与深睡侵蚀敏感度，并自动提前安全截断线。',
      };
    }

    // 无咖啡因干扰却入睡困难 -> 内源节律谷值 ψ 比预想更晚
    const cov0 = ensureCov5(curUnc);
    const theta0: Theta5 = [
      curParams.phi,
      curParams.halfLife,
      curParams.tauD,
      curParams.drainRate,
      curParams.sensitivity,
    ];
    const phiObs = wrap24(curParams.phi + 0.55);
    const upd = ekfUpdateScalar5(
      theta0,
      cov0,
      [1, 0, 0, 0, 0],
      circularDiffHours(phiObs, theta0[0]),
      0.42 ** 2,
      true
    );
    const nextPhi = Number(wrap24(upd.theta[0]).toFixed(2));
    const nextParams: ChronotypeParams = {
      ...curParams,
      phi: nextPhi,
      personalProfile: prof,
    };
    const { uncertainty: nextUnc, bandHalfWidth } = buildUpdatedUnc(
      curUnc,
      upd.cov,
      '入睡>30m',
      nextParams,
      sandbox
    );
    const fb: PredictionFeedbackRecord = {
      id: `fb-anchor-${Date.now()}`,
      timestamp: new Date().toISOString(),
      timeLabel: `躺下>30m未睡着 (${formatClock(bedTime)})`,
      source: 'event_feel',
      predictedAlertness: 32,
      observedAlertness: 58,
      absError: 26,
      learnedNote: `未饮咖啡仍入睡困难，内源相位 ψ 后移校准为 ${formatClock(nextPhi)}`,
    };
    const nextStore = applyIncrementalEpoch(store, {
      nextParams,
      nextUncertainty: nextUnc,
      source: 'sleep_self',
      summary: `客观事实：入睡>30m（无咖啡因）· ψ → ${formatClock(nextPhi)}`,
      daysElapsed: 1,
      bandHalfWidth,
      feedbackRecord: fb,
    });
    return {
      store: nextStore,
      feedbackRecord: fb,
      deltaSummary: `ψ ${formatClock(curParams.phi)} → ${formatClock(nextPhi)}`,
      explanation: `未喝咖啡依然翻来覆去超 30 分钟，说明你的褪黑素开启与节律最低谷比预想偏晚：已将内源相位 ψ 校准至 ${formatClock(nextPhi)}。`,
    };
  }

  if (event.kind === 'afternoon_focus_crash') {
    const t = event.hour ?? 14.5;
    const hasHeavyMeal = mods.some((m) => m.kind === 'heavy_meal' && Math.abs(t - m.time) <= 3.0);
    const rich = calibrateWithRichFeelFeedback({
      time: t,
      rawObservedKss: 7.4,
      drainFeedback: 'heavier',
      eventTag: hasHeavyMeal ? 'post_meal_slump' : 'none',
      currentParams: curParams,
      currentUncertainty: curUnc,
      sleepBlocks: sandbox.sleepBlocks,
      modulators: mods,
      timestampLabel: `下午断电瞬间 (${formatClock(t)})`,
    });
    const nextParams: ChronotypeParams = {
      ...rich.params,
      chronicDebtL: Number(clamp(rich.params.chronicDebtL + 0.025, -0.15, 0.45).toFixed(3)),
    };
    const band = computeConfidenceBand(
      nextParams,
      rich.uncertainty,
      sandbox.sleepBlocks,
      mods,
      [],
      72,
      0.5,
      0.45
    );
    const nextStore = applyIncrementalEpoch(store, {
      nextParams,
      nextUncertainty: rich.uncertainty,
      source: 'event_feel',
      summary: '客观事实：下午明显走神/眼皮打架',
      daysElapsed: 1,
      bandHalfWidth: computeAverageBandWidth(band.low, band.high) / 2,
      feedbackRecord: rich.feedbackRecord,
    });
    return {
      store: nextStore,
      feedbackRecord: rich.feedbackRecord,
      deltaSummary: `L(0) ${(curParams.chronicDebtL * 100).toFixed(1)}% → ${(nextParams.chronicDebtL * 100).toFixed(1)}% · κ=${nextParams.drainRate.toFixed(2)}`,
      explanation:
        '记录到下午明显专注断电事件：已上修个体慢性睡眠债基线 L(0) 与耗能斜率 κ_drain，后续会自动将午后该时段避开高脑力排期并优先推荐 20m 小睡。',
    };
  }

  if (event.kind === 'nap_groggy_over_20m' || event.kind === 'nap_refreshed') {
    const isRefreshed = event.kind === 'nap_refreshed';
    const t = event.hour ?? 14.0;
    const rich = calibrateWithRichFeelFeedback({
      time: t,
      rawObservedKss: isRefreshed ? 2.8 : 7.0,
      drainFeedback: isRefreshed ? 'lighter' : 'normal',
      eventTag: isRefreshed ? 'post_nap_refreshed' : 'post_nap_groggy',
      currentParams: curParams,
      currentUncertainty: curUnc,
      sleepBlocks: sandbox.sleepBlocks,
      modulators: mods,
      timestampLabel: isRefreshed ? '小睡后回血' : '小睡发懵>20m',
    });
    const band = computeConfidenceBand(
      rich.params,
      rich.uncertainty,
      sandbox.sleepBlocks,
      mods,
      [],
      72,
      0.5,
      0.45
    );
    const nextStore = applyIncrementalEpoch(store, {
      nextParams: rich.params,
      nextUncertainty: rich.uncertainty,
      source: 'event_feel',
      summary: isRefreshed ? '客观事实：20m小睡明显回血' : '客观事实：小睡醒来发懵>20m',
      daysElapsed: 1,
      bandHalfWidth: computeAverageBandWidth(band.low, band.high) / 2,
      feedbackRecord: rich.feedbackRecord,
    });
    return {
      store: nextStore,
      feedbackRecord: rich.feedbackRecord,
      deltaSummary: `小睡增益 ${(curParams.personalProfile?.napEfficiencyGain ?? 1.0).toFixed(2)}× → ${(nextStore.params.personalProfile?.napEfficiencyGain ?? 1.0).toFixed(2)}×`,
      explanation: isRefreshed
        ? '已记住你对短时小睡响应极佳，缝隙补丁策略将更积极推荐 20 分钟小睡。'
        : '捕捉到醒后超过 20 分钟的睡眠惰性发懵：已下修小睡效率增益，并提醒务必严控在 20 分钟以内唤醒。',
    };
  }

  if (event.kind === 'woke_before_alarm') {
    const wakeHour = event.hour ?? 7.0;
    const phiObs = wrap24(wakeHour - 3.6);
    const cov0 = ensureCov5(curUnc);
    const theta0: Theta5 = [
      curParams.phi,
      curParams.halfLife,
      curParams.tauD,
      curParams.drainRate,
      curParams.sensitivity,
    ];
    const upd = ekfUpdateScalar5(
      theta0,
      cov0,
      [1, 0, 0, 0, 0],
      circularDiffHours(phiObs, theta0[0]),
      0.3 ** 2,
      true
    );
    const nextPhi = Number(wrap24(upd.theta[0]).toFixed(2));
    const nextParams: ChronotypeParams = {
      ...curParams,
      phi: nextPhi,
      chronicDebtL: Number(clamp(curParams.chronicDebtL - 0.018, -0.15, 0.45).toFixed(3)),
      circadianAmplitude: Number(clamp(curParams.circadianAmplitude + 0.02, 0.45, 1.25).toFixed(2)),
      personalProfile: prof,
    };
    const { uncertainty: nextUnc, bandHalfWidth } = buildUpdatedUnc(
      curUnc,
      upd.cov,
      '自然提前醒',
      nextParams,
      sandbox
    );
    const fb: PredictionFeedbackRecord = {
      id: `fb-wake-${Date.now()}`,
      timestamp: new Date().toISOString(),
      timeLabel: `闹钟前自然醒 (${formatClock(wakeHour)})`,
      source: 'sleep_self',
      predictedAlertness: 74,
      observedAlertness: kssToAlertnessPct(2.4),
      absError: 6.8,
      learnedNote: `去遮蔽自然清醒锚定 ψ=${formatClock(nextPhi)}，慢性债缓释`,
    };
    const nextStore = applyIncrementalEpoch(store, {
      nextParams,
      nextUncertainty: nextUnc,
      source: 'sleep_self',
      summary: `客观事实：闹钟前自然清醒 · ψ → ${formatClock(nextPhi)}`,
      daysElapsed: 1,
      bandHalfWidth,
      feedbackRecord: fb,
    });
    return {
      store: nextStore,
      feedbackRecord: fb,
      deltaSummary: `ψ → ${formatClock(nextPhi)} · σ_ψ 收窄至 ±${nextUnc.sigmaPhi.toFixed(2)}h`,
      explanation: `闹钟响前自然清醒是最强的无遮蔽生物钟证据：已精准锁相至 ψ=${formatClock(nextPhi)}，同时缓释了慢性睡眠债。`,
    };
  }

  // midnight_second_wind
  const lateTime = event.hour ?? 23.8;
  const cov0 = ensureCov5(curUnc);
  const theta0: Theta5 = [
    curParams.phi,
    curParams.halfLife,
    curParams.tauD,
    curParams.drainRate,
    curParams.sensitivity,
  ];
  const upd = ekfUpdateScalar5(
    theta0,
    cov0,
    [1, 0, 0, 0, 0],
    circularDiffHours(wrap24(curParams.phi + 0.65), theta0[0]),
    0.45 ** 2,
    true
  );
  const nextPhi = Number(wrap24(upd.theta[0]).toFixed(2));
  const nextParams: ChronotypeParams = {
    ...curParams,
    phi: nextPhi,
    circadianAmplitude: Number(clamp(curParams.circadianAmplitude + 0.03, 0.45, 1.25).toFixed(2)),
    personalProfile: prof,
  };
  const { uncertainty: nextUnc, bandHalfWidth } = buildUpdatedUnc(
    curUnc,
    upd.cov,
    '午夜反清醒',
    nextParams,
    sandbox
  );
  const fb: PredictionFeedbackRecord = {
    id: `fb-wind-${Date.now()}`,
    timestamp: new Date().toISOString(),
    timeLabel: `深夜清醒维护区 (${formatClock(lateTime)})`,
    source: 'event_feel',
    predictedAlertness: 38,
    observedAlertness: 70,
    absError: 32,
    learnedNote: `夜间清醒维持区延后，节律谷值 ψ 后移至 ${formatClock(nextPhi)}`,
  };
  const nextStore = applyIncrementalEpoch(store, {
    nextParams,
    nextUncertainty: nextUnc,
    source: 'event_feel',
    summary: `客观事实：午夜反而精神 · ψ → ${formatClock(nextPhi)}`,
    daysElapsed: 1,
    bandHalfWidth,
    feedbackRecord: fb,
  });
  return {
    store: nextStore,
    feedbackRecord: fb,
    deltaSummary: `ψ ${formatClock(curParams.phi)} → ${formatClock(nextPhi)} · R_C=${nextParams.circadianAmplitude.toFixed(2)}`,
    explanation: `深夜出现反常“回光返照”式清醒，反映生物钟睡眠禁忌区（WMZ）延后：已校准相位至 ${formatClock(nextPhi)}，并修正明日睡醒峰窗。`,
  };
}
