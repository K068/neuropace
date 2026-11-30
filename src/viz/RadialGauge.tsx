interface RadialGaugeProps {
  label: string;
  value: number;
  unit?: string;
  accentColor: string;
  subText?: string;
  deltaText?: string;
  deltaPositive?: boolean;
}

/**
 * 纯 SVG 环形生物仪器仪表盘 (可被 Remotion 直接复用)
 */
export function RadialGauge({
  label,
  value,
  unit = '%',
  accentColor,
  subText,
  deltaText,
  deltaPositive = true,
}: RadialGaugeProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 27;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.75; // 270 degree instrument sweep
  const filled = arcLen * (clamped / 100);

  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-950/75 px-3 py-2.5 transition hover:border-cyan-500/35">
      <div className="relative h-16 w-16 shrink-0">
        <svg viewBox="0 0 68 68" className="h-full w-full">
          <circle
            cx="34"
            cy="34"
            r={r}
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${c}`}
            transform="rotate(135 34 34)"
          />
          <circle
            cx="34"
            cy="34"
            r={r}
            fill="none"
            stroke={accentColor}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${c}`}
            transform="rotate(135 34 34)"
            style={{
              filter: `drop-shadow(0 0 6px ${accentColor}66)`,
              transition: 'stroke-dasharray 320ms ease',
            }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center pt-1">
          <span className="text-[13px] font-extrabold text-white tabular-nums">
            {value.toFixed(value % 1 === 0 ? 0 : 1)}
            <span className="text-[9.5px] font-semibold text-slate-400">{unit}</span>
          </span>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[11px] font-medium text-slate-400">{label}</div>
        {deltaText ? (
          <span
            className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
              deltaPositive
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
            }`}
          >
            {deltaText}
          </span>
        ) : (
          subText && (
            <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-200 tabular-nums">
              {subText}
            </div>
          )
        )}
      </div>
    </div>
  );
}
