import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type CoffeeEventMock,
  type TimelinePointMock,
  type WindowBlockMock,
  formatDayClock,
  formatHourClock,
} from './mockData';

interface CoupledChartProps {
  points: TimelinePointMock[];
  baselinePoints: TimelinePointMock[];
  sleepWindows: WindowBlockMock[];
  studyWindows: WindowBlockMock[];
  coffeeEvents: CoffeeEventMock[];
  cutoffHour: number;
  examHour: number;
  stopLossEnabled: boolean;
  onDragCoffeeHour: (newHourOfDay: number) => void;
}

const VIEW_W = 920;
const VIEW_H = 336;
const PAD = { top: 36, right: 24, bottom: 44, left: 44 };
const PLOT_W = VIEW_W - PAD.left - PAD.right;
const PLOT_H = VIEW_H - PAD.top - PAD.bottom;

function xOf(t: number): number {
  return PAD.left + (t / 72) * PLOT_W;
}

function yOf(val: number): number {
  return PAD.top + PLOT_H - (Math.max(0, Math.min(100, val)) / 100) * PLOT_H;
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    if (i === 1) {
      d += ` L ${mx.toFixed(2)} ${my.toFixed(2)}`;
    } else {
      d += ` Q ${prev.x.toFixed(2)} ${prev.y.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
    }
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

function buildBandPath(points: TimelinePointMock[]): string {
  if (points.length === 0) return '';
  const up = points.map((p) => `${xOf(p.t).toFixed(2)},${yOf(p.alertnessHigh).toFixed(2)}`);
  const lo = [...points]
    .reverse()
    .map((p) => `${xOf(p.t).toFixed(2)},${yOf(p.alertnessLow).toFixed(2)}`);
  return `M ${up.join(' L ')} L ${lo.join(' L ')} Z`;
}

function useAnimatedPoints(target: TimelinePointMock[], immediate: boolean): TimelinePointMock[] {
  const [rendered, setRendered] = useState<TimelinePointMock[]>(target);
  const currentRef = useRef<TimelinePointMock[]>(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (immediate || currentRef.current.length !== target.length) {
      currentRef.current = target;
      setRendered(target);
      return;
    }

    const from = currentRef.current;
    const start = performance.now();
    const duration = 300;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = target.map((tp, idx) => {
        const fp = from[idx];
        return {
          ...tp,
          alertness: fp.alertness + (tp.alertness - fp.alertness) * eased,
          alertnessLow: fp.alertnessLow + (tp.alertnessLow - fp.alertnessLow) * eased,
          alertnessHigh: fp.alertnessHigh + (tp.alertnessHigh - fp.alertnessHigh) * eased,
          retention: fp.retention + (tp.retention - fp.retention) * eased,
        };
      });
      currentRef.current = next;
      setRendered(next);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setRendered(target);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, immediate]);

  return rendered;
}

export function CoupledChart({
  points,
  baselinePoints,
  sleepWindows,
  studyWindows,
  coffeeEvents,
  cutoffHour,
  examHour,
  stopLossEnabled,
  onDragCoffeeHour,
}: CoupledChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [draggingDay, setDraggingDay] = useState<number | null>(null);

  const animated = useAnimatedPoints(points, draggingDay !== null);

  const energyPath = useMemo(
    () => buildSmoothPath(animated.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) }))),
    [animated]
  );

  const memoryPath = useMemo(
    () => buildSmoothPath(animated.map((p) => ({ x: xOf(p.t), y: yOf(p.retention) }))),
    [animated]
  );

  const baselinePath = useMemo(
    () => buildSmoothPath(baselinePoints.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) }))),
    [baselinePoints]
  );

  const bandPath = useMemo(() => buildBandPath(animated), [animated]);

  const crashSpans = useMemo(() => {
    const spans: Array<{ start: number; end: number }> = [];
    let s: number | null = null;
    for (const p of points) {
      if (p.isCrash && s === null) s = p.t;
      else if (!p.isCrash && s !== null) {
        spans.push({ start: s, end: p.t });
        s = null;
      }
    }
    if (s !== null) spans.push({ start: s, end: 72 });
    return spans;
  }, [points]);

  const examPt = useMemo(() => {
    const idx = Math.min(animated.length - 1, Math.max(0, Math.round(examHour / 0.5)));
    return animated[idx];
  }, [animated, examHour]);

  const clientToHour = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * VIEW_W;
    return Math.max(0, Math.min(72, ((relX - PAD.left) / PLOT_W) * 72));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const hour = clientToHour(e.clientX);
    if (draggingDay !== null) {
      const dayOffset = (draggingDay - 1) * 24;
      const local = Math.max(8, Math.min(23.5, Math.round((hour - dayOffset) * 2) / 2));
      onDragCoffeeHour(local);
      return;
    }
    const idx = Math.round(hour / 0.5);
    if (idx >= 0 && idx < animated.length) setHoverIdx(idx);
  };

  const hoverPt = hoverIdx !== null ? animated[hoverIdx] : null;
  const hoverX = hoverPt ? xOf(hoverPt.t) : 0;
  const tipLeft = hoverPt ? hoverPt.t > 44 : false;

  const hoverStatusText = (p: TimelinePointMock) => {
    if (p.isSleeping) return '正在睡觉恢复';
    if (p.isCrash) return '严重犯困，别硬背';
    if (p.alertness >= 74) return '脑子很清醒，适合背书';
    if (p.isStudying) return '正在复习';
    return '状态平稳';
  };

  return (
    <div className="select-none">
      {/* Clean Legend Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#A1A1A6]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="inline-flex items-center gap-2">
            <span className="h-[3px] w-4 rounded-full bg-[#2997FF]" />
            精力状态
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-[3px] w-4 rounded-full bg-[#30D158]" />
            考试记忆保留
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-4 rounded-sm bg-[#2997FF]/20" />
            预测误差范围
          </span>
          {stopLossEnabled && (
            <span className="inline-flex items-center gap-2 text-[#6E6E73]">
              <span className="w-4 border-t border-dashed border-white/35" />
              原来熬夜的曲线
            </span>
          )}
        </div>
        <span className="text-[12px] text-[#6E6E73]">
          拖动图中的咖啡圆点，看看喝晚了会怎样
        </span>
      </div>

      {/* Main SVG Plot */}
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="block h-auto w-full touch-none"
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingDay(null)}
          onPointerLeave={() => {
            setHoverIdx(null);
            setDraggingDay(null);
          }}
        >
          {/* Minimal Horizontal Reference Lines */}
          {[0, 50, 100].map((v) => {
            const y = yOf(v);
            return (
              <g key={v}>
                <line
                  x1={PAD.left}
                  x2={VIEW_W - PAD.right}
                  y1={y}
                  y2={y}
                  stroke={v === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)'}
                />
                <text
                  x={PAD.left - 12}
                  y={y + 4}
                  textAnchor="end"
                  fill="#6E6E73"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {v}%
                </text>
              </g>
            );
          })}

          {/* Sleep Columns */}
          {sleepWindows.map((w) => {
            const x1 = xOf(w.start);
            const x2 = xOf(w.end);
            return (
              <g key={w.id}>
                <rect
                  x={x1}
                  y={PAD.top}
                  width={Math.max(4, x2 - x1)}
                  height={PLOT_H}
                  rx={6}
                  fill="rgba(255, 255, 255, 0.035)"
                />
                <text
                  x={(x1 + x2) / 2}
                  y={PAD.top + 16}
                  textAnchor="middle"
                  fill="#6E6E73"
                  fontSize={10.5}
                >
                  睡觉 {(w.end - w.start).toFixed(1)}h
                </text>
              </g>
            );
          })}

          {/* Crash Risk Tint */}
          {crashSpans.map((sp, i) => (
            <rect
              key={`cr-${i}`}
              x={xOf(sp.start)}
              y={yOf(44)}
              width={Math.max(4, xOf(sp.end) - xOf(sp.start))}
              height={yOf(0) - yOf(44)}
              fill="rgba(255, 69, 58, 0.09)"
            />
          ))}

          {/* Study Windows (quiet green bottom track) */}
          {studyWindows.map((w) => (
            <rect
              key={w.id}
              x={xOf(w.start)}
              y={PAD.top + PLOT_H - 6}
              width={Math.max(8, xOf(w.end) - xOf(w.start))}
              height={4}
              rx={2}
              fill="rgba(48, 209, 88, 0.45)"
            />
          ))}

          {/* Safe Coffee Cutoff Hairline */}
          <g>
            <line
              x1={xOf(cutoffHour)}
              x2={xOf(cutoffHour)}
              y1={PAD.top + 22}
              y2={PAD.top + PLOT_H}
              stroke="rgba(255, 159, 10, 0.38)"
              strokeDasharray="3 4"
            />
            <text
              x={xOf(cutoffHour) + 6}
              y={PAD.top + 32}
              fill="#D48B28"
              fontSize={10.5}
              className="tabular-nums"
            >
              最晚喝咖啡 {formatHourClock(cutoffHour)}
            </text>
          </g>

          {/* Confidence Band */}
          <path
            d={bandPath}
            fill="rgba(41, 151, 255, 0.13)"
          />

          {/* Ghost Baseline when Optimized */}
          {stopLossEnabled && (
            <path
              d={baselinePath}
              fill="none"
              stroke="rgba(255, 255, 255, 0.28)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          )}

          {/* Memory Retention Curve */}
          <path
            d={memoryPath}
            fill="none"
            stroke="#30D158"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Primary Energy Curve */}
          <path
            d={energyPath}
            fill="none"
            stroke="#2997FF"
            strokeWidth={2.6}
            strokeLinecap="round"
          />

          {/* Exam Milestone */}
          {examPt && (
            <g>
              <line
                x1={xOf(examHour)}
                x2={xOf(examHour)}
                y1={PAD.top}
                y2={PAD.top + PLOT_H}
                stroke="rgba(48, 209, 88, 0.55)"
                strokeWidth={1.4}
              />
              <circle
                cx={xOf(examHour)}
                cy={yOf(examPt.retention)}
                r={5}
                fill="#141416"
                stroke="#30D158"
                strokeWidth={2.4}
              />
              <g transform={`translate(${xOf(examHour) - 62}, ${PAD.top - 26})`}>
                <rect
                  width={124}
                  height={22}
                  rx={11}
                  fill="#1D1D1F"
                  stroke="rgba(48, 209, 88, 0.45)"
                />
                <text
                  x={62}
                  y={14.5}
                  textAnchor="middle"
                  fill="#30D158"
                  fontSize={11}
                  fontWeight={600}
                  className="tabular-nums"
                >
                  考试 · 记住 {examPt.retention.toFixed(0)}%
                </text>
              </g>
            </g>
          )}

          {/* Draggable Coffee Handles */}
          {coffeeEvents.map((ev) => {
            const cx = xOf(ev.hour);
            const ptIdx = Math.min(animated.length - 1, Math.max(0, Math.round(ev.hour / 0.5)));
            const cy = yOf(animated[ptIdx]?.alertness ?? 65);
            const dragging = draggingDay === ev.dayIndex;
            const ringColor = ev.isLate ? '#FF9F0A' : '#F5F5F7';
            const labelY = Math.max(PAD.top + 16, cy - 18);

            return (
              <g
                key={ev.id}
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                  setDraggingDay(ev.dayIndex);
                }}
              >
                <line
                  x1={cx}
                  x2={cx}
                  y1={cy}
                  y2={PAD.top + PLOT_H}
                  stroke={ev.isLate ? 'rgba(255,159,10,0.4)' : 'rgba(255,255,255,0.2)'}
                  strokeDasharray="2 3"
                />
                <circle cx={cx} cy={cy} r={18} fill="transparent" />
                {ev.isLate && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={dragging ? 13 : 10.5}
                    fill="rgba(255, 159, 10, 0.16)"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={dragging ? 7.5 : 6}
                  fill="#141416"
                  stroke={ringColor}
                  strokeWidth={2.4}
                />
                <g transform={`translate(${cx}, ${labelY})`}>
                  <rect
                    x={-44}
                    y={-12}
                    width={88}
                    height={20}
                    rx={10}
                    fill="#1D1D1F"
                    stroke={ev.isLate ? 'rgba(255, 159, 10, 0.5)' : 'rgba(255, 255, 255, 0.16)'}
                  />
                  <text
                    x={0}
                    y={1.5}
                    textAnchor="middle"
                    fill={ev.isLate ? '#FFB340' : '#F5F5F7'}
                    fontSize={10.5}
                    fontWeight={500}
                    className="tabular-nums"
                  >
                    咖啡 {formatHourClock(ev.hour)}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Hover Scrubber */}
          {hoverPt && draggingDay === null && (
            <g pointerEvents="none">
              <line
                x1={hoverX}
                x2={hoverX}
                y1={PAD.top}
                y2={PAD.top + PLOT_H}
                stroke="rgba(255, 255, 255, 0.28)"
              />
              <circle
                cx={hoverX}
                cy={yOf(hoverPt.alertness)}
                r={4.5}
                fill="#2997FF"
                stroke="#141416"
                strokeWidth={2}
              />
              <circle
                cx={hoverX}
                cy={yOf(hoverPt.retention)}
                r={4}
                fill="#30D158"
                stroke="#141416"
                strokeWidth={2}
              />
            </g>
          )}

          {/* X Axis Day Labels */}
          {[
            { h: 0, text: '第 1 天 00:00', anchor: 'start' as const },
            { h: 12, text: '中午', anchor: 'middle' as const },
            { h: 24, text: '第 2 天', anchor: 'middle' as const },
            { h: 36, text: '中午', anchor: 'middle' as const },
            { h: 48, text: '第 3 天', anchor: 'middle' as const },
            { h: 60, text: '考试', anchor: 'middle' as const },
            { h: 72, text: '结束', anchor: 'end' as const },
          ].map((tk) => (
            <text
              key={tk.h}
              x={xOf(tk.h)}
              y={PAD.top + PLOT_H + 24}
              textAnchor={tk.anchor}
              fill={tk.h % 24 === 0 || tk.h === 60 ? '#A1A1A6' : '#6E6E73'}
              fontSize={11.5}
              className="tabular-nums"
            >
              {tk.text}
            </text>
          ))}
        </svg>

        {/* Clean Hover Telemetry Card */}
        {hoverPt && draggingDay === null && (
          <div
            className="pointer-events-none absolute top-3 z-10 w-[196px] rounded-2xl border border-white/[0.12] bg-[#1D1D1F]/95 px-4 py-3 shadow-2xl"
            style={{
              left: tipLeft
                ? `calc(${(hoverX / VIEW_W) * 100}% - 210px)`
                : `calc(${(hoverX / VIEW_W) * 100}% + 14px)`,
              transition: 'left 80ms linear',
            }}
          >
            <div className="text-[13px] font-semibold text-[#F5F5F7] tabular-nums">
              {formatDayClock(hoverPt.t)}
            </div>
            <div className="mt-0.5 text-[12px] text-[#A1A1A6]">
              {hoverStatusText(hoverPt)}
            </div>
            <div className="mt-2.5 space-y-1 border-t border-white/[0.08] pt-2 text-[12.5px]">
              <div className="flex justify-between">
                <span className="text-[#A1A1A6]">精力状态</span>
                <span className="font-semibold text-[#2997FF] tabular-nums">
                  {hoverPt.alertness.toFixed(0)} 分
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1A6]">记忆保留</span>
                <span className="font-semibold text-[#30D158] tabular-nums">
                  {hoverPt.retention.toFixed(0)}%
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
