import { useId, useMemo, useState } from 'react';
import type {
  NapPatchRecommendation,
  NapPlanItem,
  ScheduledTaskPlacement,
  SleepBlock,
  TimelinePoint,
} from '../../../core';
import {
  dayTag,
  formatAnchorDayLabel,
  formatClock,
  formatDayClock,
  getDayIndex,
} from '../../utils/timeFormat';

interface Oscilloscope72hProps {
  points: TimelinePoint[];
  sleepBlocks: SleepBlock[];
  placements: ScheduledTaskPlacement[];
  naps: NapPlanItem[];
  napPatches: NapPatchRecommendation[];
  nowHour: number;
  latestBedHour: number;
  anchorDateIso?: string;
  isLiveTime?: boolean;
  selectedDay?: 0 | 1 | 2;
  onSelectDay?: (day: 0 | 1 | 2) => void;
  onScrubNow: (hour: number) => void;
  onApplyNapPatch: (patch: NapPatchRecommendation) => void;
}

const VIEW_W = 540;
const VIEW_H = 304;
const PAD = { top: 38, right: 62, bottom: 84, left: 38 };
const PLOT_W = VIEW_W - PAD.left - PAD.right;
const PLOT_H = VIEW_H - PAD.top - PAD.bottom;
const AXIS_Y = PAD.top + PLOT_H;

function yOf(val: number): number {
  return PAD.top + PLOT_H - (Math.max(0, Math.min(100, val)) / 100) * PLOT_H;
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    d +=
      i === 1
        ? ` L ${mx.toFixed(1)} ${my.toFixed(1)}`
        : ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
}

function buildAreaPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  const baseY = yOf(0).toFixed(1);
  return `${buildSmoothPath(pts)} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;
}

function findNearestPoint(points: TimelinePoint[], targetT: number): TimelinePoint | null {
  if (points.length === 0) return null;
  let best = points[0];
  let bestDiff = Math.abs(best.t - targetT);
  for (const p of points) {
    const diff = Math.abs(p.t - targetT);
    if (diff < bestDiff) {
      best = p;
      bestDiff = diff;
    }
  }
  return best;
}

function zoneMeta(pt: TimelinePoint): { label: string; color: string; bg: string } {
  if (pt.isSleeping) {
    return { label: '睡眠休息', color: '#254EDB', bg: 'rgba(37,78,219,0.12)' };
  }
  if (pt.alertness >= 70) {
    return { label: '状态极佳', color: '#1F7A5C', bg: 'rgba(31,122,92,0.12)' };
  }
  if (pt.alertness >= 45) {
    return { label: '状态平稳', color: '#161615', bg: 'rgba(22,22,21,0.07)' };
  }
  return { label: '容易犯困', color: '#FF4D00', bg: 'rgba(255,77,0,0.12)' };
}

export function Oscilloscope72h({
  points,
  sleepBlocks,
  placements,
  naps,
  napPatches,
  nowHour,
  latestBedHour,
  anchorDateIso,
  isLiveTime = true,
  selectedDay,
  onSelectDay,
  onScrubNow,
  onApplyNapPatch,
}: Oscilloscope72hProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const sleepPatternId = `np-sleep-${uid}`;
  const areaGradId = `np-area-${uid}`;

  const [internalDay, setInternalDay] = useState<0 | 1 | 2>(() => getDayIndex(nowHour));
  const activeDay = selectedDay ?? internalDay;
  const setDay = (day: 0 | 1 | 2) => {
    setHoverT(null);
    if (onSelectDay) onSelectDay(day);
    else setInternalDay(day);
  };

  const [hoverT, setHoverT] = useState<number | null>(null);

  const windowStart = activeDay * 24;
  const windowEnd = windowStart + 24;

  const xOf = (t: number) =>
    PAD.left + (Math.max(0, Math.min(24, t - windowStart)) / 24) * PLOT_W;

  // 截取当前日 24h 点序列
  const dayPoints = useMemo(() => {
    return points.filter((p) => p.t >= windowStart - 0.01 && p.t <= windowEnd + 0.01);
  }, [points, windowStart, windowEnd]);

  const curvePts = useMemo(
    () => dayPoints.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) })),
    [dayPoints, windowStart]
  );

  const linePath = useMemo(() => buildSmoothPath(curvePts), [curvePts]);
  const areaPath = useMemo(() => buildAreaPath(curvePts), [curvePts]);

  const bandPath = useMemo(() => {
    if (dayPoints.length === 0) return '';
    const up = dayPoints.map((p) => ({ x: xOf(p.t), y: yOf(p.alertnessHigh) }));
    const lo = [...dayPoints].reverse().map((p) => ({ x: xOf(p.t), y: yOf(p.alertnessLow) }));
    return `${buildSmoothPath(up)} L ${lo.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`;
  }, [dayPoints, windowStart]);

  const lowAlertnessSegments = useMemo(() => {
    const segments: string[] = [];
    let current: Array<{ x: number; y: number }> = [];
    for (const p of dayPoints) {
      if (!p.isSleeping && p.alertness < 45) {
        current.push({ x: xOf(p.t), y: yOf(p.alertness) });
      } else if (current.length > 0) {
        if (current.length >= 2) segments.push(buildSmoothPath(current));
        current = [];
      }
    }
    if (current.length >= 2) segments.push(buildSmoothPath(current));
    return segments;
  }, [dayPoints, windowStart]);

  const clippedSleepBlocks = useMemo(() => {
    return sleepBlocks
      .filter((sb) => sb.end > windowStart && sb.start < windowEnd)
      .map((sb) => ({
        ...sb,
        visStart: Math.max(windowStart, sb.start),
        visEnd: Math.min(windowEnd, sb.end),
        fullDur: sb.end - sb.start,
      }));
  }, [sleepBlocks, windowStart, windowEnd]);

  const clippedNaps = useMemo(() => {
    return naps
      .map((n) => ({
        ...n,
        endHour: n.start_hour + n.duration_min / 60,
      }))
      .filter((n) => n.endHour > windowStart && n.start_hour < windowEnd)
      .map((n) => ({
        ...n,
        visStart: Math.max(windowStart, n.start_hour),
        visEnd: Math.min(windowEnd, n.endHour),
      }));
  }, [naps, windowStart, windowEnd]);

  const dayNapPatches = useMemo(() => {
    return napPatches
      .filter((np) => np.start_hour >= windowStart && np.start_hour < windowEnd)
      .slice(0, 2);
  }, [napPatches, windowStart, windowEnd]);

  const lanedPlacements = useMemo(() => {
    const visible = placements
      .filter((p) => p.end_hour > windowStart && p.start_hour < windowEnd)
      .map((p) => ({
        ...p,
        visStart: Math.max(windowStart, p.start_hour),
        visEnd: Math.min(windowEnd, p.end_hour),
      }))
      .sort((a, b) => a.visStart - b.visStart);

    const laneEnd = [-Infinity, -Infinity];
    return visible.map((p) => {
      const gap = 0.25;
      const lane: 0 | 1 =
        laneEnd[0] + gap <= p.visStart ? 0 : laneEnd[1] + gap <= p.visStart ? 1 : 0;
      laneEnd[lane] = Math.max(laneEnd[lane], p.visEnd);
      const midHour = (p.visStart + p.visEnd) / 2;
      const midPt = findNearestPoint(dayPoints, midHour);
      return {
        placement: p,
        lane,
        midHour,
        midAlertness: midPt?.alertness ?? p.avgAlertness,
      };
    });
  }, [placements, dayPoints, windowStart, windowEnd]);

  const peakAlertnessDay = useMemo(() => {
    const awakePts = dayPoints.filter((p) => !p.isSleeping);
    if (awakePts.length === 0) return 0;
    return Math.round(Math.max(...awakePts.map((p) => p.alertness)));
  }, [dayPoints]);

  const showNowCursor = nowHour >= windowStart && nowHour < windowEnd;
  const nowPoint = useMemo(() => findNearestPoint(points, nowHour), [points, nowHour]);
  const showBedLine = latestBedHour >= windowStart && latestBedHour <= windowEnd;

  const hoverPoint = useMemo(
    () => (hoverT !== null ? findNearestPoint(dayPoints, hoverT) : null),
    [dayPoints, hoverT]
  );

  const activeTaskAtHover = useMemo(() => {
    if (hoverT === null) return null;
    return placements.find((p) => hoverT >= p.start_hour && hoverT <= p.end_hour) ?? null;
  }, [placements, hoverT]);

  const nowX = xOf(nowHour);
  const bedX = xOf(latestBedHour);
  const nearOverlap = showNowCursor && showBedLine && Math.abs(nowX - bedX) < 108;

  const nowBadgeW = 94;
  const nowBadgeX = Math.max(
    PAD.left + 2,
    Math.min(VIEW_W - PAD.right - nowBadgeW - 2, nowX - nowBadgeW / 2)
  );
  const nowBadgeY = 6;

  const bedBadgeW = 94;
  let bedBadgeX = Math.max(
    PAD.left + 2,
    Math.min(VIEW_W - PAD.right - bedBadgeW - 2, bedX - bedBadgeW / 2)
  );
  if (nearOverlap) {
    bedBadgeX =
      bedX >= nowX
        ? Math.min(VIEW_W - PAD.right - bedBadgeW - 2, nowBadgeX + nowBadgeW + 6)
        : Math.max(PAD.left + 2, nowBadgeX - bedBadgeW - 6);
  }
  const bedBadgeY = nearOverlap && Math.abs(bedBadgeX - nowBadgeX) < nowBadgeW ? 21 : 6;

  const handleSvgPointer = (clientX: number, rect: DOMRect, commit: boolean) => {
    const ratio = (clientX - rect.left) / rect.width;
    const svgX = ratio * VIEW_W;
    const localH = Math.max(0, Math.min(23.5, ((svgX - PAD.left) / PLOT_W) * 24));
    const t = Math.min(71.5, windowStart + localH);
    if (commit) onScrubNow(t);
    else setHoverT(t);
  };

  const tooltipData = useMemo(() => {
    if (hoverT === null || !hoverPoint) return null;
    const zone = zoneMeta(hoverPoint);
    const tipW = 186;
    const tipH = activeTaskAtHover ? 74 : 52;
    const cursorX = xOf(hoverPoint.t);
    const flipLeft = hoverPoint.t - windowStart > 14;
    const tipX = flipLeft
      ? Math.max(PAD.left + 6, cursorX - tipW - 10)
      : Math.min(VIEW_W - PAD.right - tipW - 6, cursorX + 10);
    const tipY = Math.max(
      PAD.top + 6,
      Math.min(AXIS_Y - tipH - 6, yOf(hoverPoint.alertness) - tipH / 2)
    );
    return {
      tipX,
      tipY,
      tipW,
      tipH,
      zone,
      dayLabel: dayTag(activeDay),
      clock: formatClock(hoverPoint.t),
      halfBand: Math.max(1, (hoverPoint.alertnessHigh - hoverPoint.alertnessLow) / 2),
    };
  }, [hoverT, hoverPoint, activeTaskAtHover, activeDay, windowStart]);

  const readoutPt = hoverPoint ?? (showNowCursor ? nowPoint : dayPoints[Math.floor(dayPoints.length / 2)] ?? nowPoint);

  return (
    <div className="np-glass-card space-y-3 p-3.5 sm:p-4">
      {/* 顶部标题与三段分页切换栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-bold text-[#161615]">精力分段走势图</h2>
          <p className="text-[11px] text-[#6E6C66]">切换今天 / 明天 / 后天，点击曲线可预演对应时刻</p>
        </div>

        {readoutPt && (() => {
          const zm = zoneMeta(readoutPt);
          return (
            <div className="flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 text-[11px] shadow-xs tabular-nums">
              <span className="text-[#6E6C66]">{formatDayClock(readoutPt.t)}</span>
              <span className="font-bold text-[#161615]">{readoutPt.alertness.toFixed(0)}%</span>
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                style={{ color: zm.color, backgroundColor: zm.bg }}
              >
                {zm.label}
              </span>
            </div>
          );
        })()}
      </div>

      {/* 三段窗口自由切换器 */}
      <div
        role="tablist"
        aria-label="选择查看日期"
        className="grid grid-cols-3 gap-1.5 rounded-2xl bg-black/[0.055] p-1"
      >
        {([0, 1, 2] as const).map((dayIdx) => {
          const active = activeDay === dayIdx;
          const label = anchorDateIso
            ? formatAnchorDayLabel(anchorDateIso, dayIdx)
            : dayTag(dayIdx);
          const hasNow = getDayIndex(nowHour) === dayIdx;
          return (
            <button
              key={dayIdx}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setDay(dayIdx)}
              className={`np-press flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[12px] font-semibold transition-all tabular-nums ${
                active
                  ? 'bg-[#161615] text-[#FAF9F6] shadow-xs'
                  : 'text-[#52504A] hover:text-[#161615]'
              }`}
            >
              <span>{label}</span>
              {hasNow && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    active ? 'bg-[#10B981]' : 'bg-[#254EDB]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 当前日 24 小时高精度 SVG 走势 */}
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="block w-full cursor-crosshair select-none"
        onMouseMove={(e) => handleSvgPointer(e.clientX, e.currentTarget.getBoundingClientRect(), false)}
        onMouseLeave={() => setHoverT(null)}
        onClick={(e) => handleSvgPointer(e.clientX, e.currentTarget.getBoundingClientRect(), true)}
      >
        <defs>
          <pattern
            id={sleepPatternId}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill="rgba(37, 78, 219, 0.06)" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(37, 78, 219, 0.16)" strokeWidth="1" />
          </pattern>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#254EDB" stopOpacity="0.14" />
            <stop offset="85%" stopColor="#254EDB" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#254EDB" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 三段精力区间背景 */}
        <rect
          x={PAD.left}
          y={yOf(100)}
          width={PLOT_W}
          height={yOf(70) - yOf(100)}
          rx={4}
          fill="#1F7A5C"
          fillOpacity={0.045}
        />
        <rect
          x={PAD.left}
          y={yOf(45)}
          width={PLOT_W}
          height={yOf(0) - yOf(45)}
          rx={4}
          fill="#FF4D00"
          fillOpacity={0.045}
        />

        {/* Y 轴参考线 */}
        {[
          { v: 100, label: '100%', dashed: false, stroke: 'rgba(22,22,21,0.08)' },
          { v: 70, label: '70%', dashed: true, stroke: 'rgba(31,122,92,0.34)' },
          { v: 45, label: '45%', dashed: true, stroke: 'rgba(255,77,0,0.34)' },
          { v: 0, label: '0%', dashed: false, stroke: 'rgba(22,22,21,0.12)' },
        ].map((tick) => (
          <g key={tick.v}>
            <line
              x1={PAD.left}
              y1={yOf(tick.v)}
              x2={VIEW_W - PAD.right}
              y2={yOf(tick.v)}
              stroke={tick.stroke}
              strokeWidth={1}
              strokeDasharray={tick.dashed ? '3 3' : undefined}
            />
            <text
              x={PAD.left - 6}
              y={yOf(tick.v) + 3.5}
              textAnchor="end"
              fill="#8C8980"
              fontSize={9.5}
              className="tabular-nums"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* 右侧状态文字 */}
        <text
          x={VIEW_W - PAD.right + 7}
          y={(yOf(100) + yOf(70)) / 2 + 3.5}
          fill="#1F7A5C"
          fontSize={10}
          fontWeight={600}
        >
          状态极佳
        </text>
        <text
          x={VIEW_W - PAD.right + 7}
          y={(yOf(70) + yOf(45)) / 2 + 3.5}
          fill="#6E6C66"
          fontSize={10}
          fontWeight={500}
        >
          状态平稳
        </text>
        <text
          x={VIEW_W - PAD.right + 7}
          y={(yOf(45) + yOf(0)) / 2 + 3.5}
          fill="#FF4D00"
          fontSize={10}
          fontWeight={600}
        >
          容易犯困
        </text>

        {/* X 轴 24 小时刻度（每 3 小时一格，清晰不拥挤） */}
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hr) => {
          const x = xOf(windowStart + hr);
          const isMajor = hr % 6 === 0;
          const label = hr === 24 ? '24:00' : formatClock(hr);
          return (
            <g key={hr}>
              <line
                x1={x}
                y1={PAD.top}
                x2={x}
                y2={AXIS_Y}
                stroke={isMajor ? 'rgba(22,22,21,0.06)' : 'rgba(22,22,21,0.025)'}
                strokeWidth={1}
              />
              <line
                x1={x}
                y1={AXIS_Y}
                x2={x}
                y2={AXIS_Y + (isMajor ? 5 : 3)}
                stroke={isMajor ? '#8C8980' : '#CCC9BE'}
                strokeWidth={1}
              />
              {isMajor && (
                <text
                  x={hr === 0 ? x + 2 : hr === 24 ? x - 2 : x}
                  y={AXIS_Y + 16}
                  textAnchor={hr === 0 ? 'start' : hr === 24 ? 'end' : 'middle'}
                  fill="#6E6C66"
                  fontSize={9.5}
                  fontWeight={500}
                  className="tabular-nums"
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {/* 当日睡眠窗 */}
        {clippedSleepBlocks.map((sb) => {
          const x1 = xOf(sb.visStart);
          const x2 = xOf(sb.visEnd);
          const w = Math.max(3, x2 - x1);
          return (
            <g key={sb.id}>
              <rect
                x={x1}
                y={PAD.top}
                width={w}
                height={PLOT_H}
                rx={4}
                fill={`url(#${sleepPatternId})`}
                stroke="#254EDB"
                strokeOpacity={0.22}
                strokeWidth={0.9}
              />
              {w >= 44 && (
                <g>
                  <rect
                    x={x1 + w / 2 - 27}
                    y={PAD.top + 12}
                    width={54}
                    height={17}
                    rx={8.5}
                    fill="#FAF9F6"
                    fillOpacity={0.94}
                    stroke="#254EDB"
                    strokeOpacity={0.3}
                    strokeWidth={0.8}
                  />
                  <text
                    x={x1 + w / 2}
                    y={PAD.top + 23.5}
                    textAnchor="middle"
                    fill="#254EDB"
                    fontSize={9}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    ☾ {sb.fullDur.toFixed(1)}h
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* 当日已安排小睡 */}
        {clippedNaps.map((n) => {
          const x1 = xOf(n.visStart);
          const x2 = xOf(n.visEnd);
          const w = Math.max(6, x2 - x1);
          return (
            <g key={n.id}>
              <rect
                x={x1}
                y={PAD.top}
                width={w}
                height={PLOT_H}
                rx={3}
                fill="#1F7A5C"
                fillOpacity={0.2}
                stroke="#1F7A5C"
                strokeWidth={1.1}
              />
              {w >= 20 && (
                <text
                  x={x1 + w / 2}
                  y={PAD.top + 14}
                  textAnchor="middle"
                  fill="#1F7A5C"
                  fontSize={8.5}
                  fontWeight={700}
                  className="tabular-nums"
                >
                  {n.duration_min}m
                </text>
              )}
            </g>
          );
        })}

        {/* 当日小睡推荐补丁 */}
        {dayNapPatches.map((np, i) => {
          const x1 = xOf(np.start_hour);
          const w = Math.max(8, xOf(np.start_hour + np.duration_min / 60) - x1);
          const cx = x1 + w / 2;
          const pillW = 86;
          const pillX = Math.max(
            PAD.left + 2,
            Math.min(VIEW_W - PAD.right - pillW - 2, cx - pillW / 2)
          );
          return (
            <g
              key={`${np.start_hour}-${i}`}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onApplyNapPatch(np);
              }}
            >
              <rect
                x={x1}
                y={PAD.top}
                width={w}
                height={PLOT_H}
                rx={3}
                fill="#1F7A5C"
                fillOpacity={0.1}
                stroke="#1F7A5C"
                strokeDasharray="2 2"
                strokeWidth={0.9}
              />
              <rect
                x={pillX}
                y={PAD.top + 34}
                width={pillW}
                height={18}
                rx={9}
                fill="#FAF9F6"
                stroke="#1F7A5C"
                strokeWidth={1}
              />
              <text
                x={pillX + pillW / 2}
                y={PAD.top + 46}
                textAnchor="middle"
                fill="#1F7A5C"
                fontSize={9}
                fontWeight={600}
                className="tabular-nums"
              >
                +小睡 {np.duration_min}分
              </text>
            </g>
          );
        })}

        {/* 自信带宽 + 主精力曲线 */}
        {bandPath && <path d={bandPath} fill="#254EDB" fillOpacity={0.09} />}
        {areaPath && <path d={areaPath} fill={`url(#${areaGradId})`} />}
        {linePath && <path d={linePath} fill="none" stroke="#161615" strokeWidth={2.2} />}
        {lowAlertnessSegments.map((seg, idx) => (
          <path key={idx} d={seg} fill="none" stroke="#FF4D00" strokeWidth={2.4} />
        ))}

        {/* 过劳提示光束 */}
        {lanedPlacements.map(({ placement: p, midHour, midAlertness }) => {
          if (p.fitStatus !== 'mismatch_risk') return null;
          const x1 = xOf(p.visStart);
          const w = Math.max(8, xOf(p.visEnd) - x1);
          const mx = xOf(midHour);
          const my = yOf(midAlertness);
          return (
            <g key={`beam-${p.taskId}`} className="pointer-events-none">
              <rect
                x={x1}
                y={my}
                width={w}
                height={Math.max(4, AXIS_Y - my)}
                fill="#FF4D00"
                fillOpacity={0.08}
              />
              <line
                x1={mx}
                y1={my}
                x2={mx}
                y2={AXIS_Y}
                stroke="#FF4D00"
                strokeWidth={1}
                strokeDasharray="2 2"
                strokeOpacity={0.65}
              />
              <circle cx={mx} cy={my} r={4} fill="#FAF9F6" stroke="#FF4D00" strokeWidth={2} />
            </g>
          );
        })}

        {/* 今晚建议入睡线 */}
        {showBedLine && (
          <g>
            <line
              x1={bedX}
              y1={PAD.top}
              x2={bedX}
              y2={AXIS_Y}
              stroke="#FF4D00"
              strokeWidth={1.5}
              strokeDasharray="3 2"
            />
            <rect
              x={bedBadgeX}
              y={bedBadgeY}
              width={bedBadgeW}
              height={17}
              rx={8.5}
              fill="#FAF9F6"
              stroke="#FF4D00"
              strokeWidth={1}
            />
            <text
              x={bedBadgeX + bedBadgeW / 2}
              y={bedBadgeY + 11.5}
              textAnchor="middle"
              fill="#FF4D00"
              fontSize={8.5}
              fontWeight={600}
              className="tabular-nums"
            >
              建议睡 {formatClock(latestBedHour)}
            </text>
          </g>
        )}

        {/* 当前时刻游标 */}
        {showNowCursor && (
          <g>
            <line x1={nowX} y1={PAD.top} x2={nowX} y2={AXIS_Y} stroke="#254EDB" strokeWidth={1.8} />
            {nowPoint && (
              <circle
                cx={nowX}
                cy={yOf(nowPoint.alertness)}
                r={4.5}
                fill="#FAF9F6"
                stroke="#254EDB"
                strokeWidth={2.2}
              />
            )}
            <rect x={nowBadgeX} y={nowBadgeY} width={nowBadgeW} height={17} rx={8.5} fill="#254EDB" />
            <text
              x={nowBadgeX + nowBadgeW / 2}
              y={nowBadgeY + 11.5}
              textAnchor="middle"
              fill="#FAF9F6"
              fontSize={8.5}
              fontWeight={600}
              className="tabular-nums"
            >
              {isLiveTime ? '现在' : '预演'} {formatClock(nowHour)} · {(nowPoint?.alertness ?? 0).toFixed(0)}%
            </text>
          </g>
        )}

        {/* 底部日程安排轨道 */}
        <line
          x1={PAD.left}
          y1={AXIS_Y + 24}
          x2={VIEW_W - PAD.right}
          y2={AXIS_Y + 24}
          stroke="rgba(22,22,21,0.08)"
          strokeWidth={1}
        />
        <text
          x={PAD.left - 6}
          y={AXIS_Y + 42}
          textAnchor="end"
          fill="#6E6C66"
          fontSize={9}
          fontWeight={600}
        >
          日程
        </text>
        <text x={VIEW_W - PAD.right + 7} y={AXIS_Y + 42} fill="#8C8980" fontSize={9}>
          当天安排
        </text>

        {lanedPlacements.map(({ placement: p, lane }) => {
          const x1 = xOf(p.visStart);
          const w = Math.max(18, xOf(p.visEnd) - x1);
          const y = AXIS_Y + 29 + lane * 22;
          const isRisk = p.fitStatus === 'mismatch_risk';
          const fill = isRisk ? '#FF4D00' : p.is_fixed ? '#161615' : '#254EDB';
          const prefix = p.is_fixed ? '固定·' : '';
          const maxChars = Math.max(2, Math.floor((w - 10) / 8.5));
          const shortTitle =
            p.title.length > maxChars
              ? `${p.title.slice(0, Math.max(1, maxChars - 1))}…`
              : p.title;
          const label =
            w >= 86 ? `${prefix}${shortTitle} ${p.avgAlertness}%` : `${prefix}${shortTitle}`;

          return (
            <g key={p.taskId}>
              <rect
                x={x1}
                y={y}
                width={w}
                height={18}
                rx={6}
                fill={fill}
                fillOpacity={p.is_fixed ? 0.9 : 0.84}
              />
              {w >= 26 && (
                <text
                  x={x1 + 6}
                  y={y + 12}
                  fill="#FAF9F6"
                  fontSize={8.5}
                  fontWeight={500}
                  className="tabular-nums"
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {/* 悬停读数卡片 */}
        {hoverPoint && tooltipData && (
          <g className="pointer-events-none">
            <line
              x1={xOf(hoverPoint.t)}
              y1={PAD.top}
              x2={xOf(hoverPoint.t)}
              y2={AXIS_Y}
              stroke="#8C8980"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
            <circle
              cx={xOf(hoverPoint.t)}
              cy={yOf(hoverPoint.alertness)}
              r={4}
              fill="#161615"
              stroke="#FAF9F6"
              strokeWidth={1.6}
            />
            <rect
              x={tooltipData.tipX}
              y={tooltipData.tipY}
              width={tooltipData.tipW}
              height={tooltipData.tipH}
              rx={10}
              fill="#FFFFFF"
              fillOpacity={0.94}
              stroke="rgba(22,22,21,0.14)"
              strokeWidth={1}
            />
            <text
              x={tooltipData.tipX + 10}
              y={tooltipData.tipY + 17}
              fill="#6E6C66"
              fontSize={9}
              fontWeight={600}
              className="tabular-nums"
            >
              {tooltipData.dayLabel} · {tooltipData.clock}
            </text>
            <text
              x={tooltipData.tipX + tooltipData.tipW - 10}
              y={tooltipData.tipY + 17}
              textAnchor="end"
              fill={tooltipData.zone.color}
              fontSize={9}
              fontWeight={600}
            >
              {tooltipData.zone.label}
            </text>
            <text
              x={tooltipData.tipX + 10}
              y={tooltipData.tipY + 38}
              fill="#161615"
              fontSize={12.5}
              fontWeight={700}
              className="tabular-nums"
            >
              精力 {hoverPoint.alertness.toFixed(0)}%
              <tspan fill="#8C8980" fontSize={9.5} fontWeight={500}>
                {' '}
                (上下浮动约 {tooltipData.halfBand.toFixed(0)}%)
              </tspan>
            </text>
            {activeTaskAtHover && (
              <>
                <line
                  x1={tooltipData.tipX + 10}
                  y1={tooltipData.tipY + 47}
                  x2={tooltipData.tipX + tooltipData.tipW - 10}
                  y2={tooltipData.tipY + 47}
                  stroke="rgba(22,22,21,0.08)"
                  strokeWidth={1}
                />
                <text
                  x={tooltipData.tipX + 10}
                  y={tooltipData.tipY + 62}
                  fill={activeTaskAtHover.fitStatus === 'mismatch_risk' ? '#FF4D00' : '#161615'}
                  fontSize={9}
                  fontWeight={600}
                >
                  {activeTaskAtHover.is_fixed ? '固定 · ' : '可调 · '}
                  {activeTaskAtHover.title.slice(0, 12)}
                </text>
              </>
            )}
          </g>
        )}
      </svg>

      {/* 当日摘要徽章与图例 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2 text-[11px] text-[#6E6C66]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[#161615]" /> 固定
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[#254EDB]" /> 可调
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[#FF4D00]" /> 易累 / 入睡线
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-[#1F7A5C]" /> 小睡
          </span>
        </div>
        <span className="font-semibold text-[#161615] tabular-nums">
          当日峰值 {peakAlertnessDay}% · {lanedPlacements.length} 项日程
        </span>
      </div>
    </div>
  );
}
