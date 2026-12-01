import { Eye, EyeOff, Moon, Plus, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatSimTime } from '../core/simulator';
import type {
  EffortBlock,
  EnergyModulatorEvent,
  ModulatorKind,
  SimulationResult,
  SleepBlock,
} from '../core/types';

interface CoupledTimelineChartProps {
  result: SimulationResult;
  baselineResult?: SimulationResult | null;
  sleepBlocks: SleepBlock[];
  modulators: EnergyModulatorEvent[];
  effortBlocks: EffortBlock[];
  examTime: number;
  selectedProbeTime?: number | null;
  onMoveModulator?: (id: string, newTime: number) => void;
  onRemoveModulator?: (id: string) => void;
  onDropNewModulator?: (catalogId: string, time: number) => void;
  onUpdateSleepBlock?: (id: string, start: number, end: number) => void;
  onAddSleepBlock?: () => void;
  onRemoveSleepBlock?: (id: string) => void;
  onUpdateEffortBlock?: (id: string, patch: Partial<EffortBlock>) => void;
  onAddEffortBlock?: () => void;
  onRemoveEffortBlock?: (id: string) => void;
  onSelectProbeTime?: (time: number) => void;
}

const CHART_W = 980;
const CHART_H = 398;
const PAD_L = 48;
const PAD_R = 48;
const PAD_T = 36;
const PAD_B = 50;
const INNER_W = CHART_W - PAD_L - PAD_R;
const INNER_H = CHART_H - PAD_T - PAD_B;
const TOTAL_HOURS = 72;

const MODULATOR_STYLE: Record<
  ModulatorKind,
  { icon: string; stroke: string; fill: string; text: string }
> = {
  caffeine: { icon: '☕', stroke: '#f59e0b', fill: '#1e1b18', text: '#fcd34d' },
  nap: { icon: '😴', stroke: '#818cf8', fill: '#17153b', text: '#c7d2fe' },
  bright_light: { icon: '☀️', stroke: '#22d3ee', fill: '#082f49', text: '#a5f3fc' },
  blue_light: { icon: '📱', stroke: '#fb7185', fill: '#3b0718', text: '#fecdd3' },
  heavy_meal: { icon: '🍜', stroke: '#fb923c', fill: '#2c1507', text: '#fed7aa' },
  exercise: { icon: '🏃', stroke: '#34d399', fill: '#052e16', text: '#a7f3d0' },
  stress: { icon: '🔥', stroke: '#c084fc', fill: '#2e1065', text: '#e9d5ff' },
};

/**
 * Catmull-Rom 样条转平滑 SVG 三次贝塞尔路径
 */
function toSmoothSvgPath(pts: Array<{ x: number; y: number }>, tension = 0.5): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
    const cp1x = p1.x + ((p2.x - p0.x) / 6) * tension * 2;
    const cp1y = p1.y + ((p2.y - p0.y) / 6) * tension * 2;
    const cp2x = p2.x - ((p3.x - p1.x) / 6) * tension * 2;
    const cp2y = p2.y - ((p3.y - p1.y) / 6) * tension * 2;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

type DragState =
  | { kind: 'mod'; id: string }
  | { kind: 'sleep-l'; id: string; origStart: number; origEnd: number }
  | { kind: 'sleep-r'; id: string; origStart: number; origEnd: number }
  | { kind: 'effort-l'; id: string; origStart: number; origEnd: number }
  | { kind: 'effort-r'; id: string; origStart: number; origEnd: number }
  | { kind: 'effort-move'; id: string; anchorT: number; origStart: number; origEnd: number }
  | null;

