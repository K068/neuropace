import {
  type SandboxOutputContract,
  type ScheduleTaskItem,
  type TacticalBriefingFacts,
  validateAiParsedTasksJson,
} from './contract';
import { inferCognitiveLoadFromTitle } from './ics';
import { clamp } from './physiology';
import type { RhythmMemoryStore } from './types';

export interface PromptPayload {
  system: string;
  user: string;
}

export type LlmTextCaller = (prompt: PromptPayload) => Promise<string>;

function formatHourClock(hour: number): string {
  const totalMin = Math.round(hour * 60);
  const normMin = ((totalMin % 1440) + 1440) % 1440;
  const hh = Math.floor(normMin / 60);
  const mm = normMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * 零 API 门槛核心功能：生成可一键复制粘贴给豆包 / DeepSeek / Claude 使用的今日生理简报
 */
export function formatCopyableBriefing(
  output: SandboxOutputContract,
  store: RhythmMemoryStore
): string {
  const f = output.briefingFacts;
  const lines: string[] = [
    `【NeuroPace 个人生理状态简报 · ${f.nowClock}】`,
    `- 当前脑力算力：${f.currentAlertnessPct}%（预测误差带 ±${f.bandHalfWidthPct}% | 个人记忆成熟度 ${store.maturityScore.toFixed(0)}%）`,
    `- 昼夜节律最低谷：${f.chronotypeClock} | 慢性睡眠债 L(0)：${store.params.chronicDebtL >= 0 ? '+' : ''}${(store.params.chronicDebtL * 100).toFixed(1)}%`,
    `- 今晚最晚入睡红线：${f.tonightLatestBedClock} 前（保障${f.targetTaskSummary}）`,
    `- 此刻即时判定（小睡）：${output.immediateDecision.canNapNow.reason}`,
  ];

  if (f.stimulantEnabled && f.stimulantCutoffClock) {
    lines.push(
      `- 提神饮品安全截止线：${f.stimulantCutoffClock} 前（个人咖啡半衰期 t₁/₂=${store.params.halfLife.toFixed(1)}h）`
    );
  }

  if (output.mismatchAlerts.length > 0) {
    const items = output.mismatchAlerts
      .slice(0, 2)
      .map((m) => `「${m.title}」(${formatHourClock(m.start_hour)}, 算力${m.avgAlertness}%)`)
      .join('；');
    lines.push(`- 待办错配排雷：${items}`);
  } else {
    lines.push('- 待办错配排雷：当前排程暂无明显高/低脑力错配风险');
  }

  if (output.napPatches.length > 0) {
    const np = output.napPatches[0];
    lines.push(
      `- 缝隙小睡补丁：建议 ${formatHourClock(np.start_hour)} 小睡 ${np.duration_min} 分钟（醒后 2h 回血 +${np.alertnessGainAfter2h}%）`
    );
  }

  lines.push(
    '请以上述 NeuroPace 确定性生理数据与时间红线为硬约束，为我规划接下来的具体行动节奏（不要更改已锁定时间和红线数字）。'
  );

  return lines.join('\n');
}

/**
 * 构造输入端 AI（高级输入法/翻译官）Prompt
 */
export function buildInputParserPrompt(
  userText: string,
  anchorDateIso: string,
  nowHour: number
): PromptPayload {
  return {
    system: [
      '你是 NeuroPace 的轻量日程结构化翻译官，只输出合法 JSON，不输出多余解释。',
      '请把用户的自然语言拆解为 {"tasks": [...]} 数组，每条含：',
      '- title: string (简短事项名称)',
      '- is_fixed: boolean (早八/课程/固定会议/考试/预约等不可随意挪动的事为 true，其余自由待办为 false)',
      '- start_time?: number (相对基准日 Day1 00:00 的小时数，范围 0-72；如明天早上8点为 32.0；自由未指定时间可省略)',
      '- duration_min: number (持续分钟数，15-480)',
      '- cognitive_load: 1 | 2 | 3 (1=事务杂活/整理，2=常规沟通/作业，3=高难深度思考/数学编程/考试)',
      '- deadline_hour?: number (如有明确截止时间则填相对 Day1 00:00 小时数)',
    ].join('\n'),
    user: `基准日期 Day1 = ${anchorDateIso}，当前时刻 = Day1 + ${nowHour.toFixed(2)}h (${formatHourClock(nowHour)})。\n用户输入：「${userText}」\n请严格返回 JSON 对象 {"tasks": [...]}。`,
  };
}

function parseChineseDurationMin(seg: string): number {
  const hrM = seg.match(/(\d+(?:\.\d+)?)\s*(?:个?小时|钟头|h\b)/i);
  if (hrM) return Math.round(clamp(Number(hrM[1]) * 60, 15, 480));
  const halfHr = /半小时/.test(seg);
  if (halfHr) return 30;
  const minM = seg.match(/(\d+)\s*(?:分钟|min)/i);
  if (minM) return Math.round(clamp(Number(minM[1]), 15, 480));
  if (/小睡/.test(seg)) return 20;
  if (/(会议|开会|讨论|高数|专业课|课)/.test(seg)) return 90;
  return 60;
}

const CN_HOUR_TOKENS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
  十三: 13,
  十四: 14,
  十五: 15,
  十六: 16,
  十七: 17,
  十八: 18,
  十九: 19,
  二十: 20,
  二十一: 21,
  二十二: 22,
  二十三: 23,
};

