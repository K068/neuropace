import type {
  CaffeineDose,
  ChronotypeParams,
  EnergyModulatorEvent,
  ModulatorKind,
} from './types';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface ModulatorEvaluation {
  caffeineMgL: number;
  isNapping: boolean;
  acuteDelta: number;
  phaseShiftHours: number;
  sleepQualityMult: number;
  drainMult: number;
}

export interface ModulatorCatalogItem {
  id: string;
  kind: ModulatorKind;
  label: string;
  shortLabel: string;
  icon: string;
  colorClass: string;
  defaultTime: number;
  mg?: number;
  caffeineType?: 'espresso' | 'americano' | 'energy';
  durationMin?: number;
  intensity?: number;
  effectHint: string;
}

export const MODULATOR_CATALOG: ModulatorCatalogItem[] = [
  {
    id: 'cat-espresso',
    kind: 'caffeine',
    label: '单份浓缩',
    shortLabel: '浓缩 75mg',
    icon: '☕',
    colorClass: 'amber',
    defaultTime: 13.5,
    mg: 75,
    caffeineType: 'espresso',
    effectHint: '精准低剂阻断腺苷',
  },
  {
    id: 'cat-americano',
    kind: 'caffeine',
    label: '冰美式',
    shortLabel: '美式 120mg',
    icon: '☕',
    colorClass: 'amber',
    defaultTime: 15.0,
    mg: 120,
    caffeineType: 'americano',
    effectHint: '中效提神 · 注意截断',
  },
  {
    id: 'cat-energy',
    kind: 'caffeine',
    label: '能量饮料',
    shortLabel: '能量 200mg',
    icon: '⚡',
    colorClass: 'amber',
    defaultTime: 22.5,
    mg: 200,
    caffeineType: 'energy',
    effectHint: '高剂强掩盖 · 易伤深睡',
  },
  {
    id: 'cat-nap',
    kind: 'nap',
    label: '20分钟小睡',
    shortLabel: '小睡 20m',
    icon: '😴',
    colorClass: 'indigo',
    defaultTime: 13.5,
    durationMin: 20,
    effectHint: '浅泄睡眠压 · 无明显惰性',
  },
  {
    id: 'cat-bright-light',
    kind: 'bright_light',
    label: '晨间强光照射',
    shortLabel: '晨间强光',
    icon: '☀️',
    colorClass: 'cyan',
    defaultTime: 8.0,
    durationMin: 45,
    intensity: 1.0,
    effectHint: '急性提神 + PRC相位前移',
  },
  {
    id: 'cat-blue-light',
    kind: 'blue_light',
    label: '深夜蓝光刷屏',
    shortLabel: '深夜蓝光',
    icon: '📱',
    colorClass: 'rose',
    defaultTime: 23.5,
    durationMin: 90,
    intensity: 1.0,
    effectHint: '相位后移 + 抑制褪黑素',
  },
  {
    id: 'cat-heavy-meal',
    kind: 'heavy_meal',
    label: '高碳水重餐',
    shortLabel: '高碳重餐',
    icon: '🍜',
    colorClass: 'orange',
    defaultTime: 12.5,
    intensity: 1.0,
    effectHint: '餐后血糖波动困倦谷',
  },
  {
    id: 'cat-exercise',
    kind: 'exercise',
    label: '有氧运动',
    shortLabel: '有氧运动',
    icon: '🏃',
    colorClass: 'emerald',
    defaultTime: 17.5,
    durationMin: 40,
    intensity: 1.0,
    effectHint: '多巴胺跃升 + 助深睡',
  },
  {
    id: 'cat-stress',
    kind: 'stress',
    label: '急性高压应激',
    shortLabel: '高压应激',
    icon: '🔥',
    colorClass: 'purple',
    defaultTime: 20.0,
    intensity: 1.0,
    effectHint: '先亢奋后皮质醇反跳耗竭',
  },
];

export function caffeineDosesToModulators(doses: CaffeineDose[]): EnergyModulatorEvent[] {
  return doses.map((d) => ({
    id: d.id,
    kind: 'caffeine' as const,
    time: d.time,
    label: d.label,
    mg: d.mg,
    caffeineType: d.type,
  }));
}

export function modulatorsToCaffeineDoses(events: EnergyModulatorEvent[]): CaffeineDose[] {
  return events
    .filter((e) => e.kind === 'caffeine')
    .map((e) => ({
      id: e.id,
      time: e.time,
      mg: e.mg ?? 100,
      label: e.label,
      type: e.caffeineType ?? 'americano',
    }));
}

/**
 * 在时刻 t 综合评估全部多维精力调节事件（药代、光照PRC、小睡惰性、餐后低谷、运动、应激）
 */
