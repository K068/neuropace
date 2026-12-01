import { clamp } from './physiology';

export interface PvtSummary {
  trials: number;
  meanRtMs: number;
  medianRtMs: number;
  lapses: number;
  objectiveAlertnessPct: number;
  equivalentKss: number;
}

export interface BlindSpotAlert {
  isBlindSpot: boolean;
  gap: number;
  subjectiveKss: number;
  objectiveKss: number;
  message: string;
}

/**
 * 15 秒微版 PVT（精神运动警觉测试）客观指标换算
 * Lapses 定义为反应时 > 500 ms；正常清醒均值约 230-275 ms
 */
export function evaluatePvtTrials(rtMsList: number[]): PvtSummary {
  const valid = rtMsList
    .map((x) => clamp(x, 140, 1500))
    .filter((x) => Number.isFinite(x));

  if (valid.length === 0) {
    return {
      trials: 0,
      meanRtMs: 260,
      medianRtMs: 255,
      lapses: 0,
      objectiveAlertnessPct: 82,
      equivalentKss: 2.5,
    };
  }

  const sum = valid.reduce((a, b) => a + b, 0);
  const meanRtMs = sum / valid.length;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianRtMs =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const lapses = valid.filter((x) => x > 500).length;

  const equivalentKss = clamp(1.0 + (meanRtMs - 220) / 36 + 0.8 * lapses, 1.0, 9.0);
  const objectiveAlertnessPct = clamp(((9.2 - equivalentKss) / 8.2) * 100, 5, 98);

  return {
    trials: valid.length,
    meanRtMs: Math.round(meanRtMs),
    medianRtMs: Math.round(medianRtMs),
    lapses,
    objectiveAlertnessPct: Number(objectiveAlertnessPct.toFixed(1)),
    equivalentKss: Number(equivalentKss.toFixed(1)),
  };
}

/**
 * 隐性疲劳盲区检测（Van Dongen 主观钝化效应）：
 * 慢性缺觉者常常主观觉得"还算清醒"（KSS 偏低），但客观 PVT 反应时已显著退化
 */
export function detectFatigueBlindSpot(
  subjectiveKss: number,
  objectiveKss: number
): BlindSpotAlert {
  const gap = Number((objectiveKss - subjectiveKss).toFixed(1));
  const isBlindSpot = gap >= 1.8;

  return {
    isBlindSpot,
    gap,
    subjectiveKss: Number(subjectiveKss.toFixed(1)),
    objectiveKss: Number(objectiveKss.toFixed(1)),
    message: isBlindSpot
      ? `检测到隐性疲劳盲区：主观 KSS=${subjectiveKss.toFixed(1)} 显著低估了客观反应衰退（PVT 等效 KSS=${objectiveKss.toFixed(1)}，差值 +${gap} 级），系统已上调慢性睡眠债与耗能警戒！`
      : `主客观体感一致：主观 KSS=${subjectiveKss.toFixed(1)}，客观 PVT 等效 KSS=${objectiveKss.toFixed(1)}（偏差 ${gap >= 0 ? '+' : ''}${gap}）。`,
  };
}

export const PVT_PRESET_ALERT = [242, 251, 238, 260, 249];
export const PVT_PRESET_BLINDSPOT = [368, 412, 389, 524, 395];
