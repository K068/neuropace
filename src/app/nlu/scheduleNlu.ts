import {
  type CognitiveLoadLevel,
  type ScheduleTaskItem,
  type StimulantDrinkKind,
  clamp,
  inferCognitiveLoadFromTitle,
} from '../../core';
import { formatClock, formatDayClock } from '../utils/timeFormat';

export interface ParsedScheduleTaskDraft {
  task: ScheduleTaskItem;
  missingSlots: Array<'time' | 'duration'>;
}

export interface ParsedNapIntent {
  id: string;
  startHour: number;
  durationMin: number;
  label: string;
}

export interface ParsedDrinkIntent {
  id: string;
  timeHour: number;
  kind: StimulantDrinkKind;
  mg: number;
  label: string;
}

export interface ParsedTaskMutation {
  id: string;
  action: 'reschedule' | 'delete';
  targetTaskId: string;
  targetTitle: string;
  newStartHour?: number;
  newDurationMin?: number;
}

export interface ScheduleNluResult {
  tasks: ParsedScheduleTaskDraft[];
  naps: ParsedNapIntent[];
  drinks: ParsedDrinkIntent[];
  mutations: ParsedTaskMutation[];
  assistantSummary: string;
  warnings: string[];
  needsClarification: boolean;
}

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  壹: 1,
  二: 2,
  两: 2,
  俩: 2,
  贰: 2,
  三: 3,
  叁: 3,
  四: 4,
  肆: 4,
  五: 5,
  伍: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

export function parseChineseNumberToken(token: string): number | null {
  const cleaned = token.trim();
  if (!cleaned) return null;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  if (cleaned in CN_DIGITS) {
    return CN_DIGITS[cleaned];
  }
  const tenMatch = cleaned.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/);
  if (tenMatch) {
    const tens = tenMatch[1] ? (CN_DIGITS[tenMatch[1]] ?? 1) : 1;
    const ones = tenMatch[2] ? (CN_DIGITS[tenMatch[2]] ?? 0) : 0;
    return tens * 10 + ones;
  }
  return null;
}

function resolvePeriodClock(rawHour: number, rawMin: number, periodHint: string): number {
  let hh = rawHour;
  if (/(下午|午后|傍晚|晚上|今晚|明晚|夜里|深夜)/.test(periodHint) && hh < 12) {
    hh += 12;
  } else if (/中午/.test(periodHint) && hh < 11) {
    hh += 12;
  } else if (/(凌晨|半夜)/.test(periodHint) && hh === 12) {
    hh = 0;
  }
  return Number(clamp(hh + rawMin / 60, 0, 23.9).toFixed(2));
}

function parseSingleClockExpression(
  seg: string,
  inheritedPeriod = ''
): { hour24: number; period: string; matchedText: string } | null {
  if (/早八/.test(seg)) return { hour24: 8.0, period: '早上', matchedText: '早八' };
  if (/早九/.test(seg)) return { hour24: 9.0, period: '早上', matchedText: '早九' };
  if (/早十/.test(seg)) return { hour24: 10.0, period: '早上', matchedText: '早十' };

  // "差10分八点" / "差一刻九点"
  const beforeClock = seg.match(
    /(早上|上午|中午|下午|傍晚|晚上|今晚|明晚)?\s*差(一刻|\d+|[一二两三四五六七八九十]+)(?:分钟?)?([零一二两三四五六七八九十]+|\d{1,2})点/
  );
  if (beforeClock) {
    const period = beforeClock[1] ?? inheritedPeriod;
    const minusMin =
      beforeClock[2] === '一刻' ? 15 : (parseChineseNumberToken(beforeClock[2]) ?? 10);
    const baseHr = parseChineseNumberToken(beforeClock[3]);
    if (baseHr !== null) {
      const target = resolvePeriodClock(baseHr, 0, period) - minusMin / 60;
      return {
        hour24: Number(clamp(target, 0, 23.9).toFixed(2)),
        period,
        matchedText: beforeClock[0],
      };
    }
  }

  // "14:30" / "9:05"
  const colonMatch = seg.match(
    /(凌晨|早上|早间|早晨|上午|中午|午后|下午|傍晚|晚上|今晚|明晚)?\s*(\d{1,2})[:：](\d{2})/
  );
  if (colonMatch) {
    const period = colonMatch[1] ?? inheritedPeriod;
    const h = Number(colonMatch[2]);
    const m = Number(colonMatch[3]);
    if (h >= 0 && h <= 23 && m >= 0 && m < 60) {
      return {
        hour24: resolvePeriodClock(h, m, period),
        period,
        matchedText: colonMatch[0],
      };
    }
  }

  // "下午三点一刻" / "两点半" / "9点15分" / "十点过十分"
  const chMatch = seg.match(
    /(凌晨|早上|早间|早晨|一早|上午|中午|午后|下午|傍晚|晚上|今晚|明晚)?\s*(\d{1,2}|[零一二两三四五六七八九十]+)\s*(?:点|时)\s*(半|三刻|一刻|过?\d{1,2}分?|过?[一二三四五]?十?[一二三四五六七八九]?分)?/
  );
  if (chMatch) {
    const period = chMatch[1] ?? inheritedPeriod;
    const h = parseChineseNumberToken(chMatch[2]);
    if (h !== null && h >= 0 && h <= 24) {
      let min = 0;
      const tail = (chMatch[3] ?? '').replace(/^过/, '').replace(/分$/, '');
      if (tail === '半') min = 30;
      else if (tail === '一刻') min = 15;
      else if (tail === '三刻') min = 45;
      else if (tail) {
        const parsedM = parseChineseNumberToken(tail);
        if (parsedM !== null && parsedM >= 0 && parsedM < 60) min = parsedM;
      }
      return {
        hour24: resolvePeriodClock(h % 24, min, period),
        period,
        matchedText: chMatch[0],
      };
    }
  }

  return null;
}

