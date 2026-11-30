import type { DriftComparisonPoint } from '../core/rhythmMemory';
import type { RhythmEpoch } from '../core/types';

interface RhythmHistoryVizProps {
  epochs: RhythmEpoch[];
  driftComparison?: DriftComparisonPoint[] | null;
}

/**
 * 长期节律记忆增量沉淀曲线 + 作息突变漂移追踪对照图
 */
export function RhythmHistoryViz({ epochs, driftComparison }: RhythmHistoryVizProps) {
  const width = 340;
  const height = 136;
  const padL = 32;
  const padR = 32;
  const padT = 20;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  if (driftComparison && driftComparison.length > 1) {
    const allPhi = driftComparison.flatMap((d) => [d.truePhi, d.adaptivePhi, d.staticAvgPhi]);
    const minP = Math.min(...allPhi) - 0.25;
    const maxP = Math.max(...allPhi) + 0.25;
    const span = Math.max(0.5, maxP - minP);

    const toX = (i: number) => padL + (i / (driftComparison.length - 1)) * innerW;
    const toY = (phi: number) => padT + innerH - ((phi - minP) / span) * innerH;

    const trueLine = driftComparison
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(d.truePhi).toFixed(1)}`)
      .join(' ');
    const adaptLine = driftComparison
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(d.adaptivePhi).toFixed(1)}`)
      .join(' ');
    const staticLine = driftComparison
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(d.staticAvgPhi).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
        {[0, 0.5, 1].map((r) => {
          const y = padT + innerH * (1 - r);
          const phiVal = minP + span * r;
          return (
            <g key={r}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(148,163,184,0.14)" strokeDasharray="3 3" />
              <text x={padL - 4} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="8.5" className="tabular-nums">
                {phiVal.toFixed(1)}h
              </text>
            </g>
          );
        })}
        <path d={trueLine} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d={staticLine} fill="none" stroke="#fb7185" strokeWidth="1.8" />
        <path d={adaptLine} fill="none" stroke="#22d3ee" strokeWidth="2.4" />
        <text x={width / 2} y={11} textAnchor="middle" fill="#cbd5e1" fontSize="8.8">
          青: 自适应漂移Q追踪 · 粉: 静态均值滞后 · 灰虚: 真实早八节律
        </text>
        {driftComparison.map((d, i) =>
          i % 4 === 0 || i === driftComparison.length - 1 ? (
            <text key={d.day} x={toX(i)} y={height - 6} textAnchor="middle" fill="#94a3b8" fontSize="8.5">
              +{d.day}d
            </text>
          ) : null
        )}
      </svg>
    );
  }

  const list = epochs.length > 0 ? epochs : [];
  const maxBand = Math.max(18, ...list.map((e) => e.bandHalfWidth));

  const pts = list.map((e, i) => {
    const x =
      list.length <= 1
        ? padL + innerW * 0.5
        : padL + (i / (list.length - 1)) * innerW;
    const yBand = padT + innerH - (e.bandHalfWidth / maxBand) * innerH;
    const yMat = padT + innerH - (e.maturityScore / 100) * innerH;
    return { ...e, x, yBand, yMat };
  });

  const bandLine = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yBand.toFixed(1)}`)
    .join(' ');
  const matLine = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yMat.toFixed(1)}`)
    .join(' ');

  const latest = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none">
      {[0, 0.5, 1].map((r) => {
        const y = padT + innerH * (1 - r);
        return (
          <g key={r}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="rgba(148,163,184,0.14)"
              strokeDasharray="3 3"
            />
            <text x={padL - 4} y={y + 3} textAnchor="end" fill="#22d3ee" fontSize="8.5" className="tabular-nums">
              ±{Math.round(maxBand * r)}
            </text>
            <text x={width - padR + 4} y={y + 3} textAnchor="start" fill="#34d399" fontSize="8.5" className="tabular-nums">
              {Math.round(100 * r)}%
            </text>
          </g>
        );
      })}

      {pts.length > 1 && (
        <>
          <path d={bandLine} fill="none" stroke="#22d3ee" strokeWidth="2.1" />
          <path d={matLine} fill="none" stroke="#10b981" strokeWidth="2" strokeDasharray="4 2" />
        </>
      )}

      {pts.map((p, idx) => (
        <g key={p.id}>
          {(idx === 0 || idx === pts.length - 1 || idx % Math.max(1, Math.floor(pts.length / 4)) === 0) && (
            <>
              <circle cx={p.x} cy={p.yBand} r="3" fill="#22d3ee" />
              <circle cx={p.x} cy={p.yMat} r="3" fill="#10b981" />
              <text x={p.x} y={height - 6} textAnchor="middle" fill="#94a3b8" fontSize="8.5" className="tabular-nums">
                D{Math.round(p.dayIndex)}
              </text>
            </>
          )}
        </g>
      ))}

      {latest && (
        <text x={width / 2} y={11} textAnchor="middle" fill="#cbd5e1" fontSize="9" className="tabular-nums">
          青线: 置信误差 ±{latest.bandHalfWidth.toFixed(1)}% · 绿线: 成熟度 {latest.maturityScore.toFixed(1)}%
        </text>
      )}
    </svg>
  );
}
