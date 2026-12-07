import { createUniversalDefaultParams } from './contract';
import { clamp, computeAlertnessSeries } from './physiology';
import type { SleepBlock } from './types';

export interface TeamLockedSlot {
  startHour: number; // 0..48
  endHour: number;
  label?: string;
}

export interface TeamMemberProfile {
  id: string;
  nickname: string;
  roleTag: string;
  phi: number;
  halfLife: number;
  bedHour: number; // 21..27
  sleepDuration: number; // 4.5..9.5
  lockedSlots: TeamLockedSlot[];
}

export interface TeamResonancePoint {
  t: number;
  clockLabel: string;
  memberAlertness: Record<string, number>;
  minAlertness: number;
  avgAlertness: number;
  allFree: boolean;
  allHighAlertness: boolean;
  zone: 'golden_sync' | 'usable_sync' | 'async_or_busy' | 'sleep_block';
}

export interface TeamResonanceWindow {
  id: string;
  startHour: number;
  endHour: number;
  durationHours: number;
  label: string;
  minTeamAlertness: number;
  avgTeamAlertness: number;
  kind: 'golden_sync' | 'async_chore';
  recommendation: string;
}

export interface TeamResonanceReport {
  members: TeamMemberProfile[];
  timeline: TeamResonancePoint[];
  goldenWindows: TeamResonanceWindow[];
  asyncWindows: TeamResonanceWindow[];
  bestWindowSummary: string;
}

function formatDayClockShort(t: number): string {
  const day = Math.floor(t / 24) + 1;
  const norm = ((t % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `D${day} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatClockRange(s: number, e: number): string {
  const f = (h: number) => {
    const norm = ((h % 24) + 24) % 24;
    const hh = Math.floor(norm);
    const mm = Math.round((norm - hh) * 60) % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };
  const day = Math.floor(s / 24) + 1;
  return `D${day} ${f(s)}–${f(e)}`;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64Pure(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[triple & 63] : '=';
  }
  return out;
}

function decodeBase64Pure(b64: string): Uint8Array {
  const clean = b64.replace(/=+$/, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) throw new Error('Invalid base64');
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}

function utf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let b64: string;
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    b64 = btoa(bin);
  } else {
    b64 = encodeBase64Pure(bytes);
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const padded = b64 + pad;
  let bytes: Uint8Array;
  if (typeof atob === 'function') {
    const bin = atob(padded);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
  } else {
    bytes = decodeBase64Pure(padded);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * 隐私安全节律共振短码编码：仅包含节律相位、半衰期、睡眠窗与忙碌时段坐标，绝不携带私人待办标题
 */
export function encodeResonanceCode(member: TeamMemberProfile): string {
  const compact = {
    v: 1,
    n: member.nickname.slice(0, 16),
    r: member.roleTag.slice(0, 16),
    p: Number(member.phi.toFixed(2)),
    h: Number(member.halfLife.toFixed(2)),
    b: Number(member.bedHour.toFixed(2)),
    d: Number(member.sleepDuration.toFixed(2)),
    l: member.lockedSlots.slice(0, 10).map((s) => [
      Number(s.startHour.toFixed(2)),
      Number(s.endHour.toFixed(2)),
    ]),
  };
  return `NP1-${utf8ToBase64Url(JSON.stringify(compact))}`;
}

export function decodeResonanceCode(code: string): TeamMemberProfile | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith('NP1-') || trimmed.length < 10) return null;
  try {
    const jsonStr = base64UrlToUtf8(trimmed.slice(4));
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (
      typeof parsed.n !== 'string' ||
      typeof parsed.p !== 'number' ||
      typeof parsed.h !== 'number' ||
      typeof parsed.b !== 'number' ||
      typeof parsed.d !== 'number'
    ) {
      return null;
    }
    const rawSlots = Array.isArray(parsed.l) ? parsed.l : [];
    const lockedSlots: TeamLockedSlot[] = [];
    for (const item of rawSlots) {
      if (
        Array.isArray(item) &&
        item.length >= 2 &&
        typeof item[0] === 'number' &&
        typeof item[1] === 'number' &&
        item[1] > item[0]
      ) {
        lockedSlots.push({
          startHour: clamp(item[0], 0, 48),
          endHour: clamp(item[1], 0, 48),
          label: '忙碌时段',
        });
      }
    }
    return {
      id: `tm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nickname: parsed.n.trim() || '队友',
      roleTag: typeof parsed.r === 'string' && parsed.r.trim() ? parsed.r.trim() : '成员',
      phi: clamp(parsed.p, 0, 23.9),
      halfLife: clamp(parsed.h, 2.5, 11.0),
      bedHour: clamp(parsed.b, 20.0, 28.0),
      sleepDuration: clamp(parsed.d, 4.0, 10.0),
      lockedSlots,
    };
  } catch {
    return null;
  }
}