export function evaluateModulatorsAt(
  t: number,
  events: EnergyModulatorEvent[],
  params: ChronotypeParams
): ModulatorEvaluation {
  const ka = 1.8;
  const ke = Math.LN2 / Math.max(1.5, params.halfLife);
  const vd = Math.max(25, 0.6 * params.weightKg);

  let caffeineMgL = 0;
  let isNapping = false;
  let acuteDelta = 0;
  let phaseShiftHours = 0;
  let sleepQualityMult = 1.0;
  let drainMult = 1.0;

  const prof = params.personalProfile;
  const mealDipGain = prof?.mealDipGain ?? 1.0;
  const napEfficiencyGain = prof?.napEfficiencyGain ?? 1.0;
  const exerciseGain = prof?.exerciseGain ?? 1.0;
  const stressSensitivityGain = prof?.stressSensitivityGain ?? 1.0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const intensity = clampVal(ev.intensity ?? 1.0, 0.4, 1.6);

    if (ev.kind === 'caffeine') {
      if (t <= ev.time) continue;
      const dt = t - ev.time;
      const mg = ev.mg ?? 100;
      const denom = ka - ke;
      let plasma = 0;
      if (Math.abs(denom) < 1e-4) {
        plasma = (mg / vd) * ka * dt * Math.exp(-ke * dt);
      } else {
        plasma = (mg / vd) * (ka / denom) * (Math.exp(-ke * dt) - Math.exp(-ka * dt));
      }
      if (plasma > 0) caffeineMgL += plasma;
      continue;
    }

    if (ev.kind === 'nap') {
      const durH = clampVal((ev.durationMin ?? 20) / 60, 0.15, 2.5);
      if (t >= ev.time && t < ev.time + durH) {
        isNapping = true;
      } else if (t >= ev.time + durH) {
        const dtAfter = t - (ev.time + durH);
        const mins = ev.durationMin ?? 20;
        // 30-70分钟区间容易进入深睡后被强行唤醒，产生显著睡眠惰性
        if (mins > 25 && mins < 70) {
          acuteDelta -= (0.15 / napEfficiencyGain) * Math.exp(-dtAfter / 0.45);
        } else if (mins >= 70) {
          acuteDelta -= (0.045 / napEfficiencyGain) * Math.exp(-dtAfter / 0.25);
        } else {
          acuteDelta -= (0.03 / napEfficiencyGain) * Math.exp(-dtAfter / 0.2);
        }
        if (dtAfter >= 0.25 && dtAfter <= 3.0) {
          acuteDelta += 0.06 * (napEfficiencyGain - 1.0) * Math.exp(-(dtAfter - 0.25) / 1.8);
        }
      }
      continue;
    }

    if (ev.kind === 'bright_light') {
      const durH = clampVal((ev.durationMin ?? 45) / 60, 0.25, 2.0);
      if (t >= ev.time) {
        const dt = t - ev.time;
        if (dt <= durH) {
          acuteDelta += 0.095 * intensity;
        } else if (dt < 5.0) {
          acuteDelta += 0.095 * intensity * Math.exp(-(dt - durH) / 1.2);
        }

        // 光照 PRC 相位响应曲线: 最低谷 phi 后 0.5h..7h 受强光照射产生相位前移 (提前入睡/早醒)
        const h = ((ev.time % 24) + 24) % 24;
        const distAfterNadir = ((h - params.phi) % 24 + 24) % 24;
        if (distAfterNadir >= 0.5 && distAfterNadir <= 7.5 && t >= ev.time + 0.25) {
          const ramp = Math.min(1, dt / 1.0);
          phaseShiftHours -= 0.35 * intensity * ramp;
        }
      }
      continue;
    }

    if (ev.kind === 'blue_light') {
      const durH = clampVal((ev.durationMin ?? 90) / 60, 0.3, 3.0);
      if (t >= ev.time) {
        const dt = t - ev.time;
        if (dt <= durH) {
          acuteDelta += 0.055 * intensity;
        }
        // 夜间 (19:00 - 04:00 或谷值前 6h) 蓝光抑制褪黑素 -> 相位后移 + 损伤随后深睡
        const h = ((ev.time % 24) + 24) % 24;
        const isEveningNight = h >= 19 || h <= params.phi + 0.5;
        if (isEveningNight) {
          const ramp = Math.min(1, dt / 1.0);
          phaseShiftHours += 0.4 * intensity * ramp;
          if (dt <= 6.0) {
            sleepQualityMult *= 1 - 0.18 * intensity * Math.exp(-Math.max(0, dt - durH) / 2.6);
          }
        }
      }
      continue;
    }

    if (ev.kind === 'heavy_meal') {
      if (t >= ev.time && t - ev.time <= 4.5) {
        const dt = t - ev.time;
        // 餐后 1.0h 达峰的血糖-迷走神经困倦谷 (乘以个体 mealDipGain)
        const dip = 0.115 * intensity * mealDipGain * (dt / 1.0) * Math.exp(1 - dt / 1.0);
        acuteDelta -= dip;
      }
      continue;
    }

    if (ev.kind === 'exercise') {
      if (t >= ev.time) {
        const dt = t - ev.time;
        if (dt <= 5.0) {
          acuteDelta += 0.12 * intensity * exerciseGain * Math.exp(-dt / 1.8);
        }
        // 睡前 >2.5h 的有氧运动显著促进后续深睡；睡前 <2h 剧烈运动则略延迟入睡恢复
        if (dt >= 2.5 && dt <= 14.0) {
          sleepQualityMult *= 1 + 0.07 * intensity * exerciseGain;
        } else if (dt < 2.0) {
          sleepQualityMult *= 1 - 0.09 * intensity;
        }
      }
      continue;
    }

    if (ev.kind === 'stress') {
      if (t >= ev.time) {
        const dt = t - ev.time;
        if (dt <= 1.5) {
          acuteDelta += 0.085 * intensity * Math.exp(-dt / 1.0);
        } else if (dt <= 6.5) {
          acuteDelta -= 0.095 * intensity * stressSensitivityGain * Math.exp(-(dt - 1.5) / 2.1);
        }
        if (dt <= 4.0) {
          drainMult *= 1 + 0.25 * intensity * stressSensitivityGain;
        }
        if (dt <= 5.5) {
          sleepQualityMult *= 1 - 0.12 * intensity * stressSensitivityGain * Math.exp(-dt / 3.5);
        }
      }
    }
  }

  return {
    caffeineMgL,
    isNapping,
    acuteDelta: clampVal(acuteDelta, -0.32, 0.28),
    phaseShiftHours: clampVal(phaseShiftHours, -1.5, 1.5),
    sleepQualityMult: clampVal(sleepQualityMult, 0.55, 1.15),
    drainMult: clampVal(drainMult, 0.7, 1.8),
  };
}