function parseHourToken(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  return CN_HOUR_TOKENS[token] ?? null;
}

function parseChineseClockHour(seg: string): number | undefined {
  if (/早八/.test(seg)) return 8.0;
  const colonM = seg.match(/(?:\b|[^\d])(\d{1,2}):(\d{2})(?:\b|[^\d])/);
  if (colonM) {
    let h = Number(colonM[1]);
    const m = Number(colonM[2]);
    if (/(下午|傍晚|晚上|今晚|明晚)/.test(seg) && h < 12) h += 12;
    return Number(clamp(h + m / 60, 0, 23.75).toFixed(2));
  }
  const chM = seg.match(
    /(凌晨|明早|今早|早上|早间|上午|中午|下午|傍晚|晚上|今晚|明晚)?\s*(\d{1,2}|二十[一二三]?|十[一二三四五六七八九]?|[零〇一二两三四五六七八九])\s*点\s*(半|一刻|三刻|(\d{1,2})\s*分?)?/
  );
  if (chM) {
    const prefix = chM[1] || '';
    const parsedH = parseHourToken(chM[2]);
    if (parsedH === null) return undefined;
    let h = parsedH;
    const tail = chM[3] || '';
    const m =
      tail === '半' ? 30 : tail === '一刻' ? 15 : tail === '三刻' ? 45 : chM[4] ? Number(chM[4]) : 0;
    if (/(下午|傍晚|晚上|今晚|明晚)/.test(prefix) && h < 12) h += 12;
    else if (/中午/.test(prefix) && h < 11) h += 12;
    return Number(clamp(h + m / 60, 0, 23.75).toFixed(2));
  }
  return undefined;
}

function cleanSegmentTitle(seg: string): string {
  let s = seg
    .replace(/^(另外|还要|并且|以及|然后|顺便|还有|得|需要|想|今天|明天|后天|今晚|明晚|明早|今早|凌晨|早上|上午|中午|下午|傍晚|晚上)+/g, '')
    .replace(/(早八|有节|有一节|有个|有一个|要做|要写|要开|需要完成|完成|搞定)/g, '')
    .replace(
      /(凌晨|明早|今早|早上|早间|上午|中午|下午|傍晚|晚上|今晚|明晚)?\s*(?:\d{1,2}:\d{2}|(?:\d{1,2}|[零〇一二两三四五六七八九十]+)\s*点(?:半|一刻|三刻|\d{1,2}分?)?)/g,
      ''
    )
    .replace(/\d+(?:\.\d+)?\s*(?:个?小时|分钟|min|h)|半小时/gi, '')
    .trim();
  if (!s) s = seg.slice(0, 12).trim();
  return s || '待办事项';
}

