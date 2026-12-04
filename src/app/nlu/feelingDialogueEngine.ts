import type { BehavioralAnchorKind } from '../../core';
import { formatClock } from '../utils/timeFormat';

export interface DialogueEngineContext {
  nowHour: number;
  currentAlertness: number;
  isSleeping: boolean;
  lastSleepHours: number;
  chronicDebtPct: number;
  latestBedHour: number;
  recommendedSleepHours: number;
  canNapRecommended: boolean;
  napMaxMin: number;
  canDrinkAllowed: boolean;
  drinkSleepImpactPct: number;
  stimulantCutoffHour?: number;
  stimulantEnabled: boolean;
  recentDrinkCount: number;
  nextTaskTitle?: string;
  maturityScore: number;
}

export type DialogueQuickActionKind =
  | 'quick_nap_20'
  | 'open_nap_editor'
  | 'open_sleep_editor'
  | 'open_stimulant'
  | 'open_oscilloscope';

export interface DialogueQuickAction {
  label: string;
  action: DialogueQuickActionKind;
}

export interface ParsedFeelingAnchor {
  kind: BehavioralAnchorKind;
  hour?: number;
  label: string;
  severity: 1 | 2 | 3;
}

export type SecondaryDialogueIntent =
  | 'status_query'
  | 'nap_query'
  | 'drink_query'
  | 'bedtime_query'
  | 'positive_steady'
  | 'stress_or_meal';

export interface FeelingDialogueResponse {
  matchedAnchors: ParsedFeelingAnchor[];
  secondaryIntent?: SecondaryDialogueIntent;
  severity: 1 | 2 | 3;
  replySummary: string;
  contextualFollowUp?: string;
  quickActions: DialogueQuickAction[];
  understood: boolean;
}

function parseClockFromFeeling(text: string): number | undefined {
  const colonMatch = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (colonMatch) {
    const hh = Number(colonMatch[1]);
    const mm = Number(colonMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm < 60) {
      return Number((hh + mm / 60).toFixed(2));
    }
  }

  const cnMatch = text.match(
    /(凌晨|早上|早间|上午|中午|午后|下午|傍晚|晚上|深夜|半夜)?\s*(\d{1,2}|[零一二两三四五六七八九十]+)\s*点(半|一刻|三刻|(\d{1,2}|[零一二三四五]?十?[一二三四五六七八九]?)分?)?/
  );
  if (!cnMatch) return undefined;

  const period = cnMatch[1] ?? '';
  const hourToken = cnMatch[2];
  const minPart = cnMatch[3] ?? '';

  const cnNumMap: Record<string, number> = {
    零: 0,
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
  };
  let hh = /^\d+$/.test(hourToken) ? Number(hourToken) : (cnNumMap[hourToken] ?? NaN);
  if (Number.isNaN(hh)) return undefined;

  if (/(下午|午后|傍晚|晚上|深夜)/.test(period) && hh < 12) hh += 12;
  else if (period === '中午' && hh < 11) hh += 12;
  else if (/(凌晨|半夜)/.test(period) && hh === 12) hh = 0;

  let mm = 0;
  if (minPart === '半') mm = 30;
  else if (minPart === '一刻') mm = 15;
  else if (minPart === '三刻') mm = 45;
  else if (cnMatch[4] && /^\d+$/.test(cnMatch[4])) mm = Number(cnMatch[4]);

  return Number((Math.max(0, Math.min(23, hh)) + mm / 60).toFixed(2));
}

function hasNegationBefore(clause: string, pattern: RegExp): boolean {
  const m = clause.match(pattern);
  if (!m || m.index === undefined) return false;
  const prefix = clause.slice(Math.max(0, m.index - 6), m.index);
  return /(不怎么|没怎么|并没|并不|不太|不算|谈不上|一点也不|一点都没|也没|没有|毫不|几乎不|不咋|不|没)/.test(
    prefix
  );
}

function detectSeverity(text: string): 1 | 2 | 3 {
  if (/特别|非常|极其|太|完全|撑不住|受不了|要命|爆|剧烈|死活|严重|完全不/.test(text)) return 3;
  if (/有点|有些|稍微|略微|一点点|轻微/.test(text)) return 1;
  return 2;
}

