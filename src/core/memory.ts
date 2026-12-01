import { clamp } from './physiology';

/**
 * FSRS-5/6 幂函数遗忘曲线:
 * R(t, S) = (1 + t / (9 * S))^(-1)
 */
export function fsrsRetrievability(elapsedDays: number, stabilityDays: number): number {
  const safeS = Math.max(0.04, stabilityDays);
  const safeT = Math.max(0, elapsedDays);
  return 1.0 / (1.0 + safeT / (9.0 * safeS));
}

export function computeEncodingEfficiency(alertness01: number): number {
  return clamp(0.2 + 0.8 / (1 + Math.exp(-8.5 * (alertness01 - 0.5))), 0.2, 1.0);
}

export function stepMemoryState(state: {
  stabilityDays: number;
  elapsedDays: number;
  alertness01: number;
  isSleeping: boolean;
  isReviewing: boolean;
  effectiveSleepQuality: number;
  forgettingRate?: number;
  dtHours: number;
}): {
  stabilityDays: number;
  elapsedDays: number;
  retrievability: number;
  encodingEfficiency: number;
} {
  let { stabilityDays, elapsedDays } = state;
  const fRate = clamp(state.forgettingRate ?? 1.0, 0.7, 1.4);
  const dtDays = (state.dtHours / 24.0) * fRate;
  const eta = computeEncodingEfficiency(state.alertness01);

  if (state.isReviewing) {
    const currentR = fsrsRetrievability(elapsedDays, stabilityDays);
    const spacingLeverage = 0.55 + 1.55 * Math.pow(Math.max(0.05, 1 - currentR), 0.68);
    const stabilityGain = 1.0 + 0.095 * Math.pow(eta, 1.25) * spacingLeverage * state.dtHours;
    stabilityDays = clamp(stabilityDays * stabilityGain, 0.06, 3.5);

    const targetR = clamp(0.66 + 0.29 * eta, 0.68, 0.96);
    const equivElapsed = 9.0 * stabilityDays * (1.0 / targetR - 1.0);
    const blend = clamp(0.55 * eta * state.dtHours * 2.2, 0.08, 0.85);
    if (elapsedDays > equivElapsed) {
      elapsedDays = elapsedDays + (equivElapsed - elapsedDays) * blend;
    }
  } else if (state.isSleeping) {
    const sleepPenalty = clamp(state.effectiveSleepQuality, 0.25, 1.15);
    elapsedDays += dtDays * (0.35 - 0.18 * sleepPenalty);
    const consolidationRate = 0.048 * sleepPenalty;
    stabilityDays = clamp(stabilityDays * (1 + consolidationRate * state.dtHours), 0.06, 3.5);
  } else {
    elapsedDays += dtDays * 1.15;
  }

  const retrievability = fsrsRetrievability(elapsedDays, stabilityDays);
  return {
    stabilityDays,
    elapsedDays,
    retrievability,
    encodingEfficiency: eta,
  };
}