/**
 * 纯本地离线中文日程解析器：无网络/无 API Key 时兜底三明治输入层
 */
export function fallbackParseChineseSchedule(
  userText: string,
  nowHour = 9.0
): ScheduleTaskItem[] {
  const segments = userText
    .split(/[，,。；;\n]+|(?:还要|另外|以及|然后)/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);

  const items: ScheduleTaskItem[] = [];
  let lastDayOffset = nowHour >= 24 ? 24 : 0;
  const nowClock = ((nowHour % 24) + 24) % 24;

  segments.forEach((seg, idx) => {
    let dayOffset = lastDayOffset;
    let hasExplicitDay = false;
    if (/(后天)/.test(seg)) {
      dayOffset = 48;
      hasExplicitDay = true;
    } else if (/(明天|明早|明晚|次日)/.test(seg)) {
      dayOffset = 24;
      hasExplicitDay = true;
    } else if (/(今天|今日|今早|今晚)/.test(seg)) {
      dayOffset = 0;
      hasExplicitDay = true;
    }

    const clockHour = parseChineseClockHour(seg);
    if (!hasExplicitDay && dayOffset === 0 && clockHour !== undefined && clockHour < nowClock - 0.25) {
      dayOffset = 24;
    }
    lastDayOffset = dayOffset;

    const hasExplicitFixKeyword = /(早八|高数|微积分|物理课|英语课|专业课|开会|例会|会议|面试|考试|测验|小测|实验|答辩|课程|上课|讲座|汇报|答疑)/.test(
      seg
    );
    const startTime =
      clockHour !== undefined ? Number(clamp(dayOffset + clockHour, 0, 71.5).toFixed(2)) : undefined;
    const isFixed = startTime !== undefined && (hasExplicitFixKeyword || /锁定|固定/.test(seg));
    const durationMin = parseChineseDurationMin(seg);
    const title = cleanSegmentTitle(seg);
    const load = inferCognitiveLoadFromTitle(`${seg} ${title}`);

    items.push({
      id: `local-task-${Date.now()}-${idx}`,
      title,
      is_fixed: isFixed,
      start_time: startTime,
      duration_min: durationMin,
      cognitive_load: load,
      source: 'ai',
    });
  });

  return items;
}

