import type {
  CognitiveLoadLevel,
  NapPatchRecommendation,
  ScheduledTaskPlacement,
  ScheduleTaskItem,
} from './contract';
import { clamp } from './physiology';

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

interface ParsedCalDateTime {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  isUtc: boolean;
  allDay: boolean;
}

function parseAnchorYmd(anchorDateIso: string): { y: number; m: number; d: number } {
  const m = anchorDateIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function parseIcsDateTime(rawValue: string): ParsedCalDateTime | null {
  const clean = rawValue.trim();
  const dtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i);
  if (!dtMatch) return null;
  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hasTime = dtMatch[4] !== undefined;
  const hour = hasTime ? Number(dtMatch[4]) : 0;
  const minute = hasTime ? Number(dtMatch[5] ?? 0) : 0;
  const isUtc = Boolean(dtMatch[7]);
  return { year, month, day, hour, minute, isUtc, allDay: !hasTime };
}

function toDaySerial(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function toLocalParts(
  dt: ParsedCalDateTime,
  tzOffsetHours: number
): { daySerial: number; hourFloat: number; weekdayCode: string } {
  if (!dt.isUtc) {
    const serial = toDaySerial(dt.year, dt.month, dt.day);
    const wd = new Date(Date.UTC(dt.year, dt.month - 1, dt.day)).getUTCDay();
    return {
      daySerial: serial,
      hourFloat: dt.hour + dt.minute / 60,
      weekdayCode: DAY_CODES[wd],
    };
  }
  const utcMs = Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour, dt.minute, 0);
  const shifted = new Date(utcMs + tzOffsetHours * 3600000);
  const serial = toDaySerial(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate()
  );
  return {
    daySerial: serial,
    hourFloat: shifted.getUTCHours() + shifted.getUTCMinutes() / 60,
    weekdayCode: DAY_CODES[shifted.getUTCDay()],
  };
}

function parseIsoDurationHours(durStr: string): number | null {
  const m = durStr.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const days = Number(m[1] ?? 0);
  const hours = Number(m[2] ?? 0);
  const mins = Number(m[3] ?? 0);
  return days * 24 + hours + mins / 60;
}

