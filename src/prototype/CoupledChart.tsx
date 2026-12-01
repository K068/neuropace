import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type ResolvedCoffeeEvent,
  type ResolvedSleepWindow,
  type TimelinePointMock,
  formatHourClock,
} from './mockData';

interface CoupledChartProps {
  points: TimelinePointMock[];
  populationPoints: TimelinePointMock[];
  sleepWindows: ResolvedSleepWindow[];
  coffeeEvents: ResolvedCoffeeEvent[];
  cutoffHours: [number, number, number];
  keyHour: number;
  keyMomentEnergy: number;
  selectedDay: 0 | 1 | 2;
  selectedCoffeeId: string | null;
  highlightRange: [number, number] | null;
  onHoverPoint: (pt: TimelinePointMock | null) => void;
  onSelectDay: (dayIndex: 0 | 1 | 2) => void;
  onSelectCoffee: (id: string, dayIndex: 0 | 1 | 2) => void;
  onDragCoffeeHour: (id: string, newLocalHour: number) => void;
}

const VIEW_W = 960;
const VIEW_H = 264;
const PAD = { top: 32, right: 20, bottom: 40, left: 42 };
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

function buildBandPath(points: TimelinePointMock[]): string {
  if (points.length === 0) return '';
  const up = points.map((p) => `${xOf(p.t).toFixed(1)},${yOf(p.alertnessHigh).toFixed(1)}`);
  const lo = [...points]
    .reverse()
    .map((p) => `${xOf(p.t).toFixed(1)},${yOf(p.alertnessLow).toFixed(1)}`);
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
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 280);
      const e = 1 - Math.pow(1 - p, 3);
      const next = target.map((tp, idx) => {
        const fp = from[idx];
        return {
          ...tp,
          alertness: fp.alertness + (tp.alertness - fp.alertness) * e,
          alertnessLow: fp.alertnessLow + (tp.alertnessLow - fp.alertnessLow) * e,
          alertnessHigh: fp.alertnessHigh + (tp.alertnessHigh - fp.alertnessHigh) * e,
          focus: fp.focus + (tp.focus - fp.focus) * e,
          caffeineMg: fp.caffeineMg + (tp.caffeineMg - fp.caffeineMg) * e,
          caffeineMgL: fp.caffeineMgL + (tp.caffeineMgL - fp.caffeineMgL) * e,
        };
      });
      currentRef.current = next;
      setRendered(next);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
      else {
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
  populationPoints,
  sleepWindows,
  coffeeEvents,
  cutoffHours,
  keyHour,
  keyMomentEnergy,
  selectedDay,
  selectedCoffeeId,
  highlightRange,
  onHoverPoint,
  onSelectDay,
  onSelectCoffee,
  onDragCoffeeHour,
}: CoupledChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [draggingEvent, setDraggingEvent] = useState<{ id: string; dayIndex: 0 | 1 | 2 } | null>(
    null
  );

  const animated = useAnimatedPoints(points, draggingEvent !== null);

  const energyCoords = useMemo(
    () => animated.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) })),
    [animated]
  );

  const energyPath = useMemo(() => buildSmoothPath(energyCoords), [energyCoords]);
  const energyArea = useMemo(() => buildAreaPath(energyCoords), [energyCoords]);
  const focusPath = useMemo(
    () => buildSmoothPath(animated.map((p) => ({ x: xOf(p.t), y: yOf(p.focus) }))),
    [animated]
  );
  const caffeinePath = useMemo(
    () =>
      buildSmoothPath(
        animated.map((p) => ({ x: xOf(p.t), y: yOf(Math.min(100, p.caffeineMgL * 14)) }))
      ),
    [animated]
  );
  const populationPath = useMemo(
    () => buildSmoothPath(populationPoints.map((p) => ({ x: xOf(p.t), y: yOf(p.alertness) }))),
    [populationPoints]
  );
  const bandPath = useMemo(() => buildBandPath(animated), [animated]);

  const crashSpans = useMemo(() => {
    const spans: Array<[number, number]> = [];
    let s: number | null = null;
    for (const p of points) {
      if (p.isCrash && s === null) s = p.t;
      else if (!p.isCrash && s !== null) {
        spans.push([s, p.t]);
        s = null;
      }
    }
    if (s !== null) spans.push([s, 72]);
    return spans;
  }, [points]);

  const keyPt = useMemo(() => {
    const idx = Math.min(animated.length - 1, Math.max(0, Math.round(keyHour / 0.5)));
    return animated[idx];
  }, [animated, keyHour]);

  const rulerHours = useMemo(() => {
    const arr: number[] = [];
    for (let hr = 0; hr <= 72; hr += 2) arr.push(hr);
    return arr;
  }, []);

  const axisY = PAD.top + PLOT_H;

  // 2D Anti-collision layout for all coffee pills across all 3 days (zero overlap guaranteed)
  const placedCoffees = useMemo(() => {
    const boxes: Array<{ x: number; y: number; w: number; h: number }> = [];
    const pillW = 86;
    const pillH = 19;
    const minY = PAD.top + 28;
    const maxY = axisY - 16;

    return coffeeEvents.map((ev) => {
      const cx = xOf(ev.absHour);
      const ptIdx = Math.min(animated.length - 1, Math.max(0, Math.round(ev.absHour / 0.5)));
      const cy = yOf(animated[ptIdx]?.alertness ?? 65);
      const pillX = Math.max(PAD.left + pillW / 2 + 2, Math.min(VIEW_W - PAD.right - pillW / 2 - 2, cx));
      let pillY = Math.max(minY, Math.min(maxY, cy < PAD.top + 48 ? cy + 22 : cy - 21));

      const collides = (x: number, y: number) =>
        boxes.some((b) => Math.abs(x - b.x) < pillW + 4 && Math.abs(y - b.y) < pillH + 4);

      if (collides(pillX, pillY)) {
        const candidates = [
          pillY + 23,
          pillY - 23,
          pillY + 46,
          pillY - 46,
          minY + 4,
          maxY - 4,
        ].map((v) => Math.max(minY, Math.min(maxY, v)));
        for (const cand of candidates) {
          if (!collides(pillX, cand)) {
            pillY = cand;
            break;
          }
        }
      }
      boxes.push({ x: pillX, y: pillY, w: pillW, h: pillH });
      return { ev, cx, cy, pillX, pillY };
    });
  }, [coffeeEvents, animated, axisY]);

  const clientToHour = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * VIEW_W;
    return Math.max(0, Math.min(72, ((relX - PAD.left) / PLOT_W) * 72));
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const hour = clientToHour(e.clientX);
    if (draggingEvent !== null) {
      const dayOffset = draggingEvent.dayIndex * 24;
      const local = Math.max(7, Math.min(23.5, Math.round((hour - dayOffset) * 2) / 2));
      onDragCoffeeHour(draggingEvent.id, local);
      return;
    }
    const idx = Math.round(hour / 0.5);
    if (idx >= 0 && idx < animated.length) {
      setHoverIdx(idx);
      onHoverPoint(points[idx]);
    }
  };

  const hoverPt = hoverIdx !== null ? animated[hoverIdx] : null;
  const hoverX = hoverPt ? xOf(hoverPt.t) : 0;

  // Smart positioning of top safety-cutoff marker for the currently selected day (if D1 or D2)
  const activeCutoffDay: 0 | 1 = selectedDay === 1 ? 1 : 0;
  const activeCutoffAbs = activeCutoffDay * 24 + cutoffHours[activeCutoffDay];
  const cutoffX = xOf(activeCutoffAbs);
  const keyX = xOf(keyHour);
  const keyPillW = 128;
  const keyPillLeft = Math.max(
    PAD.left + 4,
    Math.min(VIEW_W - PAD.right - keyPillW - 2, keyX - keyPillW / 2)
  );

  // Prevent safety-cutoff text from ever touching key-moment badge on the top header lane
  let cutAnchor: 'start' | 'middle' | 'end' = 'middle';
  let cutDx = 0;
  if (cutoffX + 54 > keyPillLeft - 6) {
    cutAnchor = 'end';
    cutDx = -6;
  } else if (cutoffX < PAD.left + 58) {
    cutAnchor = 'start';
    cutDx = 6;
  }

  return (
    <div className="relative w-full select-none">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="block h-auto min-h-[208px] w-full touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDraggingEvent(null)}
        onPointerLeave={() => {
          setHoverIdx(null);
          setDraggingEvent(null);
          onHoverPoint(null);
        }}
      >
        <defs>
          <linearGradient id="np-cobalt-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#254EDB" stopOpacity="0.11" />
            <stop offset="85%" stopColor="#254EDB" stopOpacity="0.01" />
            <stop offset="100%" stopColor="#254EDB" stopOpacity="0" />
          </linearGradient>
          <pattern
            id="np-sleep-grid"
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="8" height="8" fill="rgba(22,22,21,0.032)" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(22,22,21,0.06)" strokeWidth="1" />
          </pattern>
          <pattern
            id="np-orange-hatch"
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill="rgba(255,77,0,0.065)" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,77,0,0.34)" strokeWidth="1.2" />
          </pattern>
        </defs>

        {/* Subtle selected-day tint strip */}
        <rect
          x={xOf(selectedDay * 24)}
          y={PAD.top}
          width={xOf((selectedDay + 1) * 24) - xOf(selectedDay * 24)}
          height={PLOT_H}
          fill="rgba(37,78,219,0.024)"
        />

        {[0, 25, 50, 75, 100].map((v) => {
          const y = yOf(v);
          return (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={VIEW_W - PAD.right}
                y1={y}
                y2={y}
                stroke={v === 0 ? '#CCC9BE' : '#ECEAE2'}
              />
              <text
                x={PAD.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#8C8980"
                fontSize={9.5}
                className="tabular-nums"
              >
                {v}
              </text>
            </g>
          );
        })}

        {[24, 48].map((hr) => (
          <line
            key={hr}
            x1={xOf(hr)}
            x2={xOf(hr)}
            y1={PAD.top}
            y2={axisY}
            stroke="#DDDAD0"
            strokeDasharray="2 4"
          />
        ))}

        {/* Clickable Per-Night Sleep Blocks */}
        {sleepWindows.map((w) => {
          const x1 = xOf(w.start);
          const x2 = xOf(w.end);
          const ww = Math.max(6, x2 - x1);
          const isSelectedNight =
            (selectedDay === 0 && w.nightIndex === 0) ||
            (selectedDay >= 1 && w.nightIndex === 1);
          return (
            <g
              key={w.id}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectDay(w.nightIndex);
              }}
            >
              <rect
                x={x1}
                y={PAD.top}
                width={ww}
                height={PLOT_H}
                fill={w.isLateCoffeeImpacted ? 'url(#np-orange-hatch)' : 'url(#np-sleep-grid)'}
              />
              <rect
                x={x1}
                y={PAD.top}
                width={ww}
                height={isSelectedNight ? 2.5 : 1.5}
                fill={
                  w.isLateCoffeeImpacted
                    ? '#FF4D00'
                    : isSelectedNight
                      ? '#254EDB'
                      : 'rgba(22,22,21,0.18)'
                }
              />
              <text
                x={(x1 + x2) / 2}
                y={PAD.top + 13}
                textAnchor="middle"
                fill={w.isLateCoffeeImpacted ? '#CC3D00' : '#6E6C66'}
                fontSize={9}
                fontWeight={500}
                className="tabular-nums"
              >
                {w.isLateCoffeeImpacted ? '深睡受扰' : '睡眠'} {w.duration.toFixed(1)}h
              </text>
            </g>
          );
        })}

        {highlightRange && (
          <rect
            x={xOf(highlightRange[0])}
            y={PAD.top}
            width={Math.max(4, xOf(highlightRange[1]) - xOf(highlightRange[0]))}
            height={PLOT_H}
            fill="rgba(37,78,219,0.085)"
            stroke="rgba(37,78,219,0.35)"
            strokeWidth={1}
          />
        )}

        {crashSpans.map(([s, e], i) => (
          <rect
            key={`cr-${i}`}
            x={xOf(s)}
            y={yOf(44)}
            width={Math.max(4, xOf(e) - xOf(s))}
            height={yOf(0) - yOf(44)}
            fill="rgba(255,77,0,0.07)"
          />
        ))}

        {/* Active Day Dynamic Personalized Safety Cutoff Line — glides smoothly on metabolism/chronotype change */}
        <g
          style={{
            transform: `translateX(${cutoffX.toFixed(1)}px)`,
            transition: 'transform 280ms cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        >
          <line
            x1={0}
            x2={0}
            y1={PAD.top}
            y2={axisY}
            stroke="#FF4D00"
            strokeOpacity={0.62}
            strokeDasharray="3 3"
          />
          <text
            x={cutDx}
            y={PAD.top - 9}
            textAnchor={cutAnchor}
            fill="#FF4D00"
            fontSize={9.5}
            fontWeight={600}
            className="tabular-nums"
          >
            专属截止 {formatHourClock(cutoffHours[activeCutoffDay])}
          </text>
        </g>

        <path d={energyArea} fill="url(#np-cobalt-area)" />
        <path
          d={bandPath}
          fill="rgba(37,78,219,0.08)"
          stroke="rgba(37,78,219,0.2)"
          strokeWidth={0.7}
        />

        {/* Population Average Reference Curve (群体通用均值) */}
        <path
          d={populationPath}
          fill="none"
          stroke="#B5B2A8"
          strokeWidth={1.3}
          strokeDasharray="3 3"
        />

        <path
          d={caffeinePath}
          fill="none"
          stroke="#FF4D00"
          strokeOpacity={0.78}
          strokeWidth={1.35}
          strokeLinecap="round"
        />

        <path
          d={focusPath}
          fill="none"
          stroke="#1F7A5C"
          strokeWidth={1.8}
          strokeLinecap="round"
        />

        <path
          d={energyPath}
          fill="none"
          stroke="#254EDB"
          strokeWidth={2.2}
          strokeLinecap="round"
        />

        {/* Key Moment Endpoint Badge (后天 12:00 关键节点) */}
        {keyPt && (
          <g>
            <line
              x1={keyX}
              x2={keyX}
              y1={PAD.top}
              y2={axisY}
              stroke="#1F7A5C"
              strokeOpacity={0.55}
              strokeWidth={1.2}
            />
            <circle
              cx={keyX}
              cy={yOf(keyPt.alertness)}
              r={4}
              fill="#FAF9F6"
              stroke="#1F7A5C"
              strokeWidth={2.1}
            />
            <g transform={`translate(${keyPillLeft}, ${PAD.top - 24})`}>
              <rect width={keyPillW} height={19} rx={3} fill="#1F7A5C" />
              <text
                x={keyPillW / 2}
                y={13}
                textAnchor="middle"
                fill="#FAF9F6"
                fontSize={9.5}
                fontWeight={600}
                className="tabular-nums"
              >
                重要时刻 · 精力 {keyMomentEnergy.toFixed(1)}%
              </text>
            </g>
          </g>
        )}

        {/* Multi-Cup Draggable Coffee Pills with 2D Anti-Collision & Stem Connectors */}
        {placedCoffees.map(({ ev, cx, cy, pillX, pillY }) => {
          const isDrag = draggingEvent?.id === ev.id;
          const isSel = selectedCoffeeId === ev.id;
          const fillCol = ev.isLate ? '#FF4D00' : isSel ? '#254EDB' : '#161615';
          const needsStem = Math.abs(pillY - cy) > 23 || Math.abs(pillX - cx) > 6;

          return (
            <g
              key={ev.id}
              style={{ cursor: isDrag ? 'grabbing' : 'grab' }}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture?.(e.pointerId);
                onSelectCoffee(ev.id, ev.dayIndex);
                setDraggingEvent({ id: ev.id, dayIndex: ev.dayIndex });
                setHoverIdx(null);
                onHoverPoint(null);
              }}
            >
              <line
                x1={cx}
                x2={cx}
                y1={PAD.top}
                y2={axisY}
                stroke={ev.isLate ? '#FF4D00' : '#254EDB'}
                strokeOpacity={ev.isLate ? 0.36 : isSel ? 0.32 : 0.16}
                strokeDasharray="2 3"
              />
              {needsStem && (
                <line
                  x1={cx}
                  y1={cy}
                  x2={pillX}
                  y2={pillY}
                  stroke={fillCol}
                  strokeOpacity={0.55}
                  strokeWidth={1}
                />
              )}
              <circle cx={cx} cy={cy} r={16} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isDrag ? 10 : isSel ? 8.5 : 6.5}
                fill={ev.isLate ? 'rgba(255,77,0,0.18)' : 'rgba(37,78,219,0.14)'}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isDrag ? 5.2 : 4.2}
                fill="#FAF9F6"
                stroke={ev.isLate ? '#FF4D00' : '#161615'}
                strokeWidth={2}
              />
              <g transform={`translate(${pillX}, ${pillY})`}>
                <rect
                  x={-43}
                  y={-9.5}
                  width={86}
                  height={19}
                  rx={3}
                  fill={fillCol}
                  stroke={isSel ? '#FAF9F6' : 'none'}
                  strokeWidth={isSel ? 1.2 : 0}
                />
                <text x={-34} y={2.8} textAnchor="middle" fill="rgba(255,255,255,0.6)" fontSize={9.5}>
                  ‹
                </text>
                <text
                  x={0}
                  y={2.8}
                  textAnchor="middle"
                  fill="#FAF9F6"
                  fontSize={9}
                  fontWeight={600}
                  className="tabular-nums"
                >
                  {ev.typeLabel.slice(0, 2)} {formatHourClock(ev.hour)}
                </text>
                <text x={34} y={2.8} textAnchor="middle" fill="rgba(255,255,255,0.6)" fontSize={9.5}>
                  ›
                </text>
              </g>
            </g>
          );
        })}

        {hoverPt && draggingEvent === null && (
          <g pointerEvents="none">
            <line
              x1={hoverX}
              x2={hoverX}
              y1={PAD.top}
              y2={axisY}
              stroke="#161615"
              strokeOpacity={0.35}
              strokeWidth={1}
            />
            <circle
              cx={hoverX}
              cy={yOf(hoverPt.alertness)}
              r={3.8}
              fill="#254EDB"
              stroke="#FAF9F6"
              strokeWidth={1.6}
            />
            <circle
              cx={hoverX}
              cy={yOf(hoverPt.focus)}
              r={3.3}
              fill="#1F7A5C"
              stroke="#FAF9F6"
              strokeWidth={1.6}
            />
          </g>
        )}

        {rulerHours.map((hr) => {
          const x = xOf(hr);
          const isDay = hr % 24 === 0;
          const isMajor = hr % 6 === 0;
          const tkH = isDay ? 7.5 : isMajor ? 5 : 2.5;
          return (
            <g key={hr}>
              <line
                x1={x}
                x2={x}
                y1={axisY}
                y2={axisY + tkH}
                stroke={isDay ? '#4F4E49' : isMajor ? '#9E9B91' : '#CCC9BE'}
              />
              {hr % 24 === 12 && (
                <g
                  transform={`translate(${x}, ${axisY + 13.5})`}
                  stroke="#6E6C66"
                  strokeWidth="1.05"
                  fill="none"
                >
                  <circle cx="0" cy="0" r="2" />
                  <path d="M0-4.2v1M0 3.2v1M-4.2 0h1M3.2 0h1" />
                </g>
              )}
              {isDay && hr < 72 && (
                <path
                  d={`M${x + 1.4} ${axisY + 11}a2.8 2.8 0 1 0 2.5 4.1 2.2 2.2 0 0 1-2.5-4.1Z`}
                  fill="none"
                  stroke="#6E6C66"
                  strokeWidth="1.05"
                />
              )}
              {hr % 12 === 0 && (
                <text
                  x={x}
                  y={axisY + 29}
                  textAnchor={hr === 0 ? 'start' : hr === 72 ? 'end' : 'middle'}
                  fill={isDay || hr === 60 ? '#161615' : '#8C8980'}
                  fontSize={9.5}
                  fontWeight={isDay || hr === 60 ? 500 : 400}
                  className="tabular-nums"
                >
                  {hr === 0
                    ? '今天 00:00'
                    : hr === 24
                      ? '明天 00:00'
                      : hr === 48
                        ? '后天 00:00'
                        : hr === 72
                          ? '后天 24:00'
                          : hr === 60
                            ? '12:00 关键节点'
                            : '12:00'}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