function extractJsonPayload(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

/**
 * 三明治输入端总入口：优先调轻量模型 JSON 解析 + Schema 校验，失败或离线无缝降级到本地中文解析
 */
export async function parseScheduleFromNaturalLanguage(
  userText: string,
  anchorDateIso: string,
  nowHour: number,
  llmCaller?: LlmTextCaller
): Promise<{
  tasks: ScheduleTaskItem[];
  usedFallback: boolean;
  warnings: string[];
}> {
  if (llmCaller) {
    try {
      const prompt = buildInputParserPrompt(userText, anchorDateIso, nowHour);
      const rawReply = await llmCaller(prompt);
      const parsed = extractJsonPayload(rawReply);
      const validated = validateAiParsedTasksJson(parsed);
      if (validated.tasks.length > 0) {
        return {
          tasks: validated.tasks,
          usedFallback: false,
          warnings: validated.warnings,
        };
      }
    } catch {
      // fall back cleanly to local deterministic parser
    }
  }

  const localTasks = fallbackParseChineseSchedule(userText, nowHour);
  return {
    tasks: localTasks,
    usedFallback: true,
    warnings: llmCaller
      ? ['云端模型解析异常，已无缝启用离线中文解析']
      : [],
  };
}

/**
 * 构造输出端 AI（战术顾问）Prompt —— 严格禁止编造任何引擎 JSON 之外的时刻数字
 */
export function buildTacticalAdvisorPrompt(facts: TacticalBriefingFacts): PromptPayload {
  return {
    system: [
      '你是 NeuroPace 随身战术顾问，根据确定的生理计算事实给出 100 字以内的简明行动建议。',
      '【严格铁律】',
      '1. 所有提及的 HH:MM 时刻必须严格从 allowedClocks 白名单选取，严禁自己推算或编造未在白名单中的时间！',
      '2. 总字数不超过 100 字，口吻直接、务实、有同理心，重点告知“现在做什么 + 今晚何时睡 + 是否需要小睡/避坑”。',
    ].join('\n'),
    user: `确定性生理事实 JSON：\n${JSON.stringify(facts, null, 2)}`,
  };
}

/**
 * 输出端数字防幻觉护栏：校验文本中出现的所有 HH:MM 时刻是否全部出自引擎 allowedClocks
 */
export function verifyNoHallucinatedNumbers(
  text: string,
  facts: TacticalBriefingFacts
): { valid: boolean; offendingClocks: string[] } {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 180) {
    return { valid: false, offendingClocks: [] };
  }

  const normalizedAllowed = new Set(
    facts.allowedClocks.map((c) => {
      const [h, m] = c.split(':');
      return `${String(Number(h)).padStart(2, '0')}:${m}`;
    })
  );

  const offending: string[] = [];
  const re = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(trimmed)) !== null) {
    const norm = `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
    if (!normalizedAllowed.has(norm)) {
      offending.push(norm);
    }
  }

  return {
    valid: offending.length === 0,
    offendingClocks: offending,
  };
}

export function buildDeterministicTacticalBriefing(
  facts: TacticalBriefingFacts,
  store?: RhythmMemoryStore
): string {
  const parts: string[] = [
    `当前算力 ${facts.currentAlertnessPct}%（±${facts.bandHalfWidthPct}%）。`,
  ];
  if (facts.topMismatchSummary) {
    parts.push(`错配预警：${facts.topMismatchSummary}。`);
  }
  if (facts.topNapPatchSummary) {
    parts.push(`建议 ${facts.topNapPatchSummary}。`);
  }
  parts.push(`为保${facts.targetTaskSummary}，今晚最晚 ${facts.tonightLatestBedClock} 入睡`);
  if (facts.stimulantEnabled && facts.stimulantCutoffClock) {
    parts.push(`，提神饮品截断 ${facts.stimulantCutoffClock}`);
  }
  if (store && store.totalDays >= 3) {
    parts.push(`（基于${Math.round(store.totalDays)}天个体记忆）`);
  }
  return `${parts.join('')}。`.slice(0, 100);
}

/**
 * 三明治输出端总入口：优先调轻量模型生成人话，若触犯防幻觉数字校验或离线则秒级回退确定性模板
 */
export async function generateTacticalBriefing(
  output: SandboxOutputContract,
  store: RhythmMemoryStore,
  llmCaller?: LlmTextCaller
): Promise<{
  text: string;
  usedFallback: boolean;
  offendingClocks: string[];
}> {
  const facts = output.briefingFacts;
  if (llmCaller) {
    try {
      const reply = await llmCaller(buildTacticalAdvisorPrompt(facts));
      const check = verifyNoHallucinatedNumbers(reply, facts);
      if (check.valid) {
        return {
          text: reply.trim(),
          usedFallback: false,
          offendingClocks: [],
        };
      }
      return {
        text: buildDeterministicTacticalBriefing(facts, store),
        usedFallback: true,
        offendingClocks: check.offendingClocks,
      };
    } catch {
      // fall through cleanly
    }
  }

  return {
    text: buildDeterministicTacticalBriefing(facts, store),
    usedFallback: true,
    offendingClocks: [],
  };
}