/**
 * 华中科技大学跨院系 4 人科创赛队示例（1 早鸟 + 2 标准 + 1 夜猫）
 */
export const HUST_DEMO_TEAM: TeamMemberProfile[] = [
  {
    id: 'hust-m1',
    nickname: '林致远',
    roleTag: '机械 · 早鸟',
    phi: 2.6,
    halfLife: 4.0,
    bedHour: 22.5,
    sleepDuration: 7.5,
    lockedSlots: [
      { startHour: 8.0, endHour: 9.75, label: '早八机械原理' },
      { startHour: 32.0, endHour: 33.75, label: '制造工程实训' },
    ],
  },
  {
    id: 'hust-m2',
    nickname: '陈思琪',
    roleTag: '计算机 · 标准',
    phi: 4.0,
    halfLife: 5.0,
    bedHour: 23.5,
    sleepDuration: 7.5,
    lockedSlots: [
      { startHour: 10.0, endHour: 12.0, label: '操作系统实验' },
      { startHour: 34.0, endHour: 36.0, label: '编译原理课程' },
    ],
  },
  {
    id: 'hust-m3',
    nickname: '周明哲',
    roleTag: '电信 · 标准',
    phi: 4.3,
    halfLife: 6.2,
    bedHour: 23.5,
    sleepDuration: 7.0,
    lockedSlots: [
      { startHour: 14.0, endHour: 15.75, label: '信号与系统' },
      { startHour: 38.0, endHour: 39.75, label: '模电实验课' },
    ],
  },
  {
    id: 'hust-m4',
    nickname: '苏语桐',
    roleTag: '设计 · 夜猫',
    phi: 5.5,
    halfLife: 7.0,
    bedHour: 24.5,
    sleepDuration: 7.5,
    lockedSlots: [
      { startHour: 10.0, endHour: 11.75, label: '交互原型工坊' },
      { startHour: 34.0, endHour: 35.75, label: '设计批评课' },
    ],
  },
];

function buildMemberSleepBlocks(m: TeamMemberProfile, horizonHours: number): SleepBlock[] {
  const prevWake = clamp(m.bedHour - 24 + m.sleepDuration, 5.5, 9.5);
  const blocks: SleepBlock[] = [
    { id: `${m.id}-s0`, start: 0, end: prevWake, label: '晨前睡眠' },
  ];
  for (let day = 0; day * 24 < horizonHours; day++) {
    const start = day * 24 + m.bedHour;
    const end = Math.min(horizonHours, start + m.sleepDuration);
    if (start < horizonHours) {
      blocks.push({ id: `${m.id}-s${day + 1}`, start, end, label: '夜间睡眠' });
    }
  }
  return blocks;
}

function isMemberBusy(m: TeamMemberProfile, t: number): boolean {
  for (let i = 0; i < m.lockedSlots.length; i++) {
    const s = m.lockedSlots[i];
    if (t >= s.startHour && t < s.endHour) return true;
  }
  return false;
}

/**
 * 计算团队联合清醒度共振曲线，识别全员无课且全员脑力 ≥ 70% 的黄金共创窗口
 */
