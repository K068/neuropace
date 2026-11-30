import type { UncertaintyStep } from '../core/types';

interface CalibrationConvergenceVizProps {
  history: UncertaintyStep[];
}

/**
 * 纯受控置信带收窄轨迹图 (可被 Remotion 第三幕直接复用)
 */
export function CalibrationConvergenceViz({
  history,
}: CalibrationConvergenceVizProps) {
  const width = 340;
  const height = 112;
  const padL = 32;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxWidth = Math.max(32, ...history.map((h) => h.width));
  const points = history.map((item, idx) => {
    const x =
      history.length === 1
        ? padL + innerW * 0.5
        : padL + (idx / (history.length - 1)) * innerW;
    const y = padT + innerH - (item.width / maxWidth) * innerH;
    return { ...item, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto select-none overflow-visible"
    >
      <defs>
        <linearGradient id="convGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[0, 0.5, 1].map((ratio) => {
        const y = padT + innerH * (1 - ratio);
        const val = Math.round(maxWidth * ratio);
        return (
          <g key={ratio}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="rgba(148, 163, 184, 0.14)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 5}
              y={y + 3}
              textAnchor="end"
              fill="#64748b"
              fontSize="9"
              className="tabular-nums"
            >
              ±{(val / 2).toFixed(0)}
            </text>
          </g>
        );
      })}

      {areaPath && <path d={areaPath} fill="url(#convGrad)" />}
      {points.length > 1 && (
        <path
          d={linePath}
          fill="none"
          stroke="#22d3ee"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}

      {points.map((p, idx) => (
        <g key={`${p.label}-${idx}`}>
          <circle
            cx={p.x}
            cy={p.y}
            r={idx === points.length - 1 ? 4.5 : 3.5}
            fill={idx === points.length - 1 ? '#10b981' : '#22d3ee'}
            stroke="#06090f"
            strokeWidth="1.5"
          />
          <text
            x={p.x}
            y={p.y - 7}
            textAnchor="middle"
            fill={idx === points.length - 1 ? '#34d399' : '#bae6fd'}
            fontSize="9"
            fontWeight="600"
            className="tabular-nums"
          >
            ±{(p.width / 2).toFixed(1)}%
          </text>
          <text
            x={p.x}
            y={height - 6}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="8.5"
          >
            {p.label.replace('群体默认先验', '先验')}
          </text>
        </g>
      ))}
    </svg>
  );
}
