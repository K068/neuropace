import {
  type BehavioralAnchorKind,
  type ChronotypeParams,
  type ColdStartInput,
  type ParameterUncertainty,
  type SleepBlock,
  calibrateColdStart,
  circularDiffHours,
  clamp,
  wrap24,
} from '../../core';
import { formatClock } from '../utils/timeFormat';

export type OnboardingQuestionId =
  | 'busy_sleep'
  | 'free_day_shift'
  | 'peak_window'
  | 'drink_habit'
  | 'drink_sleep_impact'
  | 'afternoon_energy'
  | 'wake_feeling'
  | 'night_alertness'
  | 'nap_habit';

export type FreeDayShiftChoice = 'same' | 'mild_late' | 'big_late' | 'irregular';
export type PeakWindowChoice = 'early_morning' | 'late_morning' | 'afternoon' | 'night';
export type DrinkHabitChoice = 'none' | 'occasional' | 'daily_1_2' | 'daily_3_plus';
export type DrinkSleepImpactChoice = 'no_effect' | 'mild_delay' | 'strong_insomnia';
export type AfternoonEnergyChoice = 'steady' | 'mild_drowsy' | 'heavy_crash';
export type WakeFeelingChoice = 'natural_before_alarm' | 'normal_alarm' | 'hard_groggy';
export type NightAlertnessChoice = 'fast_asleep' | 'late_second_wind' | 'toss_and_turn';
export type NapHabitChoice = 'refreshed' | 'groggy' | 'no_nap';

export interface OnboardingAnswers {
  busySleep?: {
    bedHour: number;
    wakeHour: number;
  };
  freeDayShift?: FreeDayShiftChoice;
  peakWindow?: PeakWindowChoice;
  drinkHabit?: DrinkHabitChoice;
  drinkSleepImpact?: DrinkSleepImpactChoice;
  afternoonEnergy?: AfternoonEnergyChoice;
  wakeFeeling?: WakeFeelingChoice;
  nightAlertness?: NightAlertnessChoice;
  napHabit?: NapHabitChoice;
}

export type OnboardingOptionIconKey =
  | 'sun'
  | 'sunrise'
  | 'sunset'
  | 'moon'
  | 'coffee'
  | 'cup_water'
  | 'sparkles'
  | 'clock'
  | 'battery_full'
  | 'battery_mid'
  | 'battery_low'
  | 'bed'
  | 'shuffle';

export interface OnboardingOptionItem {
  value: string;
  label: string;
  desc: string;
  iconKey: OnboardingOptionIconKey;
}

export interface OnboardingQuestion {
  id: OnboardingQuestionId;
  categoryTag: string;
  title: string;
  subtitle: string;
  kind: 'sleep_range' | 'single_choice';
  options?: OnboardingOptionItem[];
}

export interface OnboardingEvaluation {
  fitPct: number;
  targetFitPct: number;
  answeredCount: number;
  isReadyToFinish: boolean;
  nextQuestion: OnboardingQuestion | null;
  statusHint: string;
  skippedReasons: string[];
}

export interface OnboardingCalibrationPayload {
  coldStartInput: ColdStartInput;
  sleepBlocks: SleepBlock[];
  enableStimulantPlugin: boolean;
  behavioralAnchors: Array<{ kind: BehavioralAnchorKind; hour: number }>;
  answeredCount: number;
  fitPct: number;
  summary: {
    rhythmTypeLabel: string;
    rhythmDesc: string;
    peakWindowText: string;
    suggestedBedText: string;
    sleepDurationText: string;
    drinkTipText: string;
  };
}

export const FIT_TARGET_PCT = 82;
export const DEFAULT_BUSY_SLEEP = { bedHour: 23.5, wakeHour: 7.5 };