export function computeTeamResonance(
  members: TeamMemberProfile[],
  horizonHours = 48
): TeamResonanceReport {
  if (members.length === 0) {
    return {
      members: [],
      timeline: [],
      goldenWindows: [],
      asyncWindows: [],
      bestWindowSummary: '请至少添加 1 名队友或加载华科 4 人科创赛队示例。',
    };
  }

  const dt = 0.5;
  const baseParams = createUniversalDefaultParams();
  const memberSeries = members.map((m) => {
    const params = {
      ...baseParams,
      phi: m.phi,
      halfLife: m.halfLife,
    };
    const sleeps = buildMemberSleepBlocks(m, horizonHours);
    const series = computeAlertnessSeries(params, sleeps, [], [], horizonHours, dt, 0.34);
    return { member: m, series };
  });

  const steps = memberSeries[0].series.times.length;
  const timeline: TeamResonancePoint[] = [];

  for (let i = 0; i < steps; i++) {
    const t = memberSeries[0].series.times[i];
    const memberAlertness: Record<string, number> = {};
    let minVal = 100;
    let sumVal = 0;
    let anyoneSleeping = false;
    let anyoneBusy = false;

    for (const ms of memberSeries) {
      const a = Number((ms.series.alertness01[i] * 100).toFixed(1));
      memberAlertness[ms.member.id] = a;
      if (a < minVal) minVal = a;
      sumVal += a;
      if (ms.series.sleeping[i]) anyoneSleeping = true;
      if (isMemberBusy(ms.member, t)) anyoneBusy = true;
    }

    const avgVal = Number((sumVal / memberSeries.length).toFixed(1));
    const allFree = !anyoneSleeping && !anyoneBusy;
    const allHighAlertness = allFree && minVal >= 70;

    let zone: TeamResonancePoint['zone'] = 'async_or_busy';
    if (anyoneSleeping) zone = 'sleep_block';
    else if (allHighAlertness) zone = 'golden_sync';
    else if (allFree && minVal >= 58) zone = 'usable_sync';

    timeline.push({
      t,
      clockLabel: formatDayClockShort(t),
      memberAlertness,
      minAlertness: Number(minVal.toFixed(1)),
      avgAlertness: avgVal,
      allFree,
      allHighAlertness,
      zone,
    });
  }

  const extractSpans = (
    predicate: (pt: TeamResonancePoint) => boolean,
    minDurationH: number
  ): TeamResonancePoint[][] => {
    const spans: TeamResonancePoint[][] = [];
    let cur: TeamResonancePoint[] = [];
    for (const pt of timeline) {
      if (predicate(pt)) {
        cur.push(pt);
      } else {
        if (cur.length * dt >= minDurationH) spans.push(cur);
        cur = [];
      }
    }
    if (cur.length * dt >= minDurationH) spans.push(cur);
    return spans;
  };

  const goldenSpans = extractSpans((p) => p.zone === 'golden_sync', 1.0);
  const goldenWindows: TeamResonanceWindow[] = goldenSpans
    .map((span, idx) => {
      const startHour = span[0].t;
      const endHour = Number((span[span.length - 1].t + dt).toFixed(2));
      const minTeam = Math.min(...span.map((s) => s.minAlertness));
      const avgTeam = span.reduce((a, b) => a + b.avgAlertness, 0) / span.length;
      return {
        id: `gw-${idx + 1}`,
        startHour,
        endHour,
        durationHours: Number((endHour - startHour).toFixed(1)),
        label: formatClockRange(startHour, endHour),
        minTeamAlertness: Number(minTeam.toFixed(1)),
        avgTeamAlertness: Number(avgTeam.toFixed(1)),
        kind: 'golden_sync' as const,
        recommendation: '全员无课且最低成员脑力 ≥ 70%，最适合头脑风暴、架构联调与核心分工拍板。',
      };
    })
    .sort((a, b) => b.avgTeamAlertness - a.avgTeamAlertness);

  const asyncSpans = extractSpans(
    (p) => p.zone === 'async_or_busy' && p.t % 24 >= 8 && p.t % 24 <= 22.5,
    1.5
  );
  const asyncWindows: TeamResonanceWindow[] = asyncSpans
    .slice(0, 4)
    .map((span, idx) => {
      const startHour = span[0].t;
      const endHour = Number((span[span.length - 1].t + dt).toFixed(2));
      const minTeam = Math.min(...span.map((s) => s.minAlertness));
      const avgTeam = span.reduce((a, b) => a + b.avgAlertness, 0) / span.length;
      return {
        id: `aw-${idx + 1}`,
        startHour,
        endHour,
        durationHours: Number((endHour - startHour).toFixed(1)),
        label: formatClockRange(startHour, endHour),
        minTeamAlertness: Number(minTeam.toFixed(1)),
        avgTeamAlertness: Number(avgTeam.toFixed(1)),
        kind: 'async_chore' as const,
        recommendation: '存在课表冲突或早鸟/夜猫脑力分化（最低成员 < 60%），建议异步各自推进文档/杂务，勿硬约全员齐会。',
      };
    });

  const bestWindowSummary =
    goldenWindows.length > 0
      ? `最佳黄金共振窗：${goldenWindows[0].label}（全员均空闲，团队最低算力 ${goldenWindows[0].minTeamAlertness}% / 均值 ${goldenWindows[0].avgTeamAlertness}%）`
      : '未来 48h 暂无全员同时 ≥70% 窗口，建议采用异步分工并在次高平稳段短会对齐。';

  return {
    members,
    timeline,
    goldenWindows,
    asyncWindows,
    bestWindowSummary,
  };
}
