import { useRef, useState } from 'react';

interface HardwareFaderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  displayValue: string;
  bubbleText: string;
  activeColor?: string;
  tickCount: number;
  majorEvery: number;
  cutoffValue?: number;
  onChange: (next: number) => void;
}

export function HardwareFader({
  label,
  value,
  min,
  max,
  step,
  disabled = false,
  displayValue,
  bubbleText,
  activeColor = '#161615',
  tickCount,
  majorEvery,
  cutoffValue,
  onChange,
}: HardwareFaderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const cutoffRatio =
    cutoffValue !== undefined
      ? Math.max(0, Math.min(1, (cutoffValue - min) / (max - min)))
      : null;

  const padPx = 6;

  const updateFromClientX = (clientX: number) => {
    if (disabled || !trackRef.current) return;
    const r = trackRef.current.getBoundingClientRect();
    const nextRatio = Math.max(
      0,
      Math.min(1, (clientX - (r.left + padPx)) / (r.width - padPx * 2))
    );
    const raw = min + nextRatio * (max - min);
    const snapped = Math.round(raw / step) * step;
    onChange(Math.max(min, Math.min(max, Number(snapped.toFixed(2)))));
  };

  const leftExpr = `calc(${padPx}px + (100% - ${padPx * 2}px) * ${ratio.toFixed(4)})`;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10.5px] font-medium whitespace-nowrap text-[#6E6C66]">{label}</span>
        <span className="text-[12px] font-semibold whitespace-nowrap text-[#161615] tabular-nums">
          {displayValue}
        </span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={disabled ? -1 : 0}
        onPointerDown={(e) => {
          if (disabled) return;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(max, Number((value + step).toFixed(2))));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(min, Number((value - step).toFixed(2))));
          }
        }}
        className={`group relative h-[30px] touch-none select-none focus:outline-none ${
          disabled ? 'cursor-not-allowed opacity-40' : 'cursor-ew-resize'
        }`}
      >
        {/* 1px Swiss warm-grey precision rail */}
        <div className="pointer-events-none absolute top-[12px] right-[6px] left-[6px] h-px bg-[#D6D3C9]">
          {/* 2px active segment line */}
          <div
            className="absolute -top-[0.5px] left-0 h-[2px] rounded-full"
            style={{
              width: `${(ratio * 100).toFixed(2)}%`,
              backgroundColor: activeColor,
            }}
          />
        </div>

        {/* Equidistant micro ruler ticks cleanly BELOW the rail */}
        <div className="pointer-events-none absolute top-[19px] right-[6px] left-[6px] flex items-start justify-between">
          {Array.from({ length: tickCount + 1 }).map((_, idx) => {
            const isMajor = idx % majorEvery === 0;
            return (
              <span
                key={idx}
                className="block w-px"
                style={{
                  height: isMajor ? '5px' : '3px',
                  backgroundColor: isMajor ? '#A5A298' : '#D2CFC5',
                }}
              />
            );
          })}
        </div>

        {/* Dynamic personalized safety-cutoff hairline */}
        {cutoffRatio !== null && (
          <div
            className="pointer-events-none absolute top-[5px] h-[14px] w-[1.5px] bg-[#FF4D00]"
            style={{
              left: `calc(${padPx}px + (100% - ${padPx * 2}px) * ${cutoffRatio.toFixed(4)})`,
            }}
          />
        )}

        {/* Slender ceramic rectangular paddle (11px x 20px, 2px radius, 1px #161615 border, pure white, centered 1px #FF4D00 crosshair) */}
        <div
          className={`pointer-events-none absolute top-[2px] -ml-[5.5px] flex h-[20px] w-[11px] items-center justify-center rounded-[2px] border bg-white transition-transform duration-120 ${
            dragging
              ? 'scale-[1.08] border-[#000000]'
              : 'border-[#161615] group-hover:scale-[1.06] group-hover:border-[#000000]'
          }`}
          style={{ left: leftExpr }}
        >
          <span className="h-[10px] w-px bg-[#FF4D00]" />
        </div>

        {/* Minimal floating numeric readout pill on hover/drag */}
        <div
          className={`pointer-events-none absolute -top-[21px] -translate-x-1/2 rounded-[2px] bg-[#161615] px-1.5 py-[1px] text-[9.5px] font-medium whitespace-nowrap text-[#FAF9F6] tabular-nums transition-opacity duration-110 ${
            disabled
              ? 'opacity-0'
              : dragging
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
          }`}
          style={{ left: leftExpr }}
        >
          {bubbleText}
        </div>
      </div>
    </div>
  );
}