export const BUSY_SLEEP_PRESETS = [
  { label: '早睡早起', timeText: '22:00 - 06:00', bedHour: 22.0, wakeHour: 6.0 },
  { label: '规律常见', timeText: '23:00 - 07:00', bedHour: 23.0, wakeHour: 7.0 },
  { label: '稍晚一点', timeText: '23:30 - 07:30', bedHour: 23.5, wakeHour: 7.5 },
  { label: '夜里偏晚', timeText: '01:00 - 08:30', bedHour: 25.0, wakeHour: 8.5 },
] as const;

export const ONBOARDING_QUESTION_BANK: Record<OnboardingQuestionId, OnboardingQuestion> = {
  busy_sleep: {
    id: 'busy_sleep',
    categoryTag: '日常作息',
    title: '平时有安排的日子，你大概几点睡、几点起？',
    subtitle: '不管是上班、上学、带娃还是居家安排，按你最常见的一天来选就好',
    kind: 'sleep_range',
  },
  free_day_shift: {
    id: 'free_day_shift',
    categoryTag: '休息日习惯',
    title: '到了不用赶时间的休息日，你的作息会怎么变？',
    subtitle: '看看平时和休息日的作息落差，能摸清你的生物钟到底偏早还是偏晚',
    kind: 'single_choice',
    options: [
      {
        value: 'same',
        label: '和平时差不多',
        desc: '照常睡、照常起，基本不会赖床或补觉',
        iconKey: 'clock',
      },
      {
        value: 'mild_late',
        label: '稍微多睡一两个小时',
        desc: '晚上稍微晚点睡，早上自然多歇一会儿',
        iconKey: 'sunrise',
      },
      {
        value: 'big_late',
        label: '经常熬得更晚、睡到快中午',
        desc: '平时攒下的困意，主要靠周末或假期补回来',
        iconKey: 'moon',
      },
      {
        value: 'irregular',
        label: '每天时间不太固定',
        desc: '轮班、出差或家里节奏变动大，没有固定点',
        iconKey: 'shuffle',
      },
    ],
  },
  peak_window: {
    id: 'peak_window',
    categoryTag: '清醒高峰',
    title: '如果有一件需要静下心动脑的事，一天里什么时候做最顺手？',
    subtitle: '每个人的黄金清醒段都不一样，没有标准答案，按真实感受选就行',
    kind: 'single_choice',
    options: [
      {
        value: 'early_morning',
        label: '一大早刚醒不久',
        desc: '清晨头脑最清楚，重要事情习惯先做完',
        iconKey: 'sunrise',
      },
      {
        value: 'late_morning',
        label: '上午到中午前',
        desc: '吃过早饭、活动开之后注意力最稳',
        iconKey: 'sun',
      },
      {
        value: 'afternoon',
        label: '下午到傍晚',
        desc: '越到下午越进入状态，傍晚办事也利索',
        iconKey: 'sunset',
      },
      {
        value: 'night',
        label: '晚上到夜深人静',
        desc: '周围安静下来后，思路和专注力反而更好',
        iconKey: 'moon',
      },
    ],
  },
  drink_habit: {
    id: 'drink_habit',
    categoryTag: '日常饮品',
    title: '平时有喝咖啡、浓茶或奶茶提神的习惯吗？',
    subtitle: '用来判断需不需要帮你开启饮品代谢提醒；如果不喝，下面相关问题会自动跳过',
    kind: 'single_choice',
    options: [
      {
        value: 'none',
        label: '基本不喝',
        desc: '平时主要喝白水、温茶水或不含提神成分的饮品',
        iconKey: 'cup_water',
      },
      {
        value: 'occasional',
        label: '偶尔喝一杯',
        desc: '一周两三次，或者特别犯困时才喝一口',
        iconKey: 'coffee',
      },
      {
        value: 'daily_1_2',
        label: '几乎每天 1～2 杯',
        desc: '已经成为每天顺手会来一杯的习惯',
        iconKey: 'coffee',
      },
      {
        value: 'daily_3_plus',
        label: '每天 3 杯或更多',
        desc: '喝得比较频繁，白天离不开咖啡或浓茶',
        iconKey: 'sparkles',
      },
    ],
  },
  drink_sleep_impact: {
    id: 'drink_sleep_impact',
    categoryTag: '饮品耐受度',
    title: '如果下午三四点以后喝了一杯茶、奶茶或咖啡，晚上躺下会怎样？',
    subtitle: '不同人的身体代谢速度差很多，这题能帮我算出你每天几点前喝最合适',
    kind: 'single_choice',
    options: [
      {
        value: 'no_effect',
        label: '基本不影响',
        desc: '到了点照样很快睡着，没什么明显反应',
        iconKey: 'battery_full',
      },
      {
        value: 'mild_delay',
        label: '会稍微晚睡一会儿',
        desc: '脑子有点清醒，会比平时晚半小时左右睡着',
        iconKey: 'battery_mid',
      },
      {
        value: 'strong_insomnia',
        label: '容易睡不着或心慌',
        desc: '躺下翻来覆去睡不踏实，甚至有点心跳加快',
        iconKey: 'battery_low',
      },
    ],
  },
  afternoon_energy: {
    id: 'afternoon_energy',
    categoryTag: '午后体感',
    title: '平时吃完午饭后的下午两三点，你的精神状态通常是？',
    subtitle: '因为前面发现你的作息波动稍明显，想再确认一下你白天的真实消耗速度',
    kind: 'single_choice',
    options: [
      {
        value: 'steady',
        label: '比较平稳',
        desc: '不午睡也能顺顺当当忙完一下午',
        iconKey: 'battery_full',
      },
      {
        value: 'mild_drowsy',
        label: '稍微有点发困',
        desc: '起来走动一下或闭眼歇几分钟就能缓过来',
        iconKey: 'battery_mid',
      },
      {
        value: 'heavy_crash',
        label: '经常眼皮打架犯困',
        desc: '下午明显容易走神乏力，很难集中注意力',
        iconKey: 'battery_low',
      },
    ],
  },
  wake_feeling: {
    id: 'wake_feeling',
    categoryTag: '晨起状态',
    title: '平时早上醒来那一刻，你通常是什么感觉？',
    subtitle: '晨起清醒度是判断生物钟与实际睡眠够不够用的重要参考',
    kind: 'single_choice',
    options: [
      {
        value: 'natural_before_alarm',
        label: '常常比闹钟早一步自然醒',
        desc: '睁眼后脑子比较清醒，不太需要赖床',
        iconKey: 'sunrise',
      },
      {
        value: 'normal_alarm',
        label: '响铃后很快就能清醒',
        desc: '洗把脸、活动几分钟就能正常进入一天',
        iconKey: 'sun',
      },
      {
        value: 'hard_groggy',
        label: '起不来，头半小时很昏沉',
        desc: '经常要按好几次闹钟才勉强挣扎起床',
        iconKey: 'bed',
      },
    ],
  },
  night_alertness: {
    id: 'night_alertness',
    categoryTag: '入睡感受',
    title: '晚上躺到床上准备睡觉时，你更接近哪种情况？',
    subtitle: '用于区分「单纯入睡慢」还是「身体节律本来就偏晚」',
    kind: 'single_choice',
    options: [
      {
        value: 'fast_asleep',
        label: '很快就能睡着',
        desc: '十来分钟左右就能安稳睡过去',
        iconKey: 'moon',
      },
      {
        value: 'late_second_wind',
        label: '越到深夜反而越清醒',
        desc: '傍晚还觉得累，一到晚上十一点后精神又来了',
        iconKey: 'sparkles',
      },
      {
        value: 'toss_and_turn',
        label: '常躺半小时以上还睡不着',
        desc: '人挺困，但容易翻来覆去睡不实',
        iconKey: 'bed',
      },
    ],
  },
  nap_habit: {
    id: 'nap_habit',
    categoryTag: '午休体验',
    title: '如果中午有机会眯 20 分钟左右，醒来后你的感受是？',
    subtitle: '决定后续疲惫时是否优先向你推荐短时小睡方案',
    kind: 'single_choice',
    options: [
      {
        value: 'refreshed',
        label: '明显回血、神清气爽',
        desc: '睡一小会儿，整个下午精神都会好很多',
        iconKey: 'sparkles',
      },
      {
        value: 'groggy',
        label: '容易越睡越懵',
        desc: '醒来半天缓不过神，头还有点沉重',
        iconKey: 'battery_low',
      },
      {
        value: 'no_nap',
        label: '平时很少午睡',
        desc: '白天不太习惯躺下，主要靠晚上睡足',
        iconKey: 'sun',
      },
    ],
  },
};