function parseTimeRangeExpression(
  seg: string
): { start24: number; end24: number; durationMin: number; matchedText: string } | null {
  const rangeMatch = seg.match(
    /((?:凌晨|早上|早间|早晨|上午|中午|午后|下午|傍晚|晚上|今晚|明晚)?\s*(?:\d{1,2}[:：]\d{2}|(?:\d{1,2}|[零一二两三四五六七八九十]+)\s*(?:点|时)\s*(?:半|三刻|一刻|\d{1,2}分?|[一二三四五]?十?[一二三四五六七八九]?分?)?))\s*(?:到|至|-|~|—)\s*((?:凌晨|早上|早间|早晨|上午|中午|午后|下午|傍晚|晚上|今晚|明晚)?\s*(?:\d{1,2}[:：]\d{2}|(?:\d{1,2}|[零一二两三四五六七八九十]+)\s*(?:点|时)\s*(?:半|三刻|一刻|\d{1,2}分?|[一二三四五]?十?[一二三四五六七八九]?分?)?))/
  );
  if (!rangeMatch) return null;

  const first = parseSingleClockExpression(rangeMatch[1]);
  if (!first) return null;
  const second = parseSingleClockExpression(rangeMatch[2], first.period);
  if (!second) return null;

  let diffHours = second.hour24 - first.hour24;
  if (diffHours <= 0) diffHours += 24;
  if (diffHours <= 0 || diffHours > 12) return null;

  return {
    start24: first.hour24,
    end24: second.hour24,
    durationMin: Math.round(clamp(diffHours * 60, 15, 480)),
    matchedText: rangeMatch[0],
  };
}