export function inferCognitiveLoadFromTitle(title: string): CognitiveLoadLevel {
  const lower = title.toLowerCase();
  if (
    /(高数|数学|微积分|线代|概率|算法|架构|编程|论文|答辩|考试|测验|实验|推导|设计|coding|math|exam)/i.test(
      lower
    )
  ) {
    return 3;
  }
  if (/(体育|班会|打卡|领书|取快递|跑腿|杂务|复盘|整理|沟通|lunch|break)/i.test(lower)) {
    return 1;
  }
  return 2;
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsLocalStamp(anchorDateIso: string, simHour: number): string {
  const { y, m, d } = parseAnchorYmd(anchorDateIso);
  const baseMs = Date.UTC(y, m - 1, d, 0, 0, 0);
  const target = new Date(baseMs + Math.round(simHour * 3600) * 1000);
  const yy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(target.getUTCDate()).padStart(2, '0');
  const hh = String(target.getUTCHours()).padStart(2, '0');
  const mi = String(target.getUTCMinutes()).padStart(2, '0');
  return `${yy}${mm}${dd}T${hh}${mi}00`;
}

export interface ParseIcsOptions {
  horizonDays?: number;
  tzOffsetHours?: number;
}

/**
 * 纯本地解析 RFC 5545 (.ics) 课表/日历文件为不可移动的锁定锚点（支持每周重复 RRULE:FREQ=WEEKLY）
 */
export function parseIcsToLockedTasks(
  icsText: string,
  anchorDateIso: string,
  options: ParseIcsOptions = {}
): ScheduleTaskItem[] {
  const horizonDays = options.horizonDays ?? 3;
  const tzOffsetHours = options.tzOffsetHours ?? 8;
  const { y, m, d } = parseAnchorYmd(anchorDateIso);
  const anchorSerial = toDaySerial(y, m, d);

  // RFC 5545 折行展开 (CRLF/LF + 空格或制表符)
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const tasks: ScheduleTaskItem[] = [];
  let inEvent = false;
  let props: Record<string, string> = {};

  const flushEvent = (eventIdx: number) => {
    const rawStart = props.DTSTART;
    if (!rawStart) return;
    const parsedStart = parseIcsDateTime(rawStart);
    if (!parsedStart || parsedStart.allDay) return;

    const startLocal = toLocalParts(parsedStart, tzOffsetHours);
    let durationHours = 1.5;

    if (props.DTEND) {
      const parsedEnd = parseIcsDateTime(props.DTEND);
      if (parsedEnd) {
        const endLocal = toLocalParts(parsedEnd, tzOffsetHours);
        const diff =
          (endLocal.daySerial - startLocal.daySerial) * 24 +
          (endLocal.hourFloat - startLocal.hourFloat);
        if (diff > 0.1 && diff <= 12) {
          durationHours = diff;
        }
      }
    } else if (props.DURATION) {
      const dur = parseIsoDurationHours(props.DURATION);
      if (dur && dur > 0.1 && dur <= 12) durationHours = dur;
    }

    const durationMin = Math.round(clamp(durationHours * 60, 15, 480));
    const title = unescapeIcsText(props.SUMMARY || '锁定日程');
    const cognitiveLoad = inferCognitiveLoadFromTitle(title);

    const rrule = props.RRULE || '';
    if (rrule && /FREQ=WEEKLY/i.test(rrule)) {
      const byDayMatch = rrule.match(/BYDAY=([A-Z,]+)/i);
      const intervalMatch = rrule.match(/INTERVAL=(\d+)/i);
      const untilMatch = rrule.match(/UNTIL=(\d{8}(?:T\d{6}Z?)?)/i);

      const byDays = byDayMatch
        ? byDayMatch[1].split(',').map((s) => s.trim().toUpperCase())
        : [startLocal.weekdayCode];
      const interval = intervalMatch ? Math.max(1, Number(intervalMatch[1])) : 1;

      let untilSerial = anchorSerial + horizonDays + 1;
      if (untilMatch) {
        const uDt = parseIcsDateTime(untilMatch[1]);
        if (uDt) untilSerial = toLocalParts(uDt, tzOffsetHours).daySerial;
      }

      for (let dayOffset = 0; dayOffset < horizonDays; dayOffset++) {
        const curSerial = anchorSerial + dayOffset;
        if (curSerial < startLocal.daySerial || curSerial > untilSerial) continue;
        const weeksElapsed = Math.floor((curSerial - startLocal.daySerial) / 7);
        if (weeksElapsed % interval !== 0) continue;

        const curDate = new Date(curSerial * 86400000);
        const curCode = DAY_CODES[curDate.getUTCDay()];
        if (!byDays.includes(curCode)) continue;

        const simStart = Number((dayOffset * 24 + startLocal.hourFloat).toFixed(2));
        if (simStart >= 0 && simStart < horizonDays * 24) {
          tasks.push({
            id: props.UID ? `ics-${props.UID}-d${dayOffset}` : `ics-ev-${eventIdx}-d${dayOffset}`,
            title,
            is_fixed: true,
            start_time: simStart,
            duration_min: durationMin,
            cognitive_load: cognitiveLoad,
            source: 'ics',
          });
        }
      }
      return;
    }

    const simStart = Number(
      ((startLocal.daySerial - anchorSerial) * 24 + startLocal.hourFloat).toFixed(2)
    );
    if (simStart >= 0 && simStart < horizonDays * 24) {
      tasks.push({
        id: props.UID ? `ics-${props.UID}` : `ics-ev-${eventIdx}`,
        title,
        is_fixed: true,
        start_time: simStart,
        duration_min: durationMin,
        cognitive_load: cognitiveLoad,
        source: 'ics',
      });
    }
  };

  let eventCount = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      props = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      if (inEvent) {
        eventCount += 1;
        flushEvent(eventCount);
      }
      inEvent = false;
      props = {};
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const rawKey = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const key = rawKey.split(';')[0].toUpperCase();
    props[key] = value;
  }

  return tasks.sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
}

export interface ExportIcsOptions {
  includeFixedTasks?: boolean;
  includeNaps?: boolean;
  includeAlarms?: boolean;
  alarmLeadMinutes?: number;
  caffeineCutoffHour?: number | null;
  tonightBedtimeHour?: number | null;
  bedtimeTargetSummary?: string;
  halfLifeHours?: number;
}