export function computeSleepDuration(bedHour: number, wakeHour: number): number {
  let diff = (wakeHour % 24) - (bedHour % 24);
  if (diff <= 0) diff += 24;
  return Number(clamp(diff, 2.0, 14.0).toFixed(1));
}

function getExpectedMidpointForPeak(choice: PeakWindowChoice): number {
  switch (choice) {
    case 'early_morning':
      return 2.5;
    case 'late_morning':
      return 3.5;
    case 'afternoon':
      return 4.4;
    case 'night':
      return 5.5;
  }
}

function computeBusyMidpoint(bedHour: number, wakeHour: number): number {
  const dur = computeSleepDuration(bedHour, wakeHour);
  return wrap24((bedHour % 24) + dur / 2);
}

/**
 * 根据已回答问题实时计算当前模型拟合准确度（0-96%），并动态决定是否达标停止或继续追问哪一题。
 */
export function evaluateOnboardingState(answers: OnboardingAnswers): OnboardingEvaluation {
  let fitScore = 12; // 初始通用基线
  let answeredCount = 0;
  const skippedReasons: string[] = [];

  let busyWorkDur = 7.5;
  let busyMidpoint = 3.5;
  let hasSchedulePeakMismatch = false;

  if (answers.busySleep) {
    answeredCount += 1;
    fitScore += 24;
    busyWorkDur = computeSleepDuration(answers.busySleep.bedHour, answers.busySleep.wakeHour);
    busyMidpoint = computeBusyMidpoint(answers.busySleep.bedHour, answers.busySleep.wakeHour);
  }

  if (answers.freeDayShift) {
    answeredCount += 1;
    if (answers.freeDayShift === 'same') fitScore += 20;
    else if (answers.freeDayShift === 'mild_late') fitScore += 18;
    else if (answers.freeDayShift === 'big_late') fitScore += 12;
    else fitScore += 10;
  }

  if (answers.peakWindow) {
    answeredCount += 1;
    const expectedMid = getExpectedMidpointForPeak(answers.peakWindow);
    const diff = Math.abs(circularDiffHours(busyMidpoint, expectedMid));
    if (diff <= 1.35) {
      fitScore += 17;
    } else {
      hasSchedulePeakMismatch = true;
      fitScore += 11;
    }
  }

  if (answers.drinkHabit) {
    answeredCount += 1;
    if (answers.drinkHabit === 'none') {
      fitScore += 16;
      skippedReasons.push('平时不喝提神饮品，已自动跳过饮品耐受度问题');
    } else {
      fitScore += 7;
    }
  }

  if (answers.drinkSleepImpact && answers.drinkHabit && answers.drinkHabit !== 'none') {
    answeredCount += 1;
    fitScore += 10;
  }

  if (answers.afternoonEnergy) {
    answeredCount += 1;
    fitScore += 11;
  }

  if (answers.wakeFeeling) {
    answeredCount += 1;
    fitScore += 10;
  }

  if (answers.nightAlertness) {
    answeredCount += 1;
    fitScore += 10;
  }

  if (answers.napHabit) {
    answeredCount += 1;
    fitScore += 9;
  }

  const fitPct = Math.min(96, Math.round(fitScore));

  const coreReady =
    Boolean(answers.busySleep) &&
    Boolean(answers.freeDayShift) &&
    Boolean(answers.peakWindow) &&
    Boolean(answers.drinkHabit) &&
    (answers.drinkHabit === 'none' || Boolean(answers.drinkSleepImpact));

  // 动态选择下一题
  let nextQuestionId: OnboardingQuestionId | null = null;
  if (!answers.busySleep) {
    nextQuestionId = 'busy_sleep';
  } else if (!answers.freeDayShift) {
    nextQuestionId = 'free_day_shift';
  } else if (!answers.peakWindow) {
    nextQuestionId = 'peak_window';
  } else if (!answers.drinkHabit) {
    nextQuestionId = 'drink_habit';
  } else if (answers.drinkHabit !== 'none' && !answers.drinkSleepImpact) {
    nextQuestionId = 'drink_sleep_impact';
  } else if (fitPct < FIT_TARGET_PCT) {
    // 依据作息落差与偏好一致性，挑选信息增益最高的补充题
    const needsFatigueProbe =
      answers.freeDayShift === 'big_late' ||
      answers.freeDayShift === 'irregular' ||
      busyWorkDur < 7.0;

    const candidateOrder: OnboardingQuestionId[] = needsFatigueProbe
      ? ['afternoon_energy', 'night_alertness', 'wake_feeling', 'nap_habit']
      : hasSchedulePeakMismatch
        ? ['wake_feeling', 'night_alertness', 'afternoon_energy', 'nap_habit']
        : ['afternoon_energy', 'wake_feeling', 'nap_habit', 'night_alertness'];

    for (const candidate of candidateOrder) {
      if (candidate === 'afternoon_energy' && !answers.afternoonEnergy) {
        nextQuestionId = candidate;
        break;
      }
      if (candidate === 'wake_feeling' && !answers.wakeFeeling) {
        nextQuestionId = candidate;
        break;
      }
      if (candidate === 'night_alertness' && !answers.nightAlertness) {
        nextQuestionId = candidate;
        break;
      }
      if (candidate === 'nap_habit' && !answers.napHabit) {
        nextQuestionId = candidate;
        break;
      }
    }
  }

  const isReadyToFinish = coreReady && (fitPct >= FIT_TARGET_PCT || nextQuestionId === null);

  let statusHint = '回答日常小问题，让我逐步认识你的作息规律';
  if (isReadyToFinish) {
    statusHint = `信息已足够完整（拟合度 ${fitPct}%），可以直接生成你的个人作息方案`;
  } else if (skippedReasons.length > 0 && answeredCount === 4 && !isReadyToFinish) {
    statusHint = '已跳过饮品细节，再补问 1 题就能达到 80% 以上';
  } else if (skippedReasons.length > 0) {
    statusHint = skippedReasons[0];
  } else if (nextQuestionId === 'afternoon_energy' || nextQuestionId === 'night_alertness') {
    statusHint = '发现平时和休息日作息有点不同，补充这题能帮你把预测调得更准';
  } else if (fitPct >= 65) {
    statusHint = '马上就了解得差不多了，再确认一两项日常体感即可达标';
  }

  return {
    fitPct,
    targetFitPct: FIT_TARGET_PCT,
    answeredCount,
    isReadyToFinish,
    nextQuestion: isReadyToFinish || !nextQuestionId ? null : ONBOARDING_QUESTION_BANK[nextQuestionId],
    statusHint,
    skippedReasons,
  };
}

