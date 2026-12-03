import type { BehavioralAnchorKind } from '../../core';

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
    hint: '帮你识别夜猫子相位偏移并修正全天精力曲线',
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

function parseChineseClockHour(text: string): number | undefined {
  const colonMatch = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (colonMatch) {
    const hh = Number(colonMatch[1]);
    const mm = Number(colonMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm < 60) {
      return Number((hh + mm / 60).toFixed(2));
    }
  }

  const cnMatch = text.match(/(凌晨|早上|早间|上午|中午|午后|下午|傍晚|晚上|深夜|半夜)?\s*(\d{1,2}|[零一二两三四五六七八九十]+)\s*点(半|(\d{1,2}|[零一二三四五]?十?[一二三四五六七八九]?)分?)?/);
  if (!cnMatch) return undefined;

  const period = cnMatch[1] ?? '';
  const hourToken = cnMatch[2];
  const minPart = cnMatch[3] ?? '';

  const cnNumMap: Record<string, number> = {
    零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
    六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12,
  };
  let hh = /^\d+$/.test(hourToken) ? Number(hourToken) : (cnNumMap[hourToken] ?? NaN);
  if (Number.isNaN(hh)) return undefined;

  if ((period === '下午' || period === '傍晚' || period === '晚上' || period === '深夜') && hh < 12) {
    hh += 12;
  } else if (period === '中午' && hh < 11) {
    hh += 12;
  } else if ((period === '凌晨' || period === '半夜') && hh === 12) {
    hh = 0;
  }

  let mm = 0;
  if (minPart === '半') {
    mm = 30;
  } else if (cnMatch[4] && /^\d+$/.test(cnMatch[4])) {
    mm = Number(cnMatch[4]);
  }
  return Number((Math.max(0, Math.min(23, hh)) + mm / 60).toFixed(2));
}

export function parseFeelingFeedbackText(
  rawText: string,
  fallbackHour: number
): ParsedFeelingResult {
  const text = rawText.trim();
  if (!text) {
    return {
      matchedAnchors: [],
      replySummary: '写一两句你现在或昨晚的状态，比如“下午3点特别困”或“昨晚躺了半小时没睡着”。',
      understood: false,
    };
  }

  const explicitHour = parseChineseClockHour(text);
  const matched: ParsedFeelingAnchor[] = [];
  const addUnique = (kind: BehavioralAnchorKind, label: string, defaultHr?: number) => {
    if (!matched.some((m) => m.kind === kind)) {
      matched.push({ kind, hour: explicitHour ?? defaultHr, label });
    }
  };

  // 1. 入睡困难 / 失眠
  if (/没睡着|睡不着|失眠|翻来覆去|躺.*久|入睡.*慢|睡意.*浅/.test(text)) {
    addUnique('sleep_onset_over_30m', '识别为「入睡耗时较长」', 23.5);
  }

  // 2. 深夜越熬越精神
  if (/半夜.*精神|深夜.*精神|越晚越|不想睡|睡不着.*精神|夜猫子|越熬越|半夜.*兴奋|凌晨.*清醒/.test(text)) {
    addUnique('midnight_second_wind', '识别为「夜间清醒亢奋」', 23.5);
  }

  // 3. 午睡发懵 vs 短睡回血
  if (/午睡|小睡|眯一|打盹/.test(text)) {
    if (/昏|懵|沉|晕|累|没缓|越睡越/.test(text)) {
      addUnique('nap_groggy_over_20m', '识别为「午睡后醒来发懵」', fallbackHour);
    } else if (/好|爽|恢复|回血|清醒|精神|有劲/.test(text)) {
      addUnique('nap_refreshed', '识别为「短睡后精力恢复」', fallbackHour);
    }
  }

  // 4. 下午犯困 / 精力骤降
  if (/下午.*困|午后.*困|眼皮|打架|断电|犯困|没精神|脑子.*不动|好累|疲惫|想睡|撑不住/.test(text)) {
    addUnique('afternoon_focus_crash', '识别为「午后/当前明显犯困」', explicitHour ?? fallbackHour);
  }

  // 5. 早晨自然醒
  if (/自然醒|闹钟.*前|没响就醒|一睁眼.*清醒|睡得.*踏实|精神很好|很清醒|状态.*好/.test(text)) {
    if (/醒|早|踏实/.test(text) || matched.length === 0) {
      addUnique('woke_before_alarm', '识别为「清醒与作息对齐良好」', explicitHour ?? 7.3);
    }
  }

  if (matched.length === 0) {
    return {
      matchedAnchors: [],
      replySummary:
        '我还没有准确抓到你的状态信号，可以换种说法试试，例如：“下午三点特别困”、“昨晚翻来覆去睡不着”或“小睡20分钟后很精神”。',
      understood: false,
    };
  }

  const labels = matched.map((m) => m.label).join('、');
  return {
    matchedAnchors: matched,
    replySummary: `${labels}，已同步写入个人节律模型并更新后续建议。`,
    understood: true,
  };
}