function splitAdversativeClauses(text: string): Array<{ text: string; isPostAdversative: boolean }> {
  const rawParts = text
    .split(/([，,。；;！!？?\n]+|但是|不过|可是|然而|反而|结果|却|只是)/)
    .filter(Boolean);

  const clauses: Array<{ text: string; isPostAdversative: boolean }> = [];
  let flagNextAdversative = false;
  for (const part of rawParts) {
    if (/^(?:但是|不过|可是|然而|反而|结果|却|只是)$/.test(part)) {
      flagNextAdversative = true;
      continue;
    }
    if (/^[，,。；;！!？?\s]+$/.test(part)) continue;
    clauses.push({ text: part.trim(), isPostAdversative: flagNextAdversative });
    flagNextAdversative = false;
  }
  return clauses;
}

function pickVariant(variants: string[], seedNumber: number): string {
  if (variants.length === 0) return '';
  return variants[Math.abs(Math.round(seedNumber)) % variants.length];
}

export function respondToFeelingDialogue(
  rawText: string,
  ctx: DialogueEngineContext
): FeelingDialogueResponse {
  const text = rawText.trim();
  const fallbackHour = ctx.nowHour;

  if (!text) {
    return {
      matchedAnchors: [],
      severity: 2,
      replySummary:
        '你可以跟我聊聊现在的状态（比如“下午三点特别困”），也可以直接问我“现在还能喝咖啡吗”或“今晚最晚几点睡”。',
      quickActions: [],
      understood: false,
    };
  }

  const explicitHour = parseClockFromFeeling(text);
  const overallSeverity = detectSeverity(text);
  const clauses = splitAdversativeClauses(text);
  const hasPostAdv = clauses.some((c) => c.isPostAdversative);

  const matchedMap = new Map<
    BehavioralAnchorKind,
    { anchor: ParsedFeelingAnchor; priority: number }
  >();

  const registerAnchor = (
    kind: BehavioralAnchorKind,
    label: string,
    defaultHr: number,
    isPostAdv: boolean,
    clauseText: string
  ) => {
    const priority = isPostAdv ? 2 : 1;
    const sev = detectSeverity(clauseText);
    const existing = matchedMap.get(kind);
    if (!existing || priority > existing.priority) {
      matchedMap.set(kind, {
        anchor: {
          kind,
          hour: explicitHour ?? defaultHr,
          label,
          severity: sev,
        },
        priority,
      });
    }
  };

  let detectedQueryIntent: SecondaryDialogueIntent | undefined;
  const fullHasNapContext = /午睡|小睡|眯一|打盹|午休/.test(text);

  for (const clause of clauses) {
    const c = clause.text;
    const isPost = clause.isPostAdversative;

    // 1. 入睡慢 / 翻来覆去睡不着
    if (/(?:没睡着|睡不着|失眠|翻来覆去|躺.*久|入睡.*慢|睡意.*浅|很难入睡)/.test(c)) {
      registerAnchor('sleep_onset_over_30m', '入睡耗时偏长', 23.5, isPost, c);
    }

    // 2. 深夜越熬越精神
    if (
      /(?:半夜|深夜|凌晨|十一点|11点|12点|晚上).*(?:精神|清醒|亢奋|不想睡|睡不着|活跃)|越熬越|越晚越(?:精神|清醒)|夜猫子/.test(
        c
      )
    ) {
      registerAnchor('midnight_second_wind', '夜间偏晚依然很清醒', 23.5, isPost, c);
    }

    // 3. 午睡体会（支持转折："小睡了20分钟但是醒来头晕"）
    if (fullHasNapContext && /(昏|懵|沉|晕|累|没缓|越睡越|头痛|难受|迷糊)/.test(c)) {
      if (!hasNegationBefore(c, /(昏|懵|沉|晕|累|迷糊)/)) {
        registerAnchor('nap_groggy_over_20m', '小睡后醒来发懵', fallbackHour, isPost, c);
      } else {
        registerAnchor('nap_refreshed', '小睡后恢复良好', fallbackHour, isPost, c);
      }
    } else if (fullHasNapContext && /(好|爽|恢复|回血|清醒|精神|有劲|轻松|有用)/.test(c)) {
      if (!hasNegationBefore(c, /(好|爽|恢复|回血|清醒|精神|有劲|轻松)/)) {
        registerAnchor('nap_refreshed', '短睡后精力回血明显', fallbackHour, isPost, c);
      }
    }

    // 4. 犯困 / 走神 / 掉电（严格处理否定词：如 "下午没犯困" 不误触发）
    const fatiguePattern = /(犯困|好困|很困|特别困|有点困|眼皮|打架|断电|没精神|脑子.*不动|好累|好疲惫|很疲惫|昏昏欲睡|想睡|撑不住|提不起劲|犯迷糊)/;
    if (fatiguePattern.test(c) && !fullHasNapContext) {
      if (hasNegationBefore(c, fatiguePattern)) {
        detectedQueryIntent = 'positive_steady';
      } else {
        registerAnchor(
          'afternoon_focus_crash',
          '明显犯困走神',
          explicitHour ?? fallbackHour,
          isPost,
          c
        );
      }
    }

    // 5. 早晨自然醒 / 清醒
    if (/(自然醒|闹钟.*前|没响就醒|一睁眼.*清醒|睡得.*踏实)/.test(c)) {
      if (!hasNegationBefore(c, /(自然醒|清醒|踏实)/)) {
        registerAnchor('woke_before_alarm', '自然清醒对齐良好', explicitHour ?? 7.3, isPost, c);
      }
    }
  }

  // 如果转折后半句指向发懵或犯困，剔除前半句误命中的正面小睡/清醒
  if (hasPostAdv) {
    if (matchedMap.has('nap_groggy_over_20m') && matchedMap.has('nap_refreshed')) {
      if ((matchedMap.get('nap_groggy_over_20m')?.priority ?? 0) >= 2) {
        matchedMap.delete('nap_refreshed');
      }
    }
  }

  const matchedAnchors = Array.from(matchedMap.values()).map((x) => x.anchor);

  // 若未触发硬行为锚点，识别问答/共情咨询类意图
  if (matchedAnchors.length === 0 && !detectedQueryIntent) {
    if (/(咖啡|美式|拿铁|浓茶|奶茶|提神|喝茶|喝一杯).*(吗|能|行|合适|几点|影响|可以)|\b(喝什么)\b/.test(text)) {
      detectedQueryIntent = 'drink_query';
    } else if (/(小睡|午睡|眯一|打盹).*(吗|合适|多久|可以|能|建议)/.test(text)) {
      detectedQueryIntent = 'nap_query';
    } else if (/(几点睡|什么时候睡|晚睡|早睡|睡多久|熬夜)/.test(text) && /(吗|合适|建议|能|最晚|几点)/.test(text)) {
      detectedQueryIntent = 'bedtime_query';
    } else if (/(精力|状态|适合|干嘛|做什么|效率|专注|还能).*(吗|如何|怎样|什么|嘛)|^(现在|目前)怎样/.test(text)) {
      detectedQueryIntent = 'status_query';
    } else if (/(吃饱|吃撑|午饭后|重餐|碳水|好撑|压力|焦虑|烦|紧张|头疼|头痛|累了)/.test(text)) {
      detectedQueryIntent = 'stress_or_meal';
    } else if (/(还行|挺好|不错|很精神|挺稳|状态很好|很有精神|完全清醒)/.test(text)) {
      detectedQueryIntent = 'positive_steady';
    }
  }

  const quickActions: DialogueQuickAction[] = [];

  // 组装上下文拟真回复
  if (matchedAnchors.length > 0) {
    const primary = matchedAnchors[0];
    let replySummary = '';
    let followUp: string | undefined;

    if (primary.kind === 'afternoon_focus_crash') {
      const sevWord =
        primary.severity === 3 ? '确实顶不住了' : primary.severity === 1 ? '开始有点打盹' : '明显掉电了';
      const sleepCtx =
        ctx.lastSleepHours < 6.8
          ? `看你昨晚只睡了 ${ctx.lastSleepHours.toFixed(1)} 小时，`
          : ctx.chronicDebtPct > 10
            ? '加上最近累积了一点欠觉，'
            : '';
      replySummary = `${sleepCtx}下午这会儿${sevWord}很正常。我已帮你把这段时间的精力消耗估算调高，之后排程会自动避开把费脑硬事硬塞到午后。`;
      followUp = ctx.canNapRecommended
        ? `现在刚好适合眯一小会儿（建议 ${ctx.napMaxMin} 分钟内），点下面可以直接加上：`
        : '可以起来接杯水活动 3 分钟，或先把手头的事切到轻松一点的整理类待办。';
      quickActions.push({ label: '自定义小睡时间', action: 'open_nap_editor' });
      if (ctx.canNapRecommended) {
        quickActions.unshift({ label: `+ 记一次 ${ctx.napMaxMin} 分钟小睡`, action: 'quick_nap_20' });
      }
    } else if (primary.kind === 'sleep_onset_over_30m') {
      const drinkCtx =
        ctx.recentDrinkCount > 0
          ? '留意到你之前记录了提神饮品，我已经同步帮你排查是不是下午残余提神成分拖累了入睡。'
          : '这通常说明身体到点还没完全放松下来，或者自然困意节律比上床时间稍晚一些。';
      replySummary = `了解，躺半小时以上睡不着确实难受。${drinkCtx}今晚的入睡参考线已顺手帮你校准好。`;
      followUp = `今晚建议在 ${formatClock(ctx.latestBedHour)} 前后准备躺下；睡前 40 分钟尽量少看亮屏。`;
      quickActions.push({ label: '查看今晚作息安排', action: 'open_sleep_editor' });
      if (ctx.stimulantEnabled || ctx.recentDrinkCount > 0) {
        quickActions.push({ label: '检查饮品记录', action: 'open_stimulant' });
      }
    } else if (primary.kind === 'nap_groggy_over_20m') {
      replySummary =
        '收到！醒来头晕发懵多半是刚刚睡到了深睡眠中途。我已经把你的模型里长午睡恢复调低，后面排程遇到困意会优先建议控制在 20 分钟以内的快充浅睡。';
      followUp = '你也可以在「自定义小睡」里自己设定 15 分钟或完整 90 分钟周期对比体感。';
      quickActions.push({ label: '调整小睡时长', action: 'open_nap_editor' });
    } else if (primary.kind === 'nap_refreshed') {
      replySummary =
        '太好了，短睡对你很管用！我已经提高你个人档案里“短时小睡回血”的权重，以后遇到午后乏力会优先给你留午休空隙。';
      quickActions.push({ label: '看看今天精力变化', action: 'open_oscilloscope' });
    } else if (primary.kind === 'woke_before_alarm') {
      replySummary = pickVariant(
        [
          `太赞了，自然提前醒说明你昨晚睡得很踏实！我已用这条高质量记录帮你把作息规律校准得更准，目前整体了解度已到 ${ctx.maturityScore.toFixed(0)}%。`,
          `一睁眼就清醒是最理想的状态！生物钟节奏已为你对齐微调，今天上午的精力高峰表现会非常稳。`,
        ],
        Math.round(ctx.nowHour * 10)
      );
      if (ctx.nextTaskTitle) {
        followUp = `接下来可以先冲刺手头的「${ctx.nextTaskTitle}」，效率会很高。`;
      }
    } else if (primary.kind === 'midnight_second_wind') {
      replySummary =
        '夜深了反而脑子最清醒，说明你的自然精力节律偏向夜间型。我已经把你的节律曲线重心微调延后，不会再机械催你太早上床干瞪眼。';
      followUp = `目前推算你的合理休息参考在 ${formatClock(ctx.latestBedHour)} 左右，明天早间的重头安排尽量别排太满。`;
      quickActions.push({ label: '看看三段精力曲线', action: 'open_oscilloscope' });
    }

    return {
      matchedAnchors,
      severity: overallSeverity,
      replySummary,
      contextualFollowUp: followUp,
      quickActions,
      understood: true,
    };
  }

  // 处理问答与日常沟通意图（无需强行改模型，直接结合实时状态回复）
  if (detectedQueryIntent === 'drink_query') {
    const cutoffText = ctx.stimulantCutoffHour
      ? `你的身体大约要在 ${formatClock(ctx.stimulantCutoffHour)} 前喝完才不容易耽误今晚睡觉。`
      : '';
    const replySummary = ctx.canDrinkAllowed
      ? `现在喝一杯咖啡或茶基本不会影响今晚入睡。${cutoffText}喝完记得顺手记进「提神饮品设置」就好。`
      : `现在喝咖啡、浓茶或奶茶，大概会影响今晚约 ${ctx.drinkSleepImpactPct}% 的入睡安稳度。${cutoffText}如果只是想解乏，更推荐温水或眯 15 分钟。`;
    quickActions.push({ label: '去提神饮品设置看看', action: 'open_stimulant' });
    if (!ctx.canDrinkAllowed) {
      quickActions.push({ label: '改约一次小睡', action: 'open_nap_editor' });
    }
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary,
      quickActions,
      understood: true,
    };
  }

  if (detectedQueryIntent === 'nap_query') {
    const replySummary = ctx.canNapRecommended
      ? `现在挺适合小睡的，目前精力约 ${ctx.currentAlertness.toFixed(0)}%。建议控制在 ${ctx.napMaxMin} 分钟左右，醒后不容易发懵，也不会挤占今晚困意。`
      : `以你现在（精力 ${ctx.currentAlertness.toFixed(0)}%）的状态暂不需要硬睡，或者现在补觉容易顶掉晚上的睡意；如果真需要补觉，建议在自定义小睡里看下推演对比。`;
    quickActions.push({ label: '打开自定义小睡', action: 'open_nap_editor' });
    if (ctx.canNapRecommended) {
      quickActions.unshift({ label: `+ 记 ${ctx.napMaxMin} 分钟小睡`, action: 'quick_nap_20' });
    }
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary,
      quickActions,
      understood: true,
    };
  }

  if (detectedQueryIntent === 'bedtime_query') {
    const replySummary = `按你当前剩余精力和已排日程推算，今晚建议在 ${formatClock(ctx.latestBedHour)} 前上床，尽量睡够 ${ctx.recommendedSleepHours.toFixed(1)} 小时，明天才不会透支。`;
    quickActions.push({ label: '调整三晚睡眠计划', action: 'open_sleep_editor' });
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary,
      quickActions,
      understood: true,
    };
  }

  if (detectedQueryIntent === 'status_query') {
    const advice =
      ctx.currentAlertness >= 75
        ? '现在脑子很清醒，最适合专心攻克平时觉得最费脑的事。'
        : ctx.currentAlertness >= 58
          ? '现在状态比较稳，日常沟通、上课、写材料或按部就班推进都很合适。'
          : '现在精力已经开始往下走了，硬扛高难事效率会打折，建议先做轻松杂事或休息片刻。';
    const taskPart = ctx.nextTaskTitle ? ` 手头紧接着的「${ctx.nextTaskTitle}」可以按节奏推进。` : '';
    quickActions.push({ label: '展开查看分段精力曲线', action: 'open_oscilloscope' });
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary: `你现在的即时精力在 ${ctx.currentAlertness.toFixed(0)}% 左右。${advice}${taskPart}`,
      quickActions,
      understood: true,
    };
  }

  if (detectedQueryIntent === 'positive_steady') {
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary: pickVariant(
        [
          `太好了，精力稳在线的时候不用额外折腾，继续保持你现在的节奏就行！目前模型了解度 ${ctx.maturityScore.toFixed(0)}%。`,
          `收到！没有明显犯困说明昨天的睡眠恢复和白天节奏挺合拍，趁状态稳先把重要的正事做了最划算。`,
        ],
        Math.round(ctx.currentAlertness)
      ),
      quickActions: [],
      understood: true,
    };
  }

  if (detectedQueryIntent === 'stress_or_meal') {
    quickActions.push({ label: '自定义放松小睡', action: 'open_nap_editor' });
    return {
      matchedAnchors: [],
      secondaryIntent: detectedQueryIntent,
      severity: overallSeverity,
      replySummary:
        '听起来身体或神经有点紧绷/犯闷。饭后血糖波动或连续用脑紧绷都会让主观精力暂时发沉，接下来半小时先处理不需要深度思考的轻事务，或起身走动 5 分钟会缓和不少。',
      quickActions,
      understood: true,
    };
  }

  return {
    matchedAnchors: [],
    severity: overallSeverity,
    replySummary:
      '这句话里我还没抓到明确的状态信号。你可以直接告诉我：比如“下午没怎么犯困”、“中午眯了20分钟但醒来头晕”，或者直接问我“现在还能喝咖啡吗？”',
    quickActions: [],
    understood: false,
  };
}