function buildValarmLines(leadMinutes: number, description: string): string[] {
  const safeMins = Math.max(1, Math.round(leadMinutes));
  return [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `TRIGGER:-PT${safeMins}M`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'END:VALARM',
  ];
}

function formatClockOnly(hour: number): string {
  const totalMin = Math.round(hour * 60);
  const normMin = ((totalMin % 1440) + 1440) % 1440;
  const hh = Math.floor(normMin / 60);
  const mm = normMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatIcsDateCompact(anchorDateIso: string, addDays: number): string {
  const parts = anchorDateIso.split('-').map(Number);
  const base =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + addDays))
      : new Date();
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * 动态生成从当前时刻出发的校园示例课表（确保所有示例课程都在未来窗口内，不出现过期日程）
 */
export function buildSampleCampusIcs(anchorDateIso: string, nowHour = 9): string {
  const morningOffset = nowHour >= 8 ? 1 : 0;
  const afternoonOffset = nowHour >= 14 ? 1 : 0;
  const eveningOffset = nowHour >= 19 ? 1 : 0;

  const dCalc = formatIcsDateCompact(anchorDateIso, morningOffset);
  const dPhys = formatIcsDateCompact(anchorDateIso, afternoonOffset);
  const dCad = formatIcsDateCompact(anchorDateIso, eveningOffset);
  const dLab = formatIcsDateCompact(anchorDateIso, Math.min(2, morningOffset + 1));

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HUST//Academic Timetable//CN',
    'BEGIN:VEVENT',
    'UID:hust-calc-0800@hust.edu.cn',
    `DTSTART:${dCalc}T080000`,
    `DTEND:${dCalc}T094000`,
    'SUMMARY:早八高等数学 (东九楼 A302)',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:hust-physics-lab@hust.edu.cn',
    `DTSTART:${dPhys}T140000`,
    `DTEND:${dPhys}T163000`,
    'SUMMARY:大学物理实验 (物理实验中心)',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:hust-cad@hust.edu.cn',
    `DTSTART:${dCad}T190000`,
    `DTEND:${dCad}T204000`,
    'SUMMARY:工程制图与CAD设计',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:hust-c-prog@hust.edu.cn',
    `DTSTART:${dLab}T080000`,
    `DTEND:${dLab}T094000`,
    'SUMMARY:C语言程序设计上机测验',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/**
 * 华中科技大学理工科典型周课表示例（RFC 5545 标准 .ics，支持一键导入实测）
 */
export const HUST_SAMPLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//HUST//Academic Timetable//CN',
  'BEGIN:VEVENT',
  'UID:hust-calc-0800@hust.edu.cn',
  'DTSTART:20261205T080000',
  'DTEND:20261205T094000',
  'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR,SA',
  'SUMMARY:早八高等数学 (东九楼 A302)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:hust-physics-lab@hust.edu.cn',
  'DTSTART:20261205T140000',
  'DTEND:20261205T163000',
  'SUMMARY:大学物理实验 (物理实验中心)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:hust-c-prog@hust.edu.cn',
  'DTSTART:20261206T080000',
  'DTEND:20261206T094000',
  'SUMMARY:C语言程序设计上机测验',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:hust-cad@hust.edu.cn',
  'DTSTART:20261206T143000',
  'DTEND:20261206T161000',
  'SUMMARY:工程制图与CAD设计',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

/**
 * 将引擎优化后的弹性任务、20m 小睡补丁与生理防线（禁咖红线/入睡红线 + VALARM 提醒）导出为标准 .ics 文件
 */
export function exportPlacementsToIcs(
  placements: ScheduledTaskPlacement[],
  naps: NapPatchRecommendation[],
  anchorDateIso: string,
  options: ExportIcsOptions = {}
): string {
  const includeFixed = options.includeFixedTasks ?? false;
  const includeNaps = options.includeNaps ?? true;
  const includeAlarms = options.includeAlarms ?? true;
  const alarmLeadMin = options.alarmLeadMinutes ?? 10;
  const dtStamp = formatIcsLocalStamp(anchorDateIso, 0);

  const events: string[] = [];

  for (const p of placements) {
    if (!includeFixed && p.is_fixed) continue;
    const startStr = formatIcsLocalStamp(anchorDateIso, p.start_hour);
    const endStr = formatIcsLocalStamp(anchorDateIso, p.end_hour);
    const summary = escapeIcsText(`[NeuroPace 排期] ${p.title}`);
    const desc = escapeIcsText(
      `脑力负荷 ${p.cognitive_load}/3 档 | 预测均算力 ${p.avgAlertness}% | ${p.reason}`
    );

    const lines = [
      'BEGIN:VEVENT',
      `UID:neuropace-task-${p.taskId}@neuropace.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${startStr}`,
      `DTEND:${endStr}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      ...(includeAlarms
        ? buildValarmLines(alarmLeadMin, `即将进入「${p.title}」（预测算力 ${p.avgAlertness}%）`)
        : []),
      'END:VEVENT',
    ];
    events.push(lines.join('\r\n'));
  }

  if (includeNaps) {
    naps.forEach((nap, idx) => {
      const startStr = formatIcsLocalStamp(anchorDateIso, nap.start_hour);
      const endStr = formatIcsLocalStamp(anchorDateIso, nap.start_hour + nap.duration_min / 60);
      const summary = escapeIcsText(`[NeuroPace 小睡补丁] ${nap.duration_min}分钟科学恢复`);
      const desc = escapeIcsText(nap.reason);

      const lines = [
        'BEGIN:VEVENT',
        `UID:neuropace-nap-${idx + 1}-${Math.round(nap.start_hour * 10)}@neuropace.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${startStr}`,
        `DTEND:${endStr}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        ...(includeAlarms
          ? buildValarmLines(5, `准备开始 ${nap.duration_min} 分钟浅睡泄压，记得定好 ${nap.duration_min}m 闹钟防睡过`)
          : []),
        'END:VEVENT',
      ];
      events.push(lines.join('\r\n'));
    });
  }

  if (options.caffeineCutoffHour !== undefined && options.caffeineCutoffHour !== null) {
    const cutH = options.caffeineCutoffHour;
    const startStr = formatIcsLocalStamp(anchorDateIso, cutH);
    const endStr = formatIcsLocalStamp(anchorDateIso, cutH + 0.25);
    const hlNote = options.halfLifeHours
      ? `个人咖啡因半衰期 t1/2=${options.halfLifeHours.toFixed(1)}h`
      : '个体 CYP1A2 代谢安全线';
    const summary = escapeIcsText(`🛑 今日个人咖啡因截断红线 (${formatClockOnly(cutH)})`);
    const desc = escapeIcsText(
      `基于 ${hlNote} 反推：此刻后请改喝零咖啡因饮品（如冰鲜柠檬水），避免侵蚀今晚深睡。`
    );

    const lines = [
      'BEGIN:VEVENT',
      `UID:neuropace-caffeine-cutoff@neuropace.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${startStr}`,
      `DTEND:${endStr}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      ...(includeAlarms
        ? buildValarmLines(15, `15 分钟后到达今日咖啡因截断红线 (${formatClockOnly(cutH)})`)
        : []),
      'END:VEVENT',
    ];
    events.push(lines.join('\r\n'));
  }

  if (options.tonightBedtimeHour !== undefined && options.tonightBedtimeHour !== null) {
    const bedH = options.tonightBedtimeHour;
    const startStr = formatIcsLocalStamp(anchorDateIso, bedH);
    const endStr = formatIcsLocalStamp(anchorDateIso, bedH + 0.25);
    const targetNote = options.bedtimeTargetSummary || '明日早八/核心任务';
    const summary = escapeIcsText(`🌙 保明日关键任务最晚入睡红线 (${formatClockOnly(bedH)})`);
    const desc = escapeIcsText(
      `为保障「${targetNote}」达标状态，请务必于此刻前熄屏入睡。`
    );

    const lines = [
      'BEGIN:VEVENT',
      `UID:neuropace-bedtime-deadline@neuropace.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${startStr}`,
      `DTEND:${endStr}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      ...(includeAlarms
        ? buildValarmLines(20, `距离最晚入睡红线 (${formatClockOnly(bedH)}) 还有 20 分钟，请准备洗漱熄屏`)
        : []),
      'END:VEVENT',
    ];
    events.push(lines.join('\r\n'));
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NeuroPace//Energy Sandbox Scheduler//CN',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