export function CoupledTimelineChart({
  result,
  baselineResult,
  sleepBlocks,
  modulators,
  effortBlocks,
  examTime,
  selectedProbeTime,
  onMoveModulator,
  onRemoveModulator,
  onDropNewModulator,
  onUpdateSleepBlock,
  onAddSleepBlock,
  onRemoveSleepBlock,
  onUpdateEffortBlock,
  onAddEffortBlock,
  onRemoveEffortBlock,
  onSelectProbeTime,
}: CoupledTimelineChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [showBand, setShowBand] = useState(true);
  const [showFatigue, setShowFatigue] = useState(true);
  const [showCaffeine, setShowCaffeine] = useState(true);

  const toX = (t: number) => PAD_L + (Math.max(0, Math.min(TOTAL_HOURS, t)) / TOTAL_HOURS) * INNER_W;
  const toY = (pct: number) => PAD_T + INNER_H - (Math.max(0, Math.min(100, pct)) / 100) * INNER_H;
  const maxCaf = Math.max(8, ...result.points.map((p) => p.caffeineMgL * 1.15));
  const toCafY = (mgL: number) =>
    PAD_T + INNER_H - (Math.max(0, Math.min(maxCaf, mgL)) / maxCaf) * (INNER_H * 0.72);

  const clientXToTime = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * CHART_W;
    const t = ((relX - PAD_L) / INNER_W) * TOTAL_HOURS;
    return Math.max(0, Math.min(TOTAL_HOURS, Number((Math.round(t * 4) / 4).toFixed(2))));
  };

  const { points } = result;
  const samplePts = points.filter((_, i) => i % 2 === 0 || i === points.length - 1);

  const alertnessPath = toSmoothSvgPath(
    samplePts.map((p) => ({ x: toX(p.t), y: toY(p.alertness) }))
  );
  const alertnessAreaPath =
    samplePts.length > 1
      ? `${alertnessPath} L ${toX(samplePts[samplePts.length - 1].t).toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} L ${toX(samplePts[0].t).toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} Z`
      : '';

  const retentionPath = toSmoothSvgPath(
    samplePts.map((p) => ({ x: toX(p.t), y: toY(p.retention) }))
  );

  const cafPath = toSmoothSvgPath(
    samplePts.map((p) => ({ x: toX(p.t), y: toCafY(p.caffeineMgL) }))
  );

  const cafAreaPath =
    samplePts.length > 1
      ? `${cafPath} L ${toX(samplePts[samplePts.length - 1].t).toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} L ${toX(samplePts[0].t).toFixed(1)} ${(PAD_T + INNER_H).toFixed(1)} Z`
      : '';

  const fatiguePath = toSmoothSvgPath(
    samplePts.map((p) => ({ x: toX(p.t), y: toY((p.fatigueF / 0.45) * 100) }))
  );

  const bandUpper = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(1)} ${toY(p.alertnessHigh).toFixed(1)}`)
    .join(' ');
  const bandLower = [...points]
    .reverse()
    .map((p) => `L ${toX(p.t).toFixed(1)} ${toY(p.alertnessLow).toFixed(1)}`)
    .join(' ');
  const bandPath = points.length > 1 ? `${bandUpper} ${bandLower} Z` : '';

  const baselineAlertPath = baselineResult
    ? toSmoothSvgPath(
        baselineResult.points
          .filter((_, i) => i % 2 === 0 || i === baselineResult.points.length - 1)
          .map((p) => ({ x: toX(p.t), y: toY(p.alertness) }))
      )
    : '';

  const baselineRetentionPath = baselineResult
    ? toSmoothSvgPath(
        baselineResult.points
          .filter((_, i) => i % 2 === 0 || i === baselineResult.points.length - 1)
          .map((p) => ({ x: toX(p.t), y: toY(p.retention) }))
      )
    : '';

  const hazardSpans: Array<{ start: number; end: number; kind: 'crash' | 'deepsleep' }> = [];
  for (const p of points) {
    const kind = p.isDeepSleepPenalty ? 'deepsleep' : p.isCrashZone ? 'crash' : null;
    if (!kind) continue;
    const prev = hazardSpans[hazardSpans.length - 1];
    if (prev && prev.kind === kind && p.t - prev.end <= 0.3) {
      prev.end = p.t + 0.25;
    } else {
      hazardSpans.push({ start: p.t, end: p.t + 0.25, kind });
    }
  }

  const hoverPoint =
    hoverTime !== null
      ? points[Math.min(points.length - 1, Math.max(0, Math.round(hoverTime / 0.25)))]
      : null;

  const examPoint =
    points[Math.min(points.length - 1, Math.max(0, Math.round(examTime / 0.25)))];

  const napSpans = modulators
    .filter((m) => m.kind === 'nap')
    .map((m) => ({
      id: m.id,
      start: m.time,
      end: Math.min(TOTAL_HOURS, m.time + (m.durationMin ?? 20) / 60),
    }));

  const handlePointerMove = (clientX: number) => {
    const t = clientXToTime(clientX);
    setHoverTime(t);
    if (!drag) return;

    if (drag.kind === 'mod') {
      onMoveModulator?.(drag.id, Math.max(0.5, Math.min(71.5, t)));
    } else if (drag.kind === 'sleep-l') {
      const nextStart = Math.max(0, Math.min(drag.origEnd - 2.0, Math.max(drag.origEnd - 12.0, t)));
      onUpdateSleepBlock?.(drag.id, nextStart, drag.origEnd);
    } else if (drag.kind === 'sleep-r') {
      const nextEnd = Math.min(TOTAL_HOURS, Math.max(drag.origStart + 2.0, Math.min(drag.origStart + 12.0, t)));
      onUpdateSleepBlock?.(drag.id, drag.origStart, nextEnd);
    } else if (drag.kind === 'effort-l') {
      const nextStart = Math.max(0, Math.min(drag.origEnd - 0.5, t));
      onUpdateEffortBlock?.(drag.id, { start: nextStart });
    } else if (drag.kind === 'effort-r') {
      const nextEnd = Math.min(TOTAL_HOURS, Math.max(drag.origStart + 0.5, t));
      onUpdateEffortBlock?.(drag.id, { end: nextEnd });
    } else if (drag.kind === 'effort-move') {
      const dur = drag.origEnd - drag.origStart;
      const delta = t - drag.anchorT;
      const nextStart = Math.max(0, Math.min(TOTAL_HOURS - dur, drag.origStart + delta));
      onUpdateEffortBlock?.(drag.id, {
        start: Number((Math.round(nextStart * 4) / 4).toFixed(2)),
        end: Number((Math.round((nextStart + dur) * 4) / 4).toFixed(2)),
      });
    }
  };

  return (
    <div
      className={`relative rounded-xl border transition-colors ${
        isDragOver
          ? 'border-cyan-400/80 bg-cyan-500/5'
          : 'border-cyan-500/20 bg-[#04070d]/90'
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/neuropace-modulator')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        setIsDragOver(false);
        const catalogId = e.dataTransfer.getData('application/neuropace-modulator');
        if (catalogId && onDropNewModulator) {
          e.preventDefault();
          onDropNewModulator(catalogId, Math.max(0.5, Math.min(71.5, clientXToTime(e.clientX))));
        }
      }}
    >
      {/* Inline Compact Instrument Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {onAddSleepBlock && (
            <button
              type="button"
              onClick={onAddSleepBlock}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-500/35 bg-indigo-500/15 px-2 py-1 font-medium text-indigo-200 transition hover:bg-indigo-500/25 cursor-pointer"
            >
              <Moon className="h-3 w-3" /> + 新增睡眠窗
            </button>
          )}
          {onAddEffortBlock && (
            <button
              type="button"
              onClick={onAddEffortBlock}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-1 font-medium text-emerald-200 transition hover:bg-emerald-500/25 cursor-pointer"
            >
              <Zap className="h-3 w-3" /> + 新增投入块
            </button>
          )}
          <span className="hidden text-[10px] text-slate-500 sm:inline">
            （图上可直接拖动睡眠/投入块边缘改时长，双击移除）
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBand((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
              showBand
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-800 bg-slate-900 text-slate-500'
            }`}
          >
            {showBand ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
            95%置信带
          </button>
          <button
            type="button"
            onClick={() => setShowFatigue((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
              showFatigue
                ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                : 'border-slate-800 bg-slate-900 text-slate-500'
            }`}
          >
            {showFatigue ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
            疲劳 F(t)
          </button>
          <button
            type="button"
            onClick={() => setShowCaffeine((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
              showCaffeine
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-slate-800 bg-slate-900 text-slate-500'
            }`}
          >
            {showCaffeine ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
            咖啡因
          </button>
        </div>
      </div>

      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-cyan-500/10 backdrop-blur-[1px]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/70 bg-slate-950/90 px-4 py-1.5 text-xs font-medium text-cyan-200 shadow-lg">
            <Plus className="h-3.5 w-3.5" /> 松手即可投放该调节事件，实时联立多维响应
          </span>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="w-full h-auto select-none touch-none cursor-crosshair"
        onPointerMove={(e) => handlePointerMove(e.clientX)}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => {
          setHoverTime(null);
          setDrag(null);
        }}
        onClick={(e) => {
          if (drag) return;
          if (onSelectProbeTime) {
            onSelectProbeTime(Math.max(0.5, Math.min(71.5, clientXToTime(e.clientX))));
          }
        }}
      >
        <defs>
          <linearGradient id="alertAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id="sleepGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#312e81" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="confBandGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="cafAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.01" />
          </linearGradient>
          <pattern
            id="hazardHatch"
            width="8"
            height="8"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="8"
              stroke="rgba(244, 63, 94, 0.36)"
              strokeWidth="2.2"
            />
          </pattern>
          <filter id="cyanGlow" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Sleep blocks with interactive left/right resize handles & double-click remove */}
        {sleepBlocks.map((s) => {
          const x1 = toX(s.start);
          const x2 = toX(s.end);
          const w = Math.max(6, x2 - x1);
          return (
            <g key={s.id} className="group">
              <rect
                x={x1}
                y={PAD_T}
                width={w}
                height={INNER_H}
                fill="url(#sleepGrad)"
                stroke="rgba(129, 140, 248, 0.32)"
                strokeDasharray="3 3"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onRemoveSleepBlock?.(s.id);
                }}
              />
              {/* Top pill badge */}
              <rect
                x={x1 + w / 2 - 34}
                y={PAD_T + 4}
                width={68}
                height={16}
                rx={8}
                fill="rgba(30, 27, 75, 0.85)"
                stroke="rgba(129, 140, 248, 0.45)"
                strokeWidth="0.8"
              />
              <text
                x={x1 + w / 2}
                y={PAD_T + 15}
                textAnchor="middle"
                fill="#c7d2fe"
                fontSize="9"
                fontWeight="600"
                className="tabular-nums"
              >
                🌙 {(s.end - s.start).toFixed(1)}h
              </text>
              {/* Left resize handle */}
              <rect
                x={x1 - 4}
                y={PAD_T}
                width={8}
                height={INNER_H}
                fill="transparent"
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({ kind: 'sleep-l', id: s.id, origStart: s.start, origEnd: s.end });
                }}
              />
              {/* Right resize handle */}
              <rect
                x={x2 - 4}
                y={PAD_T}
                width={8}
                height={INNER_H}
                fill="transparent"
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({ kind: 'sleep-r', id: s.id, origStart: s.start, origEnd: s.end });
                }}
              />
            </g>
          );
        })}

        {/* Nap windows */}
        {napSpans.map((n) => (
          <rect
            key={n.id}
            x={toX(n.start)}
            y={PAD_T}
            width={Math.max(4, toX(n.end) - toX(n.start))}
            height={INNER_H}
            fill="rgba(129, 140, 248, 0.22)"
          />
        ))}

        {/* Hazard zones */}
        {hazardSpans.map((hz, i) => {
          const x1 = toX(hz.start);
          const x2 = toX(hz.end);
          return (
            <g key={`${hz.kind}-${i}`}>
              <rect
                x={x1}
                y={PAD_T}
                width={Math.max(4, x2 - x1)}
                height={INNER_H}
                fill="url(#hazardHatch)"
              />
              <rect
                x={x1}
                y={PAD_T}
                width={Math.max(4, x2 - x1)}
                height={INNER_H}
                fill="rgba(244, 63, 94, 0.08)"
              />
            </g>
          );
        })}

        {/* Horizontal grid */}
        {[0, 25, 50, 75, 100].map((val) => {
          const y = toY(val);
          return (
            <g key={val}>
              <line
                x1={PAD_L}
                y1={y}
                x2={CHART_W - PAD_R}
                y2={y}
                stroke="rgba(148, 163, 184, 0.11)"
                strokeDasharray={val === 50 ? '4 4' : '2 4'}
              />
              <text
                x={PAD_L - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748b"
                fontSize="10"
                className="tabular-nums"
              >
                {val}%
              </text>
            </g>
          );
        })}

        {/* Right axis caffeine scale */}
        {showCaffeine &&
          [0, 2, 4, 6].map((mgL) => {
            if (mgL > maxCaf) return null;
            const y = toCafY(mgL);
            return (
              <text
                key={mgL}
                x={CHART_W - PAD_R + 7}
                y={y + 3}
                textAnchor="start"
                fill="#d97706"
                fontSize="9.5"
                className="tabular-nums"
              >
                {mgL} mg/L
              </text>
            );
          })}

        {/* Vertical 6-hour ticks */}
        {Array.from({ length: 13 }, (_, idx) => idx * 6).map((hour) => {
          const x = toX(hour);
          const isDayBoundary = hour % 24 === 0;
          const day = Math.floor(hour / 24) + 1;
          const hh = hour % 24;
          return (
            <g key={hour}>
              <line
                x1={x}
                y1={PAD_T}
                x2={x}
                y2={PAD_T + INNER_H}
                stroke={
                  isDayBoundary
                    ? 'rgba(56, 189, 248, 0.24)'
                    : 'rgba(148, 163, 184, 0.07)'
                }
                strokeWidth={isDayBoundary ? 1.2 : 0.8}
              />
              <text
                x={x}
                y={CHART_H - 24}
                textAnchor="middle"
                fill={isDayBoundary ? '#38bdf8' : '#64748b'}
                fontSize={isDayBoundary ? '10.5' : '9.5'}
                fontWeight={isDayBoundary ? '700' : '400'}
                className="tabular-nums"
              >
                {isDayBoundary ? `Day ${day} 00:00` : `${String(hh).padStart(2, '0')}:00`}
              </text>
            </g>
          );
        })}

        {/* Baseline ghost curves */}
        {baselineResult && (
          <g opacity={0.55}>
            <path
              d={baselineAlertPath}
              fill="none"
              stroke="#fb7185"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <path
              d={baselineRetentionPath}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          </g>
        )}

        {/* Alertness area glow & 95% confidence band */}
        {alertnessAreaPath && <path d={alertnessAreaPath} fill="url(#alertAreaGrad)" />}
        {showBand && bandPath && <path d={bandPath} fill="url(#confBandGrad)" />}

        {/* Cognitive Fatigue Reservoir F(t) */}
        {showFatigue && (
          <path
            d={fatiguePath}
            fill="none"
            stroke="#c084fc"
            strokeWidth="1.4"
            strokeDasharray="3 3"
            strokeOpacity="0.78"
          />
        )}

        {/* Caffeine concentration */}
        {showCaffeine && (
          <>
            {cafAreaPath && <path d={cafAreaPath} fill="url(#cafAreaGrad)" />}
            <path
              d={cafPath}
              fill="none"
              stroke="#f59e0b"
              strokeWidth="1.6"
              strokeOpacity="0.88"
            />
          </>
        )}

        {/* FSRS Retention curve */}
        <path d={retentionPath} fill="none" stroke="#10b981" strokeWidth="2.4" />

        {/* Alertness main curve */}
        <path
          d={alertnessPath}
          fill="none"
          stroke="#22d3ee"
          strokeWidth="2.6"
          filter="url(#cyanGlow)"
        />

        {/* Interactive Generic Effort Blocks along bottom effort track */}
        {effortBlocks.map((r) => {
          const x1 = toX(r.start);
          const x2 = toX(r.end);
          const w = Math.max(8, x2 - x1);
          const stroke = r.intensity >= 1.25 ? '#f59e0b' : '#34d399';
          const fill =
            r.intensity >= 1.25
              ? 'rgba(245, 158, 11, 0.34)'
              : 'rgba(16, 185, 129, 0.32)';
          return (
            <g key={r.id}>
              <rect
                x={x1}
                y={PAD_T + INNER_H - 13}
                width={w}
                height={12}
                rx={3}
                fill={fill}
                stroke={stroke}
                strokeWidth="1"
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({
                    kind: 'effort-move',
                    id: r.id,
                    anchorT: clientXToTime(e.clientX),
                    origStart: r.start,
                    origEnd: r.end,
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onRemoveEffortBlock?.(r.id);
                }}
              />
              {/* Left & right edge resize handles */}
              <rect
                x={x1 - 4}
                y={PAD_T + INNER_H - 15}
                width={7}
                height={15}
                fill="transparent"
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({ kind: 'effort-l', id: r.id, origStart: r.start, origEnd: r.end });
                }}
              />
              <rect
                x={x2 - 3}
                y={PAD_T + INNER_H - 15}
                width={7}
                height={15}
                fill="transparent"
                className="cursor-ew-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDrag({ kind: 'effort-r', id: r.id, origStart: r.start, origEnd: r.end });
                }}
              />
            </g>
          );
        })}

        {/* Exam DDL marker */}
        <g>
          <line
            x1={toX(examTime)}
            y1={PAD_T - 10}
            x2={toX(examTime)}
            y2={PAD_T + INNER_H}
            stroke="#34d399"
            strokeWidth="1.8"
            strokeDasharray="4 3"
          />
          <rect
            x={Math.min(CHART_W - PAD_R - 122, toX(examTime) - 58)}
            y={5}
            width="124"
            height="22"
            rx="6"
            fill="#064e3b"
            stroke="#34d399"
            strokeWidth="1"
          />
          <text
            x={Math.min(CHART_W - PAD_R - 60, toX(examTime) + 4)}
            y={19.5}
            textAnchor="middle"
            fill="#a7f3d0"
            fontSize="10"
            fontWeight="700"
            className="tabular-nums"
          >
            DDL 留存 {examPoint ? examPoint.retention.toFixed(1) : result.examRetention.toFixed(1)}%
          </text>
          {examPoint && (
            <circle
              cx={toX(examTime)}
              cy={toY(examPoint.retention)}
              r="5"
              fill="#10b981"
              stroke="#04070d"
              strokeWidth="2"
            />
          )}
        </g>

        {/* Selected KSS probe line */}
        {selectedProbeTime != null && (
          <line
            x1={toX(selectedProbeTime)}
            y1={PAD_T}
            x2={toX(selectedProbeTime)}
            y2={PAD_T + INNER_H}
            stroke="#c084fc"
            strokeWidth="1.5"
            strokeDasharray="2 3"
          />
        )}

        {/* Draggable Multi-Modal Modulator Pins */}
        {modulators.map((mod, idx) => {
          const st = MODULATOR_STYLE[mod.kind];
          const x = toX(mod.time);
          const rowOffset = (idx % 2) * 20;
          const y = PAD_T + INNER_H - 25 - rowOffset;
          const badgeText =
            mod.kind === 'caffeine'
              ? `${st.icon} ${mod.mg ?? 100}mg`
              : `${st.icon} ${mod.label.slice(0, 4)}`;
          const w = mod.kind === 'caffeine' ? 54 : 62;
          return (
            <g
              key={mod.id}
              transform={`translate(${x}, ${y})`}
              className="cursor-ew-resize"
              onPointerDown={(e) => {
                e.stopPropagation();
                setDrag({ kind: 'mod', id: mod.id });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onRemoveModulator?.(mod.id);
              }}
            >
              <line
                x1={0}
                y1={-(INNER_H - 25 - rowOffset)}
                x2={0}
                y2={13 + rowOffset}
                stroke={st.stroke}
                strokeOpacity={0.35}
                strokeDasharray="2 2"
              />
              <rect
                x={-w / 2}
                y={-11}
                width={w}
                height={19}
                rx={9.5}
                fill={drag?.kind === 'mod' && drag.id === mod.id ? '#334155' : st.fill}
                stroke={st.stroke}
                strokeWidth="1.25"
              />
              <text
                x={0}
                y={1.5}
                textAnchor="middle"
                fill={st.text}
                fontSize="9"
                fontWeight="700"
                className="tabular-nums"
              >
                {badgeText}
              </text>
            </g>
          );
        })}

        {/* Hover crosshair */}
        {hoverPoint && (
          <g className="pointer-events-none">
            <line
              x1={toX(hoverPoint.t)}
              y1={PAD_T}
              x2={toX(hoverPoint.t)}
              y2={PAD_T + INNER_H}
              stroke="rgba(226, 232, 240, 0.4)"
              strokeDasharray="3 3"
            />
            <circle
              cx={toX(hoverPoint.t)}
              cy={toY(hoverPoint.alertness)}
              r="4"
              fill="#22d3ee"
              stroke="#04070d"
              strokeWidth="1.5"
            />
            <circle
              cx={toX(hoverPoint.t)}
              cy={toY(hoverPoint.retention)}
              r="4"
              fill="#10b981"
              stroke="#04070d"
              strokeWidth="1.5"
            />
          </g>
        )}

        <text x={PAD_L} y={CHART_H - 7} fill="#64748b" fontSize="9.5">
          交互提示: 拖放右侧多维调节器；拖动睡眠窗边缘/底部投入块；双击任意色块或图标即可删除；点击空白处设 KSS 采样点
        </text>
      </svg>

      {/* Floating Telemetry Tooltip */}
      {hoverPoint && (
        <div
          className="pointer-events-none absolute top-11 z-20 rounded-xl border border-cyan-500/40 bg-slate-950/92 px-3 py-2 text-[11px] shadow-2xl backdrop-blur-md tabular-nums"
          style={{
            left: hoverPoint.t > 44 ? '16px' : undefined,
            right: hoverPoint.t <= 44 ? '16px' : undefined,
          }}
        >
          <div className="mb-1 flex items-center justify-between gap-4 border-b border-slate-800 pb-1">
            <span className="font-semibold text-cyan-300">
              {formatSimTime(hoverPoint.t)}
            </span>
            <span className="text-slate-400">
              {hoverPoint.isSleeping
                ? '主睡眠恢复'
                : hoverPoint.isReviewing
                  ? '高负荷投入中'
                  : '清醒/休整'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
            <span className="text-cyan-300">认知算力 A(t):</span>
            <span className="text-right font-semibold text-white">
              {hoverPoint.alertness.toFixed(1)}% ({hoverPoint.alertnessLow.toFixed(0)}–{hoverPoint.alertnessHigh.toFixed(0)}%)
            </span>
            <span className="text-emerald-300">知识留存 R(t):</span>
            <span className="text-right font-semibold text-white">
              {hoverPoint.retention.toFixed(1)}%
            </span>
            <span className="text-purple-300">认知疲劳储量 F(t):</span>
            <span className="text-right font-semibold text-white">
              {Math.round((hoverPoint.fatigueF / 0.45) * 100)}%
            </span>
            <span className="text-amber-300">咖啡因 / 多维Δ:</span>
            <span className="text-right font-semibold text-white">
              {hoverPoint.caffeineMgL.toFixed(1)} mg/L / {hoverPoint.modulatorDelta >= 0 ? '+' : ''}
              {(hoverPoint.modulatorDelta * 100).toFixed(0)}%
            </span>
            <span className="text-slate-300">慢性债 L / 节律振幅 R_C:</span>
            <span className="text-right font-semibold text-white">
              {hoverPoint.chronicDebtL >= 0 ? '+' : ''}
              {(hoverPoint.chronicDebtL * 100).toFixed(1)}% / {hoverPoint.circadianAmplitude.toFixed(2)}
            </span>
            <span className="text-slate-300">预测 KSS / PRC偏移:</span>
            <span className="text-right font-semibold text-white">
              {hoverPoint.predictedKss.toFixed(1)} / {hoverPoint.phaseShiftHours >= 0 ? '+' : ''}
              {hoverPoint.phaseShiftHours.toFixed(2)}h
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