function parseDurationMinutes(
  seg: string,
  titleHint: string
): { durationMin: number; explicit: boolean; matchedText?: string } {
  // "一个半小时" / "两个半小时"
  const halfHrCombo = seg.match(/(\d+|[一二两俩三四五六七八九十]+)个半(?:小时|钟头)/);
  if (halfHrCombo) {
    const h = parseChineseNumberToken(halfHrCombo[1]);
    if (h !== null) {
      return {
        durationMin: Math.round(clamp((h + 0.5) * 60, 15, 480)),
        explicit: true,
        matchedText: halfHrCombo[0],
      };
    }
  }

  // "1小时30分" / "两小时二十分"
  const hrMinCombo = seg.match(
    /(\d+|[一二两俩三四五六七八九十]+)\s*(?:个?小时|钟头)\s*(\d+|[一二三四五]?十?[一二三四五六七八九]?)\s*分?/
  );
  if (hrMinCombo) {
    const h = parseChineseNumberToken(hrMinCombo[1]);
    const m = parseChineseNumberToken(hrMinCombo[2]);
    if (h !== null && m !== null) {
      return {
        durationMin: Math.round(clamp(h * 60 + m, 15, 480)),
        explicit: true,
        matchedText: hrMinCombo[0],
      };
    }
  }

  // "2小时" / "2.5h" / "俩小时"
  const hrOnly = seg.match(/(\d+(?:\.\d+)?|[一二两俩三四五六七八九十]+)\s*(?:个?小时|钟头|h\b)/i);
  if (hrOnly) {
    const h = parseChineseNumberToken(hrOnly[1]);
    if (h !== null) {
      return {
        durationMin: Math.round(clamp(h * 60, 15, 480)),
        explicit: true,
        matchedText: hrOnly[0],
      };
    }
  }

  // "一刻钟" / "三刻钟" / "半小时"
  if (/三刻钟?/.test(seg)) return { durationMin: 45, explicit: true, matchedText: '三刻钟' };
  if (/一刻钟?/.test(seg)) return { durationMin: 15, explicit: true, matchedText: '一刻钟' };
  const halfHr = seg.match(/半(?:个)?(?:小时|钟头)/);
  if (halfHr) return { durationMin: 30, explicit: true, matchedText: halfHr[0] };

  // "45分钟" / "三十分钟" / "20min" (注意不要把“半小时后/10分钟后”错当时长)
  const minMatch = seg.match(/(\d+|[一二三四五六七八九]?十?[一二三四五六七八九]?)\s*(?:分钟|min)(?!之?[后内])/i);
  if (minMatch && minMatch[1]) {
    const m = parseChineseNumberToken(minMatch[1]);
    if (m !== null && m >= 5) {
      return {
        durationMin: Math.round(clamp(m, 10, 480)),
        explicit: true,
        matchedText: minMatch[0],
      };
    }
  }

  // "两节课 / 连堂"
  if (/(两节|连堂|2节)/.test(seg)) {
    return { durationMin: 100, explicit: true, matchedText: '两节课' };
  }

  // 默认推断
  if (/小睡|午睡|眯|打盹/.test(titleHint)) return { durationMin: 20, explicit: false };
  if (/(会议|开会|例会|讨论|课程|高数|英语|专业课|课|考试|面试)/.test(titleHint)) {
    return { durationMin: 90, explicit: false };
  }
  return { durationMin: 60, explicit: false };
}

