import type { BenchmarkSummary } from '../core/types';

interface BenchmarkChartProps {
  summary: BenchmarkSummary;
}

/**
 * 第4幕 1,000 组高压备考仿真分布对比图 (纯 SVG, 可直接复用至 Remotion)
 */
export function BenchmarkChart({ summary }: BenchmarkChartProps) {
  const width = 680;
  const height = 270;
  const padL = 44;
  const padR = 24;
  const padT = 34;
  const padB = 40;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxCount = Math.max(
    1,
    ...summary.bins.map((b) => Math.max(b.baselineCount, b.neuropaceCount))
  );

  const binW = innerW / summary.bins.length;
  const toX = (val: number) => {
    const min = summary.bins[0].rangeStart;
    const max = summary.bins[summary.bins.length - 1].rangeEnd;
    return padL + ((val - min) / (max - min)) * innerW;
  };
  const toY = (count: number) => padT + innerH - (count / maxCount) * innerH;

  const baseMeanX = toX(summary.baselineMeanRetention);
  const npMeanX = toX(summary.neuropaceMeanRetention);

  // Smooth density polyline connecting bin centers
  const baseLine = summary.bins
    .map((b, i) => {
      const cx = padL + (i + 0.5) * binW;
      const cy = toY(b.baselineCount);
      return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
    })
    .join(' ');
  const npLine = summary.bins
    .map((b, i) => {
      const cx = padL + (i + 0.5) * binW;
      const cy = toY(b.neuropaceCount);
      return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
      <defs>
        <linearGradient id="npBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="baseBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.1" />
        </linearGradient>
      </defs>

      {/* Horizontal grid */}
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = padT + innerH * (1 - r);
        const countLabel = Math.round(maxCount * r);
        return (
          <g key={r}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="3 4"
            />
            <text
              x={padL - 8}
              y={y + 3}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              className="tabular-nums"
            >
              {countLabel}
            </text>
          </g>
        );
      })}

      {/* Histogram bars */}
      {summary.bins.map((b, idx) => {
        const x = padL + idx * binW;
        const baseH = (b.baselineCount / maxCount) * innerH;
        const npH = (b.neuropaceCount / maxCount) * innerH;
        return (
          <g key={b.label}>
            <rect
              x={x + 2}
              y={padT + innerH - baseH}
              width={binW * 0.44}
              height={baseH}
              rx={2}
              fill="url(#baseBarGrad)"
              stroke="rgba(244, 63, 94, 0.45)"
              strokeWidth="0.8"
            />
            <rect
              x={x + binW * 0.48}
              y={padT + innerH - npH}
              width={binW * 0.44}
              height={npH}
              rx={2}
              fill="url(#npBarGrad)"
              stroke="rgba(16, 185, 129, 0.65)"
              strokeWidth="0.8"
            />
            {idx % 2 === 0 && (
              <text
                x={x + binW * 0.5}
                y={height - 14}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="9.5"
                className="tabular-nums"
              >
                {Math.round(b.rangeStart)}%
              </text>
            )}
          </g>
        );
      })}

      {/* Smoothed envelopes */}
      <path d={baseLine} fill="none" stroke="#fb7185" strokeWidth="1.6" strokeOpacity="0.85" />
      <path d={npLine} fill="none" stroke="#34d399" strokeWidth="2" strokeOpacity="0.95" />

      {/* Mean vertical markers */}
      <line
        x1={baseMeanX}
        y1={padT - 6}
        x2={baseMeanX}
        y2={padT + innerH}
        stroke="#fb7185"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <text
        x={baseMeanX}
        y={padT - 12}
        textAnchor="middle"
        fill="#fda4af"
        fontSize="10.5"
        fontWeight="600"
        className="tabular-nums"
      >
        熬夜对照组 μ={summary.baselineMeanRetention}%
      </text>

      <line
        x1={npMeanX}
        y1={padT - 6}
        x2={npMeanX}
        y2={padT + innerH}
        stroke="#34d399"
        strokeWidth="1.8"
        strokeDasharray="4 3"
      />
      <text
        x={npMeanX}
        y={padT - 12}
        textAnchor="middle"
        fill="#6ee7b7"
        fontSize="10.5"
        fontWeight="700"
        className="tabular-nums"
      >
        NeuroPace 重排 μ={summary.neuropaceMeanRetention}%
      </text>

      {/* Delta arrow */}
      <line
        x1={baseMeanX}
        y1={padT + 12}
        x2={npMeanX}
        y2={padT + 12}
        stroke="#22d3ee"
        strokeWidth="1.5"
      />
      <rect
        x={(baseMeanX + npMeanX) / 2 - 42}
        y={padT + 2}
        width="84"
        height="20"
        rx="10"
        fill="#082f49"
        stroke="#22d3ee"
        strokeWidth="1"
      />
      <text
        x={(baseMeanX + npMeanX) / 2}
        y={padT + 15}
        textAnchor="middle"
        fill="#67e8f9"
        fontSize="10"
        fontWeight="700"
        className="tabular-nums"
      >
        +{summary.retentionGainPct}% ({summary.pValueLabel})
      </text>

      {/* Axis title */}
      <text
        x={width / 2}
        y={height - 2}
        textAnchor="middle"
        fill="#64748b"
        fontSize="10"
      >
        考前知识留存率 R(t_exam) 分布区间 (N = {summary.sampleCount} 虚拟被试)
      </text>
    </svg>
  );
}
