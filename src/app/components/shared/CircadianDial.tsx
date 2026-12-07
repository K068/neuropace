import { useId, useRef, useState } from 'react';
import type { StimulantDrinkItem } from '../../../core';
import { formatClock } from '../../utils/timeFormat';

interface CircadianDialProps {
  phi: number;
  nowHour: number;
  sleepStartHour: number;
  sleepHours: number;
  latestBedHour: number;
  stimulantEnabled: boolean;
  stimulantDrinks: StimulantDrinkItem[];
  stimulantCutoffHour: number | null;
  currentAlertness?: number;
  isLiveTime?: boolean;
  liveClockText?: string;
  size?: number;
  showLegend?: boolean;
  onScrubHour24?: (hour24: number) => void;
  onResetToNow?: () => void;
}

const CX = 148;
const CY = 148;
const TRACK_R = 92;

function polar(cx: number, cy: number, r: number, hour24: number): [number, number] {
  const angle = ((hour24 / 24) * 360 - 90) * (Math.PI / 180);
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

function strokeArcPath(cx: number, cy: number, r: number, startH: number, spanH: number): string {
  const span = Math.max(0.25, Math.min(14, spanH));
  const [x1, y1] = polar(cx, cy, r, startH);
  const [x2, y2] = polar(cx, cy, r, startH + span);
  const large = span > 12 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function uprightTextArcPath(
  cx: number,
  cy: number,
  r: number,
  startH: number,
  spanH: number
): string {
  const span = Math.max(0.5, Math.min(14, spanH));
  const mid24 = (((startH + span / 2) % 24) + 24) % 24;
  const isBottomHalf = mid24 > 6 && mid24 < 18;
  const large = span > 12 ? 1 : 0;
  if (isBottomHalf) {
    const [x1, y1] = polar(cx, cy, r, startH + span);
    const [x2, y2] = polar(cx, cy, r, startH);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 0 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  const [x1, y1] = polar(cx, cy, r, startH);
  const [x2, y2] = polar(cx, cy, r, startH + span);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function isInCircularSpan(hour: number, start: number, span: number): boolean {
  const diff = (((hour - start) % 24) + 24) % 24;
  return diff >= 0 && diff <= span;
}

function getPhaseBadge(
  now24: number,
  sleepStart: number,
  sleepHours: number,
  peakStart: number,
  dipStart: number,
  bed24: number
): { label: string; color: string; bg: string } {
  if (isInCircularSpan(now24, sleepStart, sleepHours)) {
    return { label: '夜间睡眠', color: '#254EDB', bg: 'rgba(37, 78, 219, 0.11)' };
  }
  const hoursUntilBed = (((bed24 - now24) % 24) + 24) % 24;
  if (hoursUntilBed > 0 && hoursUntilBed <= 1.5) {
    return { label: '快到睡觉点', color: '#FF4D00', bg: 'rgba(255, 77, 0, 0.12)' };
  }
  if (isInCircularSpan(now24, peakStart, 4.5)) {
    return { label: '精力高峰', color: '#1F7A5C', bg: 'rgba(31, 122, 92, 0.12)' };
  }
  if (isInCircularSpan(now24, dipStart, 2.0)) {
    return { label: '午后易困', color: '#B45309', bg: 'rgba(217, 119, 6, 0.13)' };
  }
  return { label: '状态平稳', color: '#161615', bg: 'rgba(22, 22, 21, 0.065)' };
}

function formatBedCountdown(now24: number, bed24: number, isSleeping: boolean): string {
  if (isSleeping) return '正在睡眠恢复中';
  const diff = (((bed24 - now24) % 24) + 24) % 24;
  if (diff < 0.25 || diff > 22.5) return '现在就该准备睡啦';
  const h = Math.floor(diff);
  const m = Math.round((diff - h) * 60);
  if (h === 0) return `距入睡还有 ${m} 分钟`;
  if (m === 0) return `距入睡还有 ${h} 小时`;
  return `距入睡还有 ${h}h ${m}m`;
}

export function CircadianDial({
  phi,
  nowHour,
  sleepStartHour,
  sleepHours,
  latestBedHour,
  stimulantEnabled,
  stimulantDrinks,
  stimulantCutoffHour,
  currentAlertness,
  isLiveTime = true,
  liveClockText,
  size = 256,
  showLegend = true,
  onScrubHour24,
  onResetToNow,
}: CircadianDialProps) {
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const sleepGradId = `np-dial-sleep-${rawUid}`;
  const peakGradId = `np-dial-peak-${rawUid}`;
  const sleepTextPathId = `np-dial-sleep-tp-${rawUid}`;
  const peakTextPathId = `np-dial-peak-tp-${rawUid}`;
  const dipTextPathId = `np-dial-dip-tp-${rawUid}`;

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const sleepStart = ((sleepStartHour % 24) + 24) % 24;
  const peakStart = (phi + 4.8) % 24;
  const dipStart = (phi + 9.8) % 24;
  const now24 = ((nowHour % 24) + 24) % 24;
  const bed24 = ((latestBedHour % 24) + 24) % 24;

  const isSleeping = isInCircularSpan(now24, sleepStart, sleepHours);
  const phase = getPhaseBadge(now24, sleepStart, sleepHours, peakStart, dipStart, bed24);
  const countdownText = formatBedCountdown(now24, bed24, isSleeping);

  const handAngleDeg = (now24 / 24) * 360;

  const [bedInnerX, bedInnerY] = polar(CX, CY, 76, bed24);
  const [bedOuterX, bedOuterY] = polar(CX, CY, 106, bed24);
  const [bedDotX, bedDotY] = polar(CX, CY, TRACK_R, bed24);

  const [moonX, moonY] = polar(CX, CY, 128, 0);
  const [sunriseX, sunriseY] = polar(CX, CY, 128, 6);
  const [sunX, sunY] = polar(CX, CY, 128, 12);
  const [sunsetX, sunsetY] = polar(CX, CY, 128, 18);

  const updateHourFromPointer = (clientX: number, clientY: number) => {
    if (!onScrubHour24 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * 296;
    const svgY = ((clientY - rect.top) / rect.height) * 296;
    const deg = (Math.atan2(svgY - CY, svgX - CX) * 180) / Math.PI + 90;
    const normDeg = ((deg % 360) + 360) % 360;
    const rawH = (normDeg / 360) * 24;
    const snapped = (Math.round(rawH * 2) / 2) % 24;
    onScrubHour24(snapped);
  };

  return (
    <div className="flex w-full flex-col items-center">
      <div className="relative flex w-full justify-center">
        {!isLiveTime && onResetToNow && (
          <button
            type="button"
            onClick={onResetToNow}
            aria-label="回到当前时间"
            title={liveClockText ? `回到当前时间 (${liveClockText})` : '回到当前时间'}
            className="np-press absolute top-0 right-0 z-10 inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-[#FAF9F6] shadow-xs"
          >
            ↺ 回到现在
          </button>
        )}
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox="0 0 296 296"
          aria-label="24小时全天节律表盘"
        onPointerDown={(e) => {
          if (!onScrubHour24) return;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateHourFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateHourFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className={`mx-auto block touch-none select-none ${
          onScrubHour24 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <defs>
          <linearGradient id={sleepGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3B63EB" />
            <stop offset="100%" stopColor="#254EDB" />
          </linearGradient>
          <linearGradient id={peakGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2A9270" />
            <stop offset="100%" stopColor="#1F7A5C" />
          </linearGradient>

          <path
            id={sleepTextPathId}
            d={uprightTextArcPath(CX, CY, TRACK_R, sleepStart, sleepHours)}
          />
          <path
            id={peakTextPathId}
            d={uprightTextArcPath(CX, CY, TRACK_R, peakStart, 4.5)}
          />
          <path
            id={dipTextPathId}
            d={uprightTextArcPath(CX, CY, TRACK_R, dipStart, 2.4)}
          />
        </defs>

        {/* 温润瓷白毛玻璃表壳与精密凹槽轨道 */}
        <circle
          cx={CX}
          cy={CY}
          r={114}
          fill="rgba(250, 249, 246, 0.78)"
          stroke="rgba(22, 22, 21, 0.08)"
          strokeWidth={1}
        />
        <circle
          cx={CX}
          cy={CY}
          r={TRACK_R}
          fill="none"
          stroke="rgba(22, 22, 21, 0.048)"
          strokeWidth={20}
        />
        <circle
          cx={CX}
          cy={CY}
          r={102}
          fill="none"
          stroke="rgba(22, 22, 21, 0.07)"
          strokeWidth={0.8}
        />
        <circle
          cx={CX}
          cy={CY}
          r={82}
          fill="none"
          stroke="rgba(22, 22, 21, 0.07)"
          strokeWidth={0.8}
        />

        {/* 72 格细腻刻度线（严格位于轨道外缘 104–111，绝不压轨道） */}
        {Array.from({ length: 72 }).map((_, i) => {
          const hr = i / 3;
          const isCard = i % 18 === 0;
          const isMajor = i % 9 === 0;
          const isHr = i % 3 === 0;
          const r1 = isCard ? 104 : isMajor ? 105.5 : isHr ? 107 : 108.5;
          const [x1, y1] = polar(CX, CY, r1, hr);
          const [x2, y2] = polar(CX, CY, 111.5, hr);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                isCard
                  ? '#161615'
                  : isMajor
                    ? '#6E6C66'
                    : isHr
                      ? '#B2AEA4'
                      : '#D6D3C9'
              }
              strokeWidth={isCard ? 1.6 : isMajor ? 1.15 : 0.75}
              strokeLinecap="round"
            />
          );
        })}

        {/* 辅助 3 小时数字标记（03 / 09 / 15 / 21） */}
        {[3, 9, 15, 21].map((hr) => {
          const [tx, ty] = polar(CX, CY, 123, hr);
          return (
            <text
              key={hr}
              x={tx}
              y={ty + 3}
              textAnchor="middle"
              fill="#8C8980"
              fontSize={9}
              fontWeight={600}
              className="tabular-nums"
            >
              {String(hr).padStart(2, '0')}
            </text>
          );
        })}

        {/* 四方位醒目天体图标徽章（00 月亮 / 06 日出 / 12 太阳 / 18 夕阳） */}
        {/* 00: 午夜月亮与星点 */}
        <g transform={`translate(${moonX.toFixed(1)}, ${moonY.toFixed(1)})`}>
          <circle
            r={13.5}
            fill="rgba(37, 78, 219, 0.11)"
            stroke="rgba(37, 78, 219, 0.28)"
            strokeWidth={1}
          />
          <path
            d="M 1.5 -5.8 A 6 6 0 1 0 6.2 3.2 A 4.6 4.6 0 1 1 1.5 -5.8 Z"
            fill="#254EDB"
          />
          <circle cx={4.2} cy={-3.6} r={1.1} fill="#254EDB" />
        </g>

        {/* 06: 清晨日出 */}
        <g transform={`translate(${sunriseX.toFixed(1)}, ${sunriseY.toFixed(1)})`}>
          <circle
            r={13.5}
            fill="rgba(217, 119, 6, 0.13)"
            stroke="rgba(217, 119, 6, 0.3)"
            strokeWidth={1}
          />
          <path
            d="M -4.5 2.5 A 4.5 4.5 0 0 1 4.5 2.5"
            fill="rgba(217, 119, 6, 0.25)"
            stroke="#D97706"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <line x1={-7} y1={2.5} x2={7} y2={2.5} stroke="#D97706" strokeWidth={1.6} strokeLinecap="round" />
          <line x1={0} y1={-6.5} x2={0} y2={-4} stroke="#D97706" strokeWidth={1.5} strokeLinecap="round" />
          <line x1={-4.8} y1={-4.2} x2={-3.2} y2={-2.6} stroke="#D97706" strokeWidth={1.5} strokeLinecap="round" />
          <line x1={4.8} y1={-4.2} x2={3.2} y2={-2.6} stroke="#D97706" strokeWidth={1.5} strokeLinecap="round" />
          <path d="M -2.5 5.2 L 2.5 5.2" stroke="#D97706" strokeWidth={1.4} strokeLinecap="round" />
        </g>

        {/* 12: 正午太阳 */}
        <g transform={`translate(${sunX.toFixed(1)}, ${sunY.toFixed(1)})`}>
          <circle
            r={13.5}
            fill="rgba(234, 88, 12, 0.12)"
            stroke="rgba(234, 88, 12, 0.3)"
            strokeWidth={1}
          />
          <circle
            r={3.8}
            fill="rgba(234, 88, 12, 0.28)"
            stroke="#EA580C"
            strokeWidth={1.6}
          />
          {Array.from({ length: 8 }).map((_, idx) => {
            const a = (idx * 45 * Math.PI) / 180;
            return (
              <line
                key={idx}
                x1={(5.8 * Math.cos(a)).toFixed(2)}
                y1={(5.8 * Math.sin(a)).toFixed(2)}
                x2={(7.6 * Math.cos(a)).toFixed(2)}
                y2={(7.6 * Math.sin(a)).toFixed(2)}
                stroke="#EA580C"
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            );
          })}
        </g>

        {/* 18: 傍晚夕阳 */}
        <g transform={`translate(${sunsetX.toFixed(1)}, ${sunsetY.toFixed(1)})`}>
          <circle
            r={13.5}
            fill="rgba(255, 77, 0, 0.11)"
            stroke="rgba(255, 77, 0, 0.28)"
            strokeWidth={1}
          />
          <path
            d="M -4.5 1.5 A 4.5 4.5 0 0 1 4.5 1.5"
            fill="rgba(255, 77, 0, 0.3)"
            stroke="#FF4D00"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <line x1={-7} y1={1.5} x2={7} y2={1.5} stroke="#FF4D00" strokeWidth={1.6} strokeLinecap="round" />
          <line x1={-4.8} y1={4.3} x2={4.8} y2={4.3} stroke="#FF4D00" strokeWidth={1.4} strokeLinecap="round" />
          <line x1={-2.5} y1={6.6} x2={2.5} y2={6.6} stroke="#FF4D00" strokeWidth={1.3} strokeLinecap="round" />
          <line x1={0} y1={-6.4} x2={0} y2={-4.4} stroke="#FF4D00" strokeWidth={1.5} strokeLinecap="round" />
        </g>

        {/* 1. 午后易困弧段（精准嵌入凹槽） */}
        <path
          d={strokeArcPath(CX, CY, TRACK_R, dipStart, 2.4)}
          fill="none"
          stroke="rgba(217, 119, 6, 0.22)"
          strokeWidth={13}
          strokeLinecap="round"
        />
        <text fill="#92400E" fontSize={8.2} fontWeight={700}>
          <textPath
            href={`#${dipTextPathId}`}
            startOffset="50%"
            textAnchor="middle"
            dominantBaseline="central"
          >
            易困
          </textPath>
        </text>

        {/* 2. 夜间睡眠圆角弧段（精致收口在凹槽内） */}
        <path
          d={strokeArcPath(CX, CY, TRACK_R, sleepStart, sleepHours)}
          fill="none"
          stroke={`url(#${sleepGradId})`}
          strokeOpacity={0.86}
          strokeWidth={15}
          strokeLinecap="round"
        />
        <text fill="#FAF9F6" fontSize={8.6} fontWeight={700}>
          <textPath
            href={`#${sleepTextPathId}`}
            startOffset="50%"
            textAnchor="middle"
            dominantBaseline="central"
          >
            睡眠 {sleepHours.toFixed(1)}h
          </textPath>
        </text>

        {/* 3. 精力高峰圆角弧段 */}
        <path
          d={strokeArcPath(CX, CY, TRACK_R, peakStart, 4.5)}
          fill="none"
          stroke={`url(#${peakGradId})`}
          strokeOpacity={0.86}
          strokeWidth={15}
          strokeLinecap="round"
        />
        <text fill="#FAF9F6" fontSize={8.6} fontWeight={700}>
          <textPath
            href={`#${peakTextPathId}`}
            startOffset="50%"
            textAnchor="middle"
            dominantBaseline="central"
          >
            精力高峰
          </textPath>
        </text>

        {/* 可选：提神饮品安全线与饮用记录点 */}
        {stimulantEnabled &&
          stimulantCutoffHour !== null &&
          (() => {
            const cut24 = ((stimulantCutoffHour % 24) + 24) % 24;
            const [cx1, cy1] = polar(CX, CY, 78, cut24);
            const [cx2, cy2] = polar(CX, CY, 104, cut24);
            return (
              <line
                x1={cx1}
                y1={cy1}
                x2={cx2}
                y2={cy2}
                stroke="#B45309"
                strokeWidth={1.8}
                strokeDasharray="3 2"
                strokeLinecap="round"
              />
            );
          })()}

        {stimulantEnabled &&
          stimulantDrinks.map((d) => {
            const [dx, dy] = polar(CX, CY, TRACK_R, d.time_hour % 24);
            return (
              <circle
                key={d.id}
                cx={dx}
                cy={dy}
                r={3.8}
                fill="#B45309"
                stroke="#FAF9F6"
                strokeWidth={1.5}
              />
            );
          })}

        {/* 今晚建议入睡红线：俐落细针 + 轨道高亮珠（不与 00 图标冲突） */}
        <line
          x1={bedInnerX}
          y1={bedInnerY}
          x2={bedOuterX}
          y2={bedOuterY}
          stroke="#FF4D00"
          strokeWidth={2}
          strokeLinecap="round"
        />
        <circle
          cx={bedDotX}
          cy={bedDotY}
          r={4.2}
          fill="#FF4D00"
          stroke="#FAF9F6"
          strokeWidth={1.6}
        />

        {/* 中心暖瓷白保护区 */}
        <circle
          cx={CX}
          cy={CY}
          r={68}
          fill="rgba(250, 249, 246, 0.94)"
          stroke="rgba(22, 22, 21, 0.08)"
          strokeWidth={1}
        />

        {/* 可拖动当前时刻指针组 */}
        <g
          style={{
            transform: `rotate(${handAngleDeg.toFixed(2)}deg)`,
            transformOrigin: `${CX}px ${CY}px`,
            transition: dragging ? 'none' : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <line
            x1={CX}
            y1={CY - 70}
            x2={CX}
            y2={CY - 105}
            stroke="#161615"
            strokeWidth={2.6}
            strokeLinecap="round"
          />
          <circle
            cx={CX}
            cy={CY - TRACK_R}
            r={6.8}
            fill="#161615"
            stroke="#FAF9F6"
            strokeWidth={2.4}
          />
          <circle cx={CX} cy={CY - TRACK_R} r={2} fill="#FAF9F6" />
        </g>

        {/* 中心大字直白读数 */}
        <rect
          x={CX - 34}
          y={CY - 44}
          width={68}
          height={18}
          rx={9}
          fill={phase.bg}
        />
        {isLiveTime && <circle cx={CX - 25} cy={CY - 35} r={2.4} fill="#1F7A5C" />}
        <text
          x={isLiveTime ? CX + 3 : CX}
          y={CY - 32}
          textAnchor="middle"
          fill={phase.color}
          fontSize={9.5}
          fontWeight={700}
        >
          {phase.label}
        </text>

        <text
          x={CX}
          y={CY + 4}
          textAnchor="middle"
          fill="#161615"
          fontSize={32}
          fontWeight={800}
          letterSpacing="-0.03em"
          className="tabular-nums"
        >
          {formatClock(now24)}
        </text>

        {currentAlertness !== undefined && (
          <text
            x={CX}
            y={CY + 24}
            textAnchor="middle"
            fill="#254EDB"
            fontSize={12}
            fontWeight={700}
            className="tabular-nums"
          >
            当前精力 {currentAlertness.toFixed(0)}%
          </text>
        )}

        <text
          x={CX}
          y={currentAlertness !== undefined ? CY + 41 : CY + 28}
          textAnchor="middle"
          fill="#6E6C66"
          fontSize={9.5}
          fontWeight={600}
          className="tabular-nums"
        >
          {countdownText}
        </text>
      </svg>
      </div>

      {showLegend && (
        <div className="mt-2.5 w-full space-y-2 border-t border-black/[0.06] pt-2.5">
          <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] tabular-nums">
            <div className="np-subcard px-2 py-1.5">
              <div className="inline-flex items-center gap-1 text-[10px] text-[#6E6C66]">
                <span className="h-2 w-2 rounded-full bg-[#254EDB]" />
                夜间睡眠
              </div>
              <div className="mt-0.5 font-bold text-[#161615]">
                {formatClock(sleepStart)}–{formatClock(sleepStart + sleepHours)}
              </div>
            </div>
            <div className="np-subcard px-2 py-1.5">
              <div className="inline-flex items-center gap-1 text-[10px] text-[#6E6C66]">
                <span className="h-2 w-2 rounded-full bg-[#1F7A5C]" />
                精力高峰
              </div>
              <div className="mt-0.5 font-bold text-[#161615]">
                {formatClock(peakStart)}–{formatClock(peakStart + 4.5)}
              </div>
            </div>
            <div className="np-subcard px-2 py-1.5">
              <div className="inline-flex items-center gap-1 text-[10px] text-[#FF4D00]">
                <span className="h-2 w-2 rounded-full bg-[#FF4D00]" />
                建议入睡
              </div>
              <div className="mt-0.5 font-bold text-[#FF4D00]">{formatClock(bed24)} 前</div>
            </div>
          </div>

          {isLiveTime && onScrubHour24 && (
            <p className="text-center text-[10.5px] text-[#8C8980]">
              可直接拖动表盘上的黑色指针，预演今天不同时刻的精力
            </p>
          )}
        </div>
      )}
    </div>
  );
}
