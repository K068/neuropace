import type { CognitiveLoadLevel } from '../../core';

export function getLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalHourDecimal(date: Date = new Date()): number {
  const raw = date.getHours() + date.getMinutes() / 60;
  return Math.max(0, Math.min(23.98, Number(raw.toFixed(2))));
}

export function getLocalTzOffsetHours(date: Date = new Date()): number {
  return Number((-date.getTimezoneOffset() / 60).toFixed(2));
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function formatLocalDateWithWeekday(date: Date = new Date()): string {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const w = WEEKDAY_NAMES[date.getDay()] ?? '';
  return `${m}月${d}日 ${w}`;
}

export function formatAnchorDayLabel(anchorDateIso: string, dayIndex: 0 | 1 | 2): string {
  const prefix = dayTag(dayIndex);
  const parts = anchorDateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return prefix;
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + dayIndex);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${prefix} ${mm}/${dd}`;
}

export function formatClock(hour: number): string {
  const totalMin = Math.round(hour * 60);
  const normMin = ((totalMin % 1440) + 1440) % 1440;
  const hh = Math.floor(normMin / 60);
  const mm = normMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getDayIndex(hour: number): 0 | 1 | 2 {
  const totalMin = Math.round(Math.max(0, Math.min(71.99, hour)) * 60);
  const d = Math.floor(totalMin / 1440);
  return (d === 0 ? 0 : d === 1 ? 1 : 2) as 0 | 1 | 2;
}

export function dayTag(dayIndex: 0 | 1 | 2): string {
  if (dayIndex === 0) return '今天';
  if (dayIndex === 1) return '明天';
  return '后天';
}

export function formatDayClock(hour: number): string {
  const idx = getDayIndex(hour);
  return `${dayTag(idx)} ${formatClock(hour)}`;
}

export function formatTimeSpan(startHour: number, endHour: number): string {
  if (getDayIndex(startHour) === getDayIndex(endHour)) {
    return `${formatDayClock(startHour)}–${formatClock(endHour)}`;
  }
  return `${formatDayClock(startHour)}–${formatDayClock(endHour)}`;
}

export function cognitiveLoadMeta(load: CognitiveLoadLevel): {
  label: string;
  short: string;
  color: string;
  bg: string;
  border: string;
} {
  if (load === 3) {
    return {
      label: '费脑任务',
      short: '费脑',
      color: '#254EDB',
      bg: 'rgba(37, 78, 219, 0.1)',
      border: 'rgba(37, 78, 219, 0.25)',
    };
  }
  if (load === 2) {
    return {
      label: '日常事务',
      short: '日常',
      color: '#161615',
      bg: 'rgba(22, 22, 21, 0.06)',
      border: 'rgba(22, 22, 21, 0.12)',
    };
  }
  return {
    label: '轻松杂事',
    short: '轻松',
    color: '#6E6C66',
    bg: 'rgba(250, 249, 246, 0.8)',
    border: 'rgba(22, 22, 21, 0.1)',
  };
}

export function getStatusGreeting(alertness: number, isSleeping: boolean): string {
  if (isSleeping) return '当前处于夜间睡眠恢复期，好好休息最重要';
  if (alertness >= 75) return '现在状态很棒，最适合集中处理费脑的核心任务';
  if (alertness >= 60) return '现在精力稳定在线，日常工作和沟通都能轻松胜任';
  if (alertness >= 45) return '精力开始有些回落，建议安排轻松事务或稍作休息';
  return '当前比较疲惫了，别硬扛难事，优先小睡片刻或早点休息';
}