/**
 * 将通俗问卷回答映射为底层生理引擎参数、初始三夜睡眠窗与行为校准锚点。
 */
export function buildOnboardingPayload(
  answers: OnboardingAnswers,
  baseParams: ChronotypeParams,
  baseUncertainty: ParameterUncertainty
): OnboardingCalibrationPayload {
  const evaluation = evaluateOnboardingState(answers);
  const rawBed = answers.busySleep?.bedHour ?? DEFAULT_BUSY_SLEEP.bedHour;
  const rawWake = answers.busySleep?.wakeHour ?? DEFAULT_BUSY_SLEEP.wakeHour;

  const workBedHour = Number(wrap24(rawBed).toFixed(2));
  const workWakeHour = Number(wrap24(rawWake).toFixed(2));
  const workDuration = computeSleepDuration(workBedHour, workWakeHour);

  // 推算休息日作息
  let freeBedOffset = 0;
  let freeWakeOffset = 0;
  switch (answers.freeDayShift) {
    case 'same':
      freeBedOffset = 0.25;
      freeWakeOffset = 0.35;
      break;
    case 'mild_late':
      freeBedOffset = 0.85;
      freeWakeOffset = 1.65;
      break;
    case 'big_late':
      freeBedOffset = 1.85;
      freeWakeOffset = 3.2;
      break;
    case 'irregular':
      freeBedOffset = 1.25;
      freeWakeOffset = 2.25;
      break;
    default:
      freeBedOffset = 0.75;
      freeWakeOffset = 1.25;
      break;
  }
  const freeBedHour = Number(wrap24(workBedHour + freeBedOffset).toFixed(2));
  const freeWakeHour = Number(wrap24(workWakeHour + freeWakeOffset).toFixed(2));

  // 推算晨型/夜型评分 (内部计算使用，绝不向前端暴露缩写名词)
  let rMeqScore = 14;
  if (answers.peakWindow === 'early_morning') rMeqScore = 21;
  else if (answers.peakWindow === 'late_morning') rMeqScore = 16;
  else if (answers.peakWindow === 'afternoon') rMeqScore = 11;
  else if (answers.peakWindow === 'night') rMeqScore = 6;

  if (answers.wakeFeeling === 'natural_before_alarm') rMeqScore += 2;
  else if (answers.wakeFeeling === 'hard_groggy') rMeqScore -= 2;
  if (answers.nightAlertness === 'late_second_wind') rMeqScore -= 2;
  rMeqScore = clamp(Math.round(rMeqScore), 4, 25);

  let dailyCups = 0;
  if (answers.drinkHabit === 'occasional') dailyCups = 1;
  else if (answers.drinkHabit === 'daily_1_2') dailyCups = 2;
  else if (answers.drinkHabit === 'daily_3_plus') dailyCups = 4;

  let afternoonDisturbance: 0 | 1 | 2 = 0;
  let jitterSensitivity: 0 | 1 | 2 = 0;
  if (dailyCups > 0) {
    if (answers.drinkSleepImpact === 'mild_delay') {
      afternoonDisturbance = 1;
      jitterSensitivity = 1;
    } else if (answers.drinkSleepImpact === 'strong_insomnia') {
      afternoonDisturbance = 2;
      jitterSensitivity = 2;
    }
  }

  const coldStartInput: ColdStartInput = {
    workBedHour,
    workWakeHour,
    freeBedHour,
    freeWakeHour,
    rMeqScore,
    dailyCups,
    afternoonDisturbance,
    jitterSensitivity,
  };

  // 构建 72 小时沙盒初始三夜睡眠窗（确保严格落在 [0, 72] 区间内）
  const bedAnchorToday = workBedHour < 12 ? workBedHour + 24 : workBedHour;
  const prevStart = Math.max(0, Number((bedAnchorToday - 24).toFixed(2)));
  const prevEndRaw = bedAnchorToday - 24 + workDuration;
  const prevEnd = Number(clamp(prevEndRaw, prevStart + 2, 15).toFixed(2));
  const n1End = Number(Math.min(47, bedAnchorToday + workDuration).toFixed(2));
  const n2Start = Number(Math.min(68, bedAnchorToday + 24).toFixed(2));
  const n2End = Number(Math.min(72, n2Start + workDuration).toFixed(2));

  const sleepBlocks: SleepBlock[] = [
    { id: 'slp-prev', start: prevStart, end: prevEnd, label: '昨晚睡眠恢复' },
    { id: 'slp-n1', start: Number(bedAnchorToday.toFixed(2)), end: n1End, label: '今晚睡眠窗' },
    { id: 'slp-n2', start: n2Start, end: n2End, label: '明晚睡眠窗' },
  ];

  // 收集补充行为校准锚点
  const behavioralAnchors: Array<{ kind: BehavioralAnchorKind; hour: number }> = [];
  if (answers.afternoonEnergy === 'heavy_crash') {
    behavioralAnchors.push({ kind: 'afternoon_focus_crash', hour: 14.5 });
  }
  if (answers.wakeFeeling === 'natural_before_alarm') {
    behavioralAnchors.push({ kind: 'woke_before_alarm', hour: workWakeHour });
  }
  if (answers.nightAlertness === 'late_second_wind') {
    behavioralAnchors.push({ kind: 'midnight_second_wind', hour: 23.5 });
  } else if (answers.nightAlertness === 'toss_and_turn') {
    behavioralAnchors.push({ kind: 'sleep_onset_over_30m', hour: workBedHour });
  }
  if (answers.napHabit === 'refreshed') {
    behavioralAnchors.push({ kind: 'nap_refreshed', hour: 13.5 });
  } else if (answers.napHabit === 'groggy') {
    behavioralAnchors.push({ kind: 'nap_groggy_over_20m', hour: 13.5 });
  }

  // 试算结果用于生成通俗易懂的个人节律画像卡
  const preview = calibrateColdStart(
    coldStartInput,
    baseParams,
    baseUncertainty,
    sleepBlocks,
    [],
    []
  );

  let rhythmTypeLabel = '规律均衡型';
  let rhythmDesc = '你的生物钟比较贴近大众自然昼夜节奏，白天精力分布相对平稳。';
  if (preview.msfScHour < 3.4) {
    rhythmTypeLabel = '早起活力型';
    rhythmDesc = '你习惯较早醒来，上午精力上升很快，把最费脑的事放在前半天会特别轻松。';
  } else if (preview.msfScHour > 4.9) {
    rhythmTypeLabel = '晚间专注型';
    rhythmDesc = '你的清醒高峰来得更晚一些，下午傍晚到夜间的专注度更好，早起不必勉强排满高难任务。';
  }

  const peakStart =
    answers.peakWindow === 'night'
      ? wrap24(preview.params.phi + 14.0)
      : wrap24(preview.params.phi + 5.5);
  const peakEnd = wrap24(peakStart + 3.0);
  const peakWindowText = `${formatClock(peakStart)} – ${formatClock(peakEnd)}`;
  const suggestedBedText = `${formatClock(workBedHour)} 左右`;
  const sleepDurationText = `约 ${workDuration.toFixed(1)} 小时`;

  const enableStimulantPlugin = answers.drinkHabit !== undefined && answers.drinkHabit !== 'none';
  const drinkTipText = enableStimulantPlugin
    ? answers.drinkSleepImpact === 'strong_insomnia'
      ? '已开启提神饮品追踪，并设为“偏敏感”，将更早提醒少喝'
      : '已为你开启提神饮品记录，随手记一杯即可预测何时不失眠'
    : '已按你的习惯默认关闭，不额外打扰（需要时可随时开启）';

  return {
    coldStartInput,
    sleepBlocks,
    enableStimulantPlugin,
    behavioralAnchors,
    answeredCount: evaluation.answeredCount,
    fitPct: evaluation.fitPct,
    summary: {
      rhythmTypeLabel,
      rhythmDesc,
      peakWindowText,
      suggestedBedText,
      sleepDurationText,
      drinkTipText,
    },
  };
}
