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
  onScrubNow: (hour: number) => void;
  onApplyNapPatch: (patch: NapPatchRecommendation) => void;
}

const VIEW_W = 920;
const VIEW_H = 316;
const PAD = { top: 38, right: 68, bottom: 84, left: 40 };
const PLOT_W = VIEW_W - PAD.left - PAD.right;
const PLOT_H = VIEW_H - PAD.top - PAD.bottom;
const AXIS_Y = PAD.top + PLOT_H;

function xOf(t: number): number {
  return PAD.left + (Math.max(0, Math.min(72, t)) / 72) * PLOT_W;
}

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

function buildSmoothBandPath(pts: TimelinePoint[]): string {
  if (pts.length === 0) return '';
  const up = pts.map((p) => ({ x: xOf(p.t), y: yOf(p.alertnessHigh) }));
  const lo = [...pts].reverse().map((p) => ({ x: xOf(p.t), y: yOf(p.alertnessLow) }));
  return `${buildSmoothPath(up)} L ${lo.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`;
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
  onScrubNow,
  onApplyNapPatch,
}: Oscilloscope72hProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const sleepPatternId = `np-sleep-${uid}`;
  const areaGradId = `np-area-${uid}`;

  const [hoverT, setHoverT] = useState<number | null>(null);

  const sampled = useMemo(() => {
    const step = Math.max(1, Math.floor(points.length / 180));
    return points.filter((_, idx) => idx % step === 0 || idx === points.length - 1);
  }, [points]);

  const curvePts = useMemo(
    () => sampled.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) })),
    [sampled]
  );

  const linePath = useMemo(() => buildSmoothPath(curvePts), [curvePts]);
  const areaPath = useMemo(() => buildAreaPath(curvePts), [curvePts]);
  const bandPath = useMemo(() => buildSmoothBandPath(sampled), [sampled]);

  const lowAlertnessSegments = useMemo(() => {
    const segments: string[] = [];
    let current: Array<{ x: number; y: number }> = [];
    for (const p of sampled) {
      if (!p.isSleeping && p.alertness < 45) {
        current.push({ x: xOf(p.t), y: yOf(p.alertness) });
      } else if (current.length > 0) {
        if (current.length >= 2) segments.push(buildSmoothPath(current));
        current = [];
      }
    }
    if (current.length >= 2) segments.push(buildSmoothPath(current));
    return segments;
  }, [sampled]);

  const lanedPlacements = useMemo(() => {
    const sorted = [...placements].sort((a, b) => a.start_hour - b.start_hour);
    const laneEnd = [-Infinity, -Infinity];
    return sorted.map((p) => {
      const gap = 0.3;
      const lane: 0 | 1 =
        laneEnd[0] + gap <= p.start_hour ? 0 : laneEnd[1] + gap <= p.start_hour ? 1 : 0;
      laneEnd[lane] = Math.max(laneEnd[lane], p.end_hour);
      const midHour = (p.start_hour + p.end_hour) / 2;
      const midPt = findNearestPoint(points, midHour);
      return {
        placement: p,
        lane,
        midHour,
        midAlertness: midPt?.alertness ?? p.avgAlertness,
      };
    });
  }, [placements, points]);

  const nowPoint = useMemo(() => findNearestPoint(points, nowHour), [points, nowHour]);
  const hoverPoint = useMemo(
    () => (hoverT !== null ? findNearestPoint(points, hoverT) : null),
    [points, hoverT]
  );

  const activeTaskAtHover = useMemo(() => {
    if (hoverT === null) return null;
    return placements.find((p) => hoverT >= p.start_hour && hoverT <= p.end_hour) ?? null;
  }, [placements, hoverT]);

  const nowX = xOf(nowHour);
  const bedX = xOf(latestBedHour);
  const nearOverlap = Math.abs(nowX - bedX) < 118;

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
    const t = Math.max(0, Math.min(71.5, ((svgX - PAD.left) / PLOT_W) * 72));
    if (commit) onScrubNow(t);
    else setHoverT(t);
  };

  const tooltipData = useMemo(() => {
    if (hoverT === null || !hoverPoint) return null;
    const zone = zoneMeta(hoverPoint);
    const tipW = 198;
    const tipH = activeTaskAtHover ? 76 : 54;
    const cursorX = xOf(hoverPoint.t);
    const flipLeft = hoverPoint.t > 44;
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
      dayLabel: dayTag(getDayIndex(hoverPoint.t)),
      clock: formatClock(hoverPoint.t),
      halfBand: Math.max(1, (hoverPoint.alertnessHigh - hoverPoint.alertnessLow) / 2),
    };
  }, [hoverT, hoverPoint, activeTaskAtHover]);

  return (
    <div className="np-glass-card p-4">
      {/* 顶部标题与即时状态读数 */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-bold text-[#161615]">未来三天精力走势</h2>
          <p className="text-[11px] text-[#6E6C66]">点击曲线任意位置，可预演对应时刻的状态</p>
        </div>
        {(hoverPoint ?? nowPoint) && (() => {
          const pt = (hoverPoint ?? nowPoint)!;
          const zm = zoneMeta(pt);
          return (
            <div className="flex items-center gap-2 rounded-full bg-white/75 px-3 py-1 text-[11px] shadow-xs tabular-nums">
              <span className="text-[#6E6C66]">{formatDayClock(pt.t)}</span>
              <span className="font-bold text-[#161615]">精力 {pt.alertness.toFixed(0)}%</span>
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
            <rect width="7" height="7" fill="rgba(37, 78, 219, 0.05)" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(37, 78, 219, 0.14)" strokeWidth="1" />
          </pattern>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#254EDB" stopOpacity="0.12" />
            <stop offset="85%" stopColor="#254EDB" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#254EDB" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 三段语义精力分区背景 */}
        <rect
          x={PAD.left}
          y={yOf(100)}
          width={PLOT_W}
          height={yOf(70) - yOf(100)}
          rx={4}
          fill="#1F7A5C"
          fillOpacity={0.04}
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

        {/* 左侧 Y 轴刻度与阈值线 */}
        {[
          { v: 100, label: '100%', dashed: false, stroke: 'rgba(22,22,21,0.08)' },
          { v: 70, label: '70%', dashed: true, stroke: 'rgba(31,122,92,0.32)' },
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
              y={yOf(tick.v) + 3}
              textAnchor="end"
              fill="#8C8980"
              fontSize={9}
              className="tabular-nums"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* 右侧语义区标签 */}
        <text
          x={VIEW_W - PAD.right + 8}
          y={(yOf(100) + yOf(70)) / 2 + 3}
          fill="#1F7A5C"
          fontSize={9.5}
          fontWeight={600}
        >
          状态极佳
        </text>
        <text
          x={VIEW_W - PAD.right + 8}
          y={(yOf(70) + yOf(45)) / 2 + 3}
          fill="#6E6C66"
          fontSize={9.5}
          fontWeight={500}
        >
          状态平稳
        </text>
        <text
          x={VIEW_W - PAD.right + 8}
          y={(yOf(45) + yOf(0)) / 2 + 3}
          fill="#FF4D00"
          fontSize={9.5}
          fontWeight={600}
        >
          容易犯困
        </text>

        {/* 日期分隔线与顶部标签 */}
        {[0, 24, 48, 72].map((hr, idx) => (
          <g key={hr}>
            <line
              x1={xOf(hr)}
              y1={PAD.top}
              x2={xOf(hr)}
              y2={AXIS_Y}
              stroke="rgba(22,22,21,0.1)"
              strokeWidth={1}
            />
            {idx < 3 && (
              <text
                x={xOf(hr) + 8}
                y={PAD.top + 12}
                fill="#161615"
                fontSize={10}
                fontWeight={600}
                className="tabular-nums"
              >
                {anchorDateIso
                  ? formatAnchorDayLabel(anchorDateIso, idx as 0 | 1 | 2)
                  : dayTag(idx as 0 | 1 | 2)}
              </text>
            )}
          </g>
        ))}

        {/* X 轴时钟标尺 */}
        {Array.from({ length: 25 }).map((_, i) => {
          const hr = i * 3;
          const isMajor = hr % 6 === 0;
          const x = xOf(hr);
          const clock = formatClock(hr);
          const showLabel = isMajor && hr < 72;
          return (
            <g key={hr}>
              <line
                x1={x}
                y1={AXIS_Y}
                x2={x}
                y2={AXIS_Y + (isMajor ? 5 : 3)}
                stroke={isMajor ? '#8C8980' : '#CCC9BE'}
                strokeWidth={1}
              />
              {showLabel && (
                <text
                  x={hr === 0 ? x + 2 : x}
                  y={AXIS_Y + 15}
                  textAnchor={hr === 0 ? 'start' : 'middle'}
                  fill={hr % 24 === 0 ? '#161615' : '#6E6C66'}
                  fontSize={8.5}
                  fontWeight={hr % 24 === 0 ? 600 : 400}
                  className="tabular-nums"
                >
                  {clock}
                </text>
              )}
            </g>
          );
        })}

        {/* 睡眠休息窗口 */}
        {sleepBlocks.map((sb) => {
          const x1 = xOf(sb.start);
          const x2 = xOf(sb.end);
          const w = Math.max(2, x2 - x1);
          const durH = sb.end - sb.start;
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
                strokeOpacity={0.2}
                strokeWidth={0.8}
              />
              {w >= 46 && (
                <g>
                  <rect
                    x={x1 + w / 2 - 26}
                    y={PAD.top + 18}
                    width={52}
                    height={16}
                    rx={8}
                    fill="#FAF9F6"
                    fillOpacity={0.92}
                    stroke="#254EDB"
                    strokeOpacity={0.3}
                    strokeWidth={0.8}
                  />
                  <text
                    x={x1 + w / 2}
                    y={PAD.top + 29}
                    textAnchor="middle"
                    fill="#254EDB"
                    fontSize={8.5}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    ☾ {durH.toFixed(1)}h
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* 已添加小睡 */}
        {naps.map((n) => {
          const x1 = xOf(n.start_hour);
          const x2 = xOf(n.start_hour + n.duration_min / 60);
          return (
            <rect
              key={n.id}
              x={x1}
              y={PAD.top}
              width={Math.max(4, x2 - x1)}
              height={PLOT_H}
              rx={3}
              fill="#1F7A5C"
              fillOpacity={0.18}
              stroke="#1F7A5C"
              strokeWidth={1}
            />
          );
        })}

        {/* 建议午间小睡补丁 */}
        {napPatches.slice(0, 2).map((np, i) => {
          const x1 = xOf(np.start_hour);
          const w = Math.max(6, xOf(np.start_hour + np.duration_min / 60) - x1);
          const cx = x1 + w / 2;
          const pillW = 82;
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
                fillOpacity={0.09}
                stroke="#1F7A5C"
                strokeDasharray="2 2"
                strokeWidth={0.9}
              />
              <rect
                x={pillX}
                y={PAD.top + 38}
                width={pillW}
                height={18}
                rx={9}
                fill="#FAF9F6"
                stroke="#1F7A5C"
                strokeWidth={1}
              />
              <text
                x={pillX + pillW / 2}
                y={PAD.top + 50}
                textAnchor="middle"
                fill="#1F7A5C"
                fontSize={8.5}
                fontWeight={600}
                className="tabular-nums"
              >
                +20分小睡 +{np.alertnessGainAfter2h}%
              </text>
            </g>
          );
        })}

        {/* 浮动区间与主精力曲线 */}
        {bandPath && <path d={bandPath} fill="#254EDB" fillOpacity={0.09} />}
        {areaPath && <path d={areaPath} fill={`url(#${areaGradId})`} />}
        {linePath && <path d={linePath} fill="none" stroke="#161615" strokeWidth={2} />}
        {lowAlertnessSegments.map((seg, idx) => (
          <path key={idx} d={seg} fill="none" stroke="#FF4D00" strokeWidth={2.2} />
        ))}

        {/* 安排太累的联动提示光束 */}
        {lanedPlacements.map(({ placement: p, midHour, midAlertness }) => {
          if (p.fitStatus !== 'mismatch_risk') return null;
          const x1 = xOf(p.start_hour);
          const w = Math.max(8, xOf(p.end_hour) - x1);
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
        <line
          x1={bedX}
          y1={PAD.top}
          x2={bedX}
          y2={AXIS_Y}
          stroke="#FF4D00"
          strokeWidth={1.4}
          strokeDasharray="3 2"
        />
        <g>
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

        {/* 当前时刻游标 */}
        <line x1={nowX} y1={PAD.top} x2={nowX} y2={AXIS_Y} stroke="#254EDB" strokeWidth={1.6} />
        {nowPoint && (
          <circle
            cx={nowX}
            cy={yOf(nowPoint.alertness)}
            r={4.2}
            fill="#FAF9F6"
            stroke="#254EDB"
            strokeWidth={2.2}
          />
        )}
        <g>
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

        {/* 底部圆角双层「日程安排」轨道 */}
        <line
          x1={PAD.left}
          y1={AXIS_Y + 23}
          x2={VIEW_W - PAD.right}
          y2={AXIS_Y + 23}
          stroke="rgba(22,22,21,0.08)"
          strokeWidth={1}
        />
        <text
          x={PAD.left - 6}
          y={AXIS_Y + 41}
          textAnchor="end"
          fill="#6E6C66"
          fontSize={8.5}
          fontWeight={600}
        >
          日程
        </text>
        <text x={VIEW_W - PAD.right + 8} y={AXIS_Y + 41} fill="#8C8980" fontSize={8.5}>
          固定 / 可调
        </text>

        {lanedPlacements.map(({ placement: p, lane }) => {
          const x1 = xOf(p.start_hour);
          const w = Math.max(14, xOf(p.end_hour) - x1);
          const y = AXIS_Y + 28 + lane * 22;
          const isRisk = p.fitStatus === 'mismatch_risk';
          const fill = isRisk ? '#FF4D00' : p.is_fixed ? '#161615' : '#254EDB';
          const prefix = p.is_fixed ? '固定·' : '';
          const maxChars = Math.max(2, Math.floor((w - 10) / 8.5));
          const shortTitle =
            p.title.length > maxChars
              ? `${p.title.slice(0, Math.max(1, maxChars - 1))}…`
              : p.title;
          const label =
            w >= 82 ? `${prefix}${shortTitle} ${p.avgAlertness}%` : `${prefix}${shortTitle}`;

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
              {w >= 28 && (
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

        {/* 悬停毛玻璃卡片 */}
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
              fillOpacity={0.92}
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
                (约 ±{tooltipData.halfBand.toFixed(0)}%)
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

      {/* 极简圆角图例 */}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#6E6C66]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#161615]" /> 固定日程
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#254EDB]" /> 可调待办
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#FF4D00]" /> 安排太累 / 建议入睡线
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1F7A5C]" /> 20分小睡建议（点击添加）
        </span>
      </div>
    </div>
  );
}
