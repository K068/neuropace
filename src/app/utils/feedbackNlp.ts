import type { BehavioralAnchorKind } from '../../core';
import {
  type DialogueEngineContext,
  respondToFeelingDialogue,
} from '../nlu/feelingDialogueEngine';

export interface FeedbackQuestionItem {
  id: string;
  kind: BehavioralAnchorKind;
  title: string;
  hint: string;
  defaultHour?: number;
}

export const FEEDBACK_QUESTION_BANK: FeedbackQuestionItem[] = [
  // 1. 入睡耗时 > 30 分钟
  {
    id: 'q-onset-1',
    kind: 'sleep_onset_over_30m',
    title: '昨晚躺下超过半小时没睡着',
    hint: '帮系统判断是不是晚间饮品或生物钟偏晚影响入睡',
    defaultHour: 23.5,
  },
  {
    id: 'q-onset-2',
    kind: 'sleep_onset_over_30m',
    title: '睡前脑子停不下来，翻来覆去很久才睡着',
    hint: '会调晚入睡提醒缓冲，并排查咖啡因残留时间',
    defaultHour: 23.75,
  },
  {
    id: 'q-onset-3',
    kind: 'sleep_onset_over_30m',
    title: '明明很困但躺床上还是久久睡不着',
    hint: '帮助校准你的夜间代谢速度和实际入睡难度',
    defaultHour: 23.5,
  },

  // 2. 下午突然犯困断电
  {
    id: 'q-crash-1',
    kind: 'afternoon_focus_crash',
    title: '下午突然犯困、精力掉得很快',
    hint: '会调高下午消耗估算，并优先为你预留午间小睡',
    defaultHour: 14.5,
  },
  {
    id: 'q-crash-2',
    kind: 'afternoon_focus_crash',
    title: '午饭后眼皮打架，看屏幕完全看不进去',
    hint: '会在午后时段提醒避开高难度工作，优先安排轻松杂事',
    defaultHour: 13.8,
  },
  {
    id: 'q-crash-3',
    kind: 'afternoon_focus_crash',
    title: '到下午三四点突然像断电一样没精神',
    hint: '会修正你的日常精力消耗速度并优化午后排程',
    defaultHour: 15.5,
  },

  // 3. 午睡醒来发懵 > 20 分钟
  {
    id: 'q-groggy-1',
    kind: 'nap_groggy_over_20m',
    title: '午睡醒来后头昏沉超过 20 分钟',
    hint: '下次会把小睡严格控制在 20 分钟内，避免越睡越累',
    defaultHour: 14.0,
  },
  {
    id: 'q-groggy-2',
    kind: 'nap_groggy_over_20m',
    title: '中午多睡了一会儿，结果下午反而更迷糊',
    hint: '说明你对长午睡比较敏感，系统将改为短时浅睡提醒',
    defaultHour: 14.5,
  },
  {
    id: 'q-groggy-3',
    kind: 'nap_groggy_over_20m',
    title: '刚才睡了一觉，醒来心慌头重缓不过来',
    hint: '下调长午睡收益并缩短推荐休息时长',
    defaultHour: 14.0,
  },

  // 4. 短时小睡回血明显
  {
    id: 'q-refresh-1',
    kind: 'nap_refreshed',
    title: '午休睡 20 分钟后精神明显变好',
    hint: '下次疲惫时，系统会更积极提醒你安排短时小睡',
    defaultHour: 13.7,
  },
  {
    id: 'q-refresh-2',
    kind: 'nap_refreshed',
    title: '刚才眯了一小会儿，现在脑子清爽很多',
    hint: '提升你的短睡恢复权重，遇到午后低谷优先推荐小睡',
    defaultHour: 14.0,
  },
  {
    id: 'q-refresh-3',
    kind: 'nap_refreshed',
    title: '短睡二十分钟后效率回来了一大半',
    hint: '系统会记住你的高效回血模式，以后优先给你留缝隙小睡',
    defaultHour: 13.5,
  },

  // 5. 闹钟响前自然醒
  {
    id: 'q-woke-1',
    kind: 'woke_before_alarm',
    title: '今早闹钟没响就自然醒了',
    hint: '说明作息和生物钟匹配得很好，帮你精准对齐作息节奏',
    defaultHour: 7.2,
  },
  {
    id: 'q-woke-2',
    kind: 'woke_before_alarm',
    title: '今天一睁眼就很清醒，没有赖床感',
    hint: '高可信度作息校准信号，会进一步收窄预测误差',
    defaultHour: 7.5,
  },
  {
    id: 'q-woke-3',
    kind: 'woke_before_alarm',
    title: '昨晚睡得很踏实，早上自己提前醒了',
    hint: '减轻累计缺觉估算，并微调明日精力高峰窗口',
    defaultHour: 7.3,
  },

  // 6. 深夜反而越来越精神
  {
    id: 'q-wind-1',
    kind: 'midnight_second_wind',
    title: '昨晚快到半夜反而越来越精神',
    hint: '说明你的清醒节律偏晚，建议入睡时间会跟着微调',
    defaultHour: 23.5,
  },
  {
    id: 'q-wind-2',
    kind: 'midnight_second_wind',
    title: '晚上十一点后突然不想睡，脑子特别活跃',
    hint: '校准你的夜间清醒维持区，避免过早强行躺床失眠',
    defaultHour: 23.25,
  },
  {
    id: 'q-wind-3',
    kind: 'midnight_second_wind',
    title: '白天犯困，结果到了凌晨精神得像白天',
    hint: '帮你识别是不是偏晚睡习惯，并调整全天精力预测',
    defaultHour: 24.0,
  },
];

export interface ParsedFeelingAnchor {
  kind: BehavioralAnchorKind;
  hour?: number;
  label: string;
}

export interface ParsedFeelingResult {
  matchedAnchors: ParsedFeelingAnchor[];
  replySummary: string;
  understood: boolean;
}

export function parseFeelingFeedbackText(
  rawText: string,
  fallbackHour: number,
  ctx?: Partial<DialogueEngineContext>
): ParsedFeelingResult {
  const fullCtx: DialogueEngineContext = {
    nowHour: fallbackHour,
    currentAlertness: ctx?.currentAlertness ?? 65,
    isSleeping: ctx?.isSleeping ?? false,
    lastSleepHours: ctx?.lastSleepHours ?? 7.5,
    chronicDebtPct: ctx?.chronicDebtPct ?? 0,
    latestBedHour: ctx?.latestBedHour ?? 23.5,
    recommendedSleepHours: ctx?.recommendedSleepHours ?? 7.5,
    canNapRecommended: ctx?.canNapRecommended ?? false,
    napMaxMin: ctx?.napMaxMin ?? 20,
    canDrinkAllowed: ctx?.canDrinkAllowed ?? true,
    drinkSleepImpactPct: ctx?.drinkSleepImpactPct ?? 0,
    stimulantCutoffHour: ctx?.stimulantCutoffHour,
    stimulantEnabled: ctx?.stimulantEnabled ?? false,
    recentDrinkCount: ctx?.recentDrinkCount ?? 0,
    nextTaskTitle: ctx?.nextTaskTitle,
    maturityScore: ctx?.maturityScore ?? 50,
  };
  const res = respondToFeelingDialogue(rawText, fullCtx);
  return {
    matchedAnchors: res.matchedAnchors,
    replySummary: res.replySummary,
    understood: res.understood,
  };
}