function resolveDayOffset(
  seg: string,
  anchorDateIso: string,
  inheritedOffset: number
): { dayOffset: number; explicitDay: boolean; warning?: string } {
  if (/后天/.test(seg)) return { dayOffset: 48, explicitDay: true };
  if (/(明天|明早|明晚|明午|次日)/.test(seg)) return { dayOffset: 24, explicitDay: true };
  if (/(今天|今早|今晚|今午)/.test(seg)) return { dayOffset: 0, explicitDay: true };

  // 星期几 / 周几 解析
  const wkMatch = seg.match(/(这|本|下)?\s*(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/);
  if (wkMatch) {
    const wdMap: Record<string, number> = {
      日: 0,
      天: 0,
      '7': 0,
      一: 1,
      '1': 1,
      二: 2,
      '2': 2,
      三: 3,
      '3': 3,
      四: 4,
      '4': 4,
      五: 5,
      '5': 5,
      六: 6,
      '6': 6,
    };
    const targetWd = wdMap[wkMatch[2]];
    if (targetWd !== undefined) {
      const parts = anchorDateIso.split('-').map(Number);
      const anchor =
        parts.length === 3 && !parts.some(Number.isNaN)
          ? new Date(parts[0], parts[1] - 1, parts[2])
          : new Date();
      const curWd = anchor.getDay();
      let deltaDays = (targetWd - curWd + 7) % 7;
      if (wkMatch[1] === '下' && deltaDays === 0) deltaDays = 7;
      else if (wkMatch[1] === '下' && targetWd <= curWd) deltaDays += 7;

      if (deltaDays <= 2) {
        return { dayOffset: deltaDays * 24, explicitDay: true };
      }
      return {
        dayOffset: 48,
        explicitDay: true,
        warning: `「${wkMatch[0]}」超出未来三天窗口，已暂存到后天`,
      };
    }
  }

  return { dayOffset: inheritedOffset, explicitDay: false };
}

function inferFuzzyHour(seg: string): { hour24: number; fuzzy: boolean } | null {
  if (/大清早|一大早|清晨|今早|明早|早上|早晨/.test(seg)) return { hour24: 8.5, fuzzy: true };
  if (/上午/.test(seg)) return { hour24: 9.5, fuzzy: true };
  if (/午饭后|午休后/.test(seg)) return { hour24: 13.0, fuzzy: true };
  if (/中午|午间/.test(seg)) return { hour24: 12.5, fuzzy: true };
  if (/下午|午后/.test(seg)) return { hour24: 14.5, fuzzy: true };
  if (/傍晚/.test(seg)) return { hour24: 17.5, fuzzy: true };
  if (/晚饭后/.test(seg)) return { hour24: 19.5, fuzzy: true };
  if (/晚上|今晚|明晚|夜里/.test(seg)) return { hour24: 20.0, fuzzy: true };
  if (/睡前/.test(seg)) return { hour24: 22.5, fuzzy: true };
  return null;
}

function detectFixedFlag(seg: string, title: string): boolean {
  if (/抽空|弹性|可调|灵活|随时|顺便|有空/.test(seg)) return false;
  if (/固定|锁定|准点|准时|必须|不能改|预约|门诊|挂号/.test(seg)) return true;
  if (/(?:开.*会|评审|答辩|汇报|面试|考试|上课|早八|早九|值班|约见)/.test(seg)) return true;
  return /(早八|早九|会议|开会|例会|评审会|研讨会|高数|课程|专业课|课|面试|答辩|汇报|考试|值班|约见)/.test(
    title
  );
}

function detectCognitiveLoad(seg: string, title: string): CognitiveLoadLevel {
  if (/费脑|高难|深度|攻坚|烧脑|重要|核心/.test(seg)) return 3;
  if (/轻松|简单|杂事|机械|整理|拿快递|买菜/.test(seg)) return 1;
  return inferCognitiveLoadFromTitle(title);
}

function findMatchingExistingTask(
  query: string,
  tasks: ScheduleTaskItem[]
): ScheduleTaskItem | null {
  if (tasks.length === 0) return null;
  const cleanQ = query.replace(/(固定|锁定|那个|那场|刚才的|原定的)/g, '').trim();
  if (!cleanQ) return null;

  let bestTask: ScheduleTaskItem | null = null;
  let bestScore = 0;

  for (const t of tasks) {
    const tName = t.title.replace(/（.*?）/g, '');
    if (cleanQ.includes(tName) || tName.includes(cleanQ)) {
      return t;
    }
    let overlap = 0;
    for (const ch of cleanQ) {
      if (ch.trim() && tName.includes(ch)) overlap += 1;
    }
    const score = overlap / Math.max(1, Math.min(cleanQ.length, tName.length));
    if (score > bestScore) {
      bestScore = score;
      bestTask = t;
    }
  }

  return bestScore >= 0.45 ? bestTask : null;
}

function cleanSegmentTitle(seg: string): string {
  let s = seg
    .replace(/^(另外|还要|并且|以及|然后|顺便|还有|得|需要|想|准备|计划|打算|去|要)+/g, '')
    .replace(
      /(?:这|本|下)?(?:周|星期|礼拜)[一二三四五六日天1-7]|今天|明天|后天|今晚|明晚|明早|今早|次日/g,
      ''
    )
    .replace(
      /(凌晨|早上|早间|早晨|一早|上午|中午|午后|午饭后|下午|傍晚|晚饭后|晚上|深夜|睡前)?\s*(?:\d{1,2}[:：]\d{2}|(?:\d{1,2}|[零一二两三四五六七八九十]+)\s*(?:点|时)\s*(?:半|三刻|一刻|\d{1,2}分?|[一二三四五]?十?[一二三四五六七八九]?分?)?)\s*(?:到|至|-|~|—)?/g,
      ''
    )
    .replace(/(\d+(?:\.\d+)?|[一二两俩三四五六七八九十]+)\s*(?:个半|个?小时|钟头|分钟|min|h)|半小时|一刻钟|三刻钟/gi, '')
    .replace(/(早八|早九|早十|固定|锁定|灵活|弹性|抽空|有节|有一节|有个|有一个|要做|要写|要开|需要完成|完成|搞定)/g, '')
    .replace(/(?:在|从|大约|大概|左右|之前|以前|截止|前完成|前交)/g, '')
    .replace(/^[，,、。\s]+|[，,、。\s]+$/g, '')
    .trim();

  if (s.length < 2) {
    s = seg.slice(0, 14).trim();
  }
  return s || '新日程';
}

function detectDrinkInSegment(seg: string): {
  kind: StimulantDrinkKind;
  mg: number;
  label: string;
} | null {
  if (/浓缩|espresso/i.test(seg)) return { kind: 'coffee', mg: 75, label: '单份浓缩' };
  if (/红牛|魔爪|乐虎|东鹏|功能饮料|能量饮料/.test(seg)) {
    return { kind: 'energy', mg: 160, label: '能量饮料' };
  }
  if (/美式|拿铁|摩卡|卡布奇诺|瑞幸|星巴克|冰咖|黑咖|咖啡/.test(seg)) {
    return { kind: 'coffee', mg: 120, label: '现磨咖啡' };
  }
  if (/浓茶|乌龙|铁观音|普洱|绿茶|红茶|抹茶/.test(seg)) {
    return { kind: 'strong_tea', mg: 65, label: '浓茶' };
  }
  if (/奶茶|霸王茶姬|喜茶|奈雪|轻乳茶/.test(seg)) {
    return { kind: 'milk_tea', mg: 85, label: '含茶奶茶' };
  }
  return null;
}

function resolveEffectiveDayOffset(
  dayOffset: number,
  explicitDay: boolean,
  candidateHour24: number | undefined,
  nowHour: number
): number {
  if (!explicitDay && dayOffset === 0 && candidateHour24 !== undefined) {
    const nowClock = ((nowHour % 24) + 24) % 24;
    if (candidateHour24 < nowClock - 0.25) {
      return 24;
    }
  }
  return dayOffset;
}

/**
 * 纯本地高拟真中文日程意图解析器（0 API 密钥、0 侧载模型、离线毫秒级响应）
 */
export function parseLocalScheduleUtterance(
  rawText: string,
  anchorDateIso: string,
  nowHour: number,
  existingTasks: ScheduleTaskItem[] = []
): ScheduleNluResult {
  const text = rawText.trim();
  if (!text) {
    return {
      tasks: [],
      naps: [],
      drinks: [],
      mutations: [],
      assistantSummary: '请告诉我你的安排，比如“明天上午9点半到11点开会”或“刚喝了一杯美式”。',
      warnings: [],
      needsClarification: false,
    };
  }

  const segments = text
    .split(/[，,。；;\n]+|(?:还要|另外|以及|然后|顺便)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const tasks: ParsedScheduleTaskDraft[] = [];
  const naps: ParsedNapIntent[] = [];
  const drinks: ParsedDrinkIntent[] = [];
  const mutations: ParsedTaskMutation[] = [];
  const warnings: string[] = [];

  let inheritedDayOffset = nowHour >= 24 ? 24 : 0;

  segments.forEach((seg, idx) => {
    const dayInfo = resolveDayOffset(seg, anchorDateIso, inheritedDayOffset);
    if (dayInfo.explicitDay) inheritedDayOffset = dayInfo.dayOffset;
    if (dayInfo.warning) warnings.push(dayInfo.warning);

    // 相对现在偏移："半小时后" / "两小时后" / "30分钟后" / "现在"
    let relStartHour: number | null = null;
    const relAfterMatch = seg.match(
      /(?:过|再过)?(\d+(?:\.\d+)?|[一二两半三四五六七八九十]+)\s*(个?小时|分钟|min)\s*(?:之?后)/i
    );
    if (relAfterMatch) {
      const n =
        relAfterMatch[1] === '半' ? 0.5 : (parseChineseNumberToken(relAfterMatch[1]) ?? 0);
      const hrs = /分|min/i.test(relAfterMatch[2]) ? n / 60 : n;
      relStartHour = Number(clamp(nowHour + hrs, 0, 71.5).toFixed(2));
    } else if (/现在|马上|立刻|刚才|刚刚/.test(seg)) {
      relStartHour = Number(clamp(nowHour, 0, 71.5).toFixed(2));
    }

    // 1. 识别删除已有日程意图
    if (/^(?:取消|删除|删掉|去掉|不去了|不用做)/.test(seg) || /取消(?:那个|刚才的)?/.test(seg)) {
      const matchedTask = findMatchingExistingTask(
        seg.replace(/取消|删除|删掉|去掉/g, ''),
        existingTasks
      );
      if (matchedTask) {
        mutations.push({
          id: `mut-${Date.now()}-${idx}`,
          action: 'delete',
          targetTaskId: matchedTask.id,
          targetTitle: matchedTask.title,
        });
        return;
      }
    }

    // 2. 识别改期/挪动已有日程意图（把XX改到/推迟/提前...）
    if (/把.+?(?:改到|调到|挪到|放到|改去|推迟|延后|往后|提前)/.test(seg) && existingTasks.length > 0) {
      const targetPart = seg.match(/把(.+?)(?:改到|调到|挪到|放到|改去|推迟|延后|往后|提前)/)?.[1] ?? '';
      const matchedTask = findMatchingExistingTask(targetPart, existingTasks);
      if (matchedTask) {
        const range = parseTimeRangeExpression(seg);
        const clock = parseSingleClockExpression(seg);
        let nextStart: number | undefined;
        let nextDur: number | undefined;

        if (range) {
          nextStart = clamp(dayInfo.dayOffset + range.start24, 0, 71.5);
          nextDur = range.durationMin;
        } else if (clock) {
          nextStart = clamp(dayInfo.dayOffset + clock.hour24, 0, 71.5);
        } else if (/(推迟|延后|往后)/.test(seg) && matchedTask.start_time !== undefined) {
          const shiftMin = parseDurationMinutes(seg, '').durationMin;
          nextStart = clamp(matchedTask.start_time + shiftMin / 60, 0, 71.5);
        } else if (/提前/.test(seg) && matchedTask.start_time !== undefined) {
          const shiftMin = parseDurationMinutes(seg, '').durationMin;
          nextStart = clamp(matchedTask.start_time - shiftMin / 60, 0, 71.5);
        }

        if (nextStart !== undefined) {
          mutations.push({
            id: `mut-${Date.now()}-${idx}`,
            action: 'reschedule',
            targetTaskId: matchedTask.id,
            targetTitle: matchedTask.title,
            newStartHour: Number(nextStart.toFixed(2)),
            newDurationMin: nextDur,
          });
          return;
        }
      }
    }

    // 3. 识别记录提神饮品意图
    const drinkMatch = detectDrinkInSegment(seg);
    if (
      drinkMatch &&
      /(喝了?|来杯|买杯|点杯|喝杯|喝过|干了|加杯|咖啡|美式|拿铁|浓茶|奶茶|红牛)/.test(seg)
    ) {
      const clock = parseSingleClockExpression(seg);
      const fuzzy = inferFuzzyHour(seg);
      const timeHour =
        relStartHour ??
        (clock ? dayInfo.dayOffset + clock.hour24 : fuzzy ? dayInfo.dayOffset + fuzzy.hour24 : nowHour);
      drinks.push({
        id: `drk-nl-${Date.now()}-${idx}`,
        timeHour: Number(clamp(timeHour, 0, 71.5).toFixed(2)),
        kind: drinkMatch.kind,
        mg: drinkMatch.mg,
        label: drinkMatch.label,
      });
      return;
    }

    // 4. 识别小睡意图
    if (/小睡|午睡|午休|眯一|打盹|打个盹/.test(seg)) {
      const range = parseTimeRangeExpression(seg);
      const clock = parseSingleClockExpression(seg);
      const fuzzy = inferFuzzyHour(seg);
      const durInfo = range
        ? { durationMin: range.durationMin, explicit: true }
        : parseDurationMinutes(seg, '小睡');
      const startHour =
        relStartHour ??
        (range
          ? dayInfo.dayOffset + range.start24
          : clock
            ? dayInfo.dayOffset + clock.hour24
            : fuzzy
              ? dayInfo.dayOffset + fuzzy.hour24
              : clamp(nowHour, 0, 71.5));

      naps.push({
        id: `nap-nl-${Date.now()}-${idx}`,
        startHour: Number(clamp(startHour, 0, 71.5).toFixed(2)),
        durationMin: durInfo.durationMin,
        label: `${durInfo.durationMin}分钟小睡`,
      });
      return;
    }

    // 5. 普通日程/待办解析 + 缺槽标记
    const title = cleanSegmentTitle(seg);
    const range = parseTimeRangeExpression(seg);
    const clock = range ? null : parseSingleClockExpression(seg);
    const fuzzy = range || clock ? null : inferFuzzyHour(seg);
    const durInfo = range
      ? { durationMin: range.durationMin, explicit: true }
      : parseDurationMinutes(seg, title);

    let startHour: number | undefined;
    const missingSlots: Array<'time' | 'duration'> = [];
    const candidateClock = range
      ? range.start24
      : clock
        ? clock.hour24
        : fuzzy
          ? fuzzy.hour24
          : /早八/.test(seg)
            ? 8.0
            : /早九/.test(seg)
              ? 9.0
              : /早十/.test(seg)
                ? 10.0
                : undefined;
    const effectiveDayOffset = resolveEffectiveDayOffset(
      dayInfo.dayOffset,
      dayInfo.explicitDay,
      relStartHour !== null ? undefined : candidateClock,
      nowHour
    );

    if (range) {
      startHour = Number(clamp(effectiveDayOffset + range.start24, 0, 71.5).toFixed(2));
    } else if (relStartHour !== null) {
      startHour = relStartHour;
    } else if (clock) {
      startHour = Number(clamp(effectiveDayOffset + clock.hour24, 0, 71.5).toFixed(2));
    } else if (fuzzy) {
      startHour = Number(clamp(effectiveDayOffset + fuzzy.hour24, 0, 71.5).toFixed(2));
      missingSlots.push('time');
    } else if (dayInfo.explicitDay) {
      startHour = Number(clamp(effectiveDayOffset + 9.5, 0, 71.5).toFixed(2));
      missingSlots.push('time');
    } else {
      startHour = Number(clamp(Math.round((nowHour + 1) * 2) / 2, 0, 71.5).toFixed(2));
      missingSlots.push('time');
    }

    if (!durInfo.explicit) {
      missingSlots.push('duration');
    }

    // 检测截止时间："xx点前 / xx点截止"
    let deadlineHour: number | undefined;
    if (/前(?:交|完成|做好|搞定)|截止|deadline/i.test(seg) && clock) {
      deadlineHour = Number(clamp(effectiveDayOffset + clock.hour24, 1, 72).toFixed(2));
    }

    const isFixed = detectFixedFlag(seg, title);
    const load = detectCognitiveLoad(seg, title);

    tasks.push({
      task: {
        id: `nl-${Date.now()}-${idx}`,
        title,
        is_fixed: isFixed,
        start_time: startHour,
        duration_min: durInfo.durationMin,
        cognitive_load: load,
        deadline_hour: deadlineHour,
        source: 'ai',
      },
      missingSlots,
    });
  });

  // 组装拟人化确认摘要
  const parts: string[] = [];
  if (tasks.length > 0) parts.push(`${tasks.length} 项日程`);
  if (naps.length > 0) parts.push(`${naps.length} 次小睡`);
  if (drinks.length > 0) parts.push(`${drinks.length} 杯提神饮品`);
  if (mutations.length > 0) parts.push(`${mutations.length} 项日程调整`);

  const hasMissing = tasks.some((t) => t.missingSlots.length > 0);
  let assistantSummary = '';
  if (parts.length === 0) {
    assistantSummary =
      '我还没完全抓住你的安排内容，你可以试着带上时间或事项名称，比如“明早9点开会1小时”。';
  } else if (hasMissing) {
    assistantSummary = `已帮你拆出 ${parts.join('、')}，其中标黄的部分还没提具体几点或多久，点一下标签就能顺手补全：`;
  } else {
    assistantSummary = `识别得很清楚：帮你整理好了 ${parts.join('、')}，确认无误点一下就写入日程：`;
  }

  return {
    tasks,
    naps,
    drinks,
    mutations,
    assistantSummary,
    warnings,
    needsClarification: hasMissing,
  };
}

export function formatMutationSummary(mut: ParsedTaskMutation): string {
  if (mut.action === 'delete') return `取消「${mut.targetTitle}」`;
  if (mut.newStartHour !== undefined) {
    return `将「${mut.targetTitle}」调至 ${formatDayClock(mut.newStartHour)}${
      mut.newDurationMin ? `（${mut.newDurationMin}分钟）` : ''
    }`;
  }
  return `更新「${mut.targetTitle}」(${formatClock(0)})`;
}
