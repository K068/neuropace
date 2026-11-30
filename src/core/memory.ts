import { clamp } from './physiology';

/**
 * FSRS-5/6 幂函数遗忘曲线:
 * R(t, S) = (1 + t / (9 * S))^(-1)
 * @param elapsedDays 距上次复习的等效天数
 * @param stabilityDays 记忆稳定性 S (天数)
 */
export function fsrsRetrievability(elapsedDays: number, stabilityDays: number): number {
  const safeS = Math.max(0.04, stabilityDays);
  const safeT = Math.max(0, elapsedDays);
  return 1.0 / (1.0 + safeT / (9.0 * safeS));
}

/**
 * 唯象耦合通道 1: 认知算力对复习编码效率 η(A) 的调制
 * 低算力熬夜 (A < 0.35) 时编码效率骤降至 ~0.24-0.35，代表无效内卷
 */
export function computeEncodingEfficiency(alertness01: number): number {
  return clamp(0.2 + 0.8 / (1 + Math.exp(-8.5 * (alertness01 - 0.5))), 0.2, 1.0);
}

/**
 * 在小步长 dtHours 下更新记忆状态 (FSRS + 生理双耦合)
 */
export function stepMemoryState(state: {
  stabilityDays: number;
  elapsedDays: number;
  alertness01: number;
  isSleeping: boolean;
  isReviewing: boolean;
  effectiveSleepQuality: number;
  dtHours: number;
}): {
  stabilityDays: number;
  elapsedDays: number;
  retrievability: number;
  encodingEfficiency: number;
} {
  let { stabilityDays, elapsedDays } = state;
  const dtDays = state.dtHours / 24.0;
  const eta = computeEncodingEfficiency(state.alertness01);

  if (state.isReviewing) {
    const currentR = fsrsRetrievability(elapsedDays, stabilityDays);
    // 间隔效应杠杆: 在记忆适度衰减时复习收益更高，但低算力熬夜大幅削弱实际编码增益
    const spacingLeverage = 0.55 + 1.55 * Math.pow(Math.max(0.05, 1 - currentR), 0.68);
    // 高算力复习提升记忆稳定性; 低算力硬扛复习 (eta ~ 0.28) 仅带来微弱增量
    const stabilityGain = 1.0 + 0.095 * Math.pow(eta, 1.25) * spacingLeverage * state.dtHours;
    stabilityDays = clamp(stabilityDays * stabilityGain, 0.06, 3.5);

    // 复习过程按编码效率逐步恢复可提取度 (而非瞬间满血)
    const targetR = clamp(0.66 + 0.29 * eta, 0.68, 0.96);
    const equivElapsed = 9.0 * stabilityDays * (1.0 / targetR - 1.0);
    const blend = clamp(0.55 * eta * state.dtHours * 2.2, 0.08, 0.85);
    if (elapsedDays > equivElapsed) {
      elapsedDays = elapsedDays + (equivElapsed - elapsedDays) * blend;
    }
  } else if (state.isSleeping) {
    // 唯象耦合通道 2: 夜间深睡/REM 记忆巩固，睡前咖啡因残留会损伤深睡巩固率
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
