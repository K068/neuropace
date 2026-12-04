import { Minus, Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatClock } from '../../utils/timeFormat';

export interface GlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  displayValue: string;
  unit?: string;
  valueKind?: 'number' | 'clock';
  activeColor?: string;
  quickPresets?: Array<{ label: string; value: number }>;
  showSteppers?: boolean;
  onChange: (next: number) => void;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseClockToRange(text: string, current: number, min: number, max: number): number | null {
  const trimmed = text.trim();
  let localHour: number | null = null;

  const colonMatch = trimmed.match(/^(\d{1,2})[:：](\d{1,2})$/);
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    if (h >= 0 && h <= 29 && m >= 0 && m < 60) {
      localHour = h + m / 60;
    }
  } else if (/^\d{3,4}$/.test(trimmed)) {
    const padded = trimmed.padStart(4, '0');
    const h = Number(padded.slice(0, 2));
    const m = Number(padded.slice(2, 4));
    if (h >= 0 && h <= 29 && m >= 0 && m < 60) {
      localHour = h + m / 60;
    }
  } else {
    const num = Number(trimmed);
    if (Number.isFinite(num) && num >= 0 && num <= 72) {
      if (num >= min && num <= max) return Number(num.toFixed(2));
      localHour = num;
    }
  }

  if (localHour === null) return null;

  // Map local 24h time into the closest day window inside [min, max]
  const currentDayBase = Math.floor(clampVal(current, min, max) / 24) * 24;
  const candidates = [
    currentDayBase + localHour,
    currentDayBase + 24 + localHour,
    currentDayBase - 24 + localHour,
    localHour,
    localHour + 24,
    localHour + 48,
  ].filter((c) => c >= min - 0.01 && c <= max + 0.01);

  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
    return Number(clampVal(candidates[0], min, max).toFixed(2));
  }
  return Number(clampVal(currentDayBase + (localHour % 24), min, max).toFixed(2));
}

export function GlassSlider({
  label,
  value,
  min,
  max,
  step,
  disabled = false,
  displayValue,
  unit,
  valueKind = 'number',
  activeColor = '#254EDB',
  quickPresets,
  showSteppers = true,
  onChange,
}: GlassSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');

  const span = Math.max(0.001, max - min);
  const ratio = Math.max(0, Math.min(1, (value - min) / span));

  useEffect(() => {
    if (!editing) return;
    setDraftText(
      valueKind === 'clock' ? formatClock(value) : String(Number(value.toFixed(2)))
    );
  }, [editing, value, valueKind]);

  const updateFromClientX = (clientX: number) => {
    if (disabled || !trackRef.current) return;
    const r = trackRef.current.getBoundingClientRect();
    const padPx = 10;
    const width = Math.max(10, r.width - padPx * 2);
    const nextRatio = clampVal((clientX - (r.left + padPx)) / width, 0, 1);
    const raw = min + nextRatio * span;
    const snapped = Math.round((raw - min) / step) * step + min;
    onChange(Number(clampVal(snapped, min, max).toFixed(2)));
  };

  const commitDraft = () => {
    setEditing(false);
    if (!draftText.trim()) return;
    if (valueKind === 'clock') {
      const parsed = parseClockToRange(draftText, value, min, max);
      if (parsed !== null) onChange(parsed);
      return;
    }
    const parsed = Number(draftText.trim());
    if (Number.isFinite(parsed)) {
      onChange(Number(clampVal(parsed, min, max).toFixed(2)));
    }
  };

  const adjustStep = (delta: number) => {
    if (disabled) return;
    const next = clampVal(value + delta, min, max);
    onChange(Number(next.toFixed(2)));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[#52504A]">{label}</span>

        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitDraft();
            }}
            className="flex items-center gap-1"
          >
            <input
              type={valueKind === 'clock' ? 'text' : 'number'}
              inputMode={valueKind === 'clock' ? 'text' : 'decimal'}
              step={valueKind === 'clock' ? undefined : 'any'}
              value={draftText}
              autoFocus
              onChange={(e) => setDraftText(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditing(false);
                }
              }}
              aria-label={`${label}精确输入`}
              className="w-24 rounded-full border border-[#254EDB] bg-white px-2.5 py-0.5 text-center text-[13px] font-semibold text-[#161615] tabular-nums focus:outline-none"
            />
            {unit && valueKind === 'number' && (
              <span className="text-[11px] text-[#6E6C66]">{unit}</span>
            )}
          </form>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setEditing(true)}
            title="点击直接输入数值"
            className="np-press inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-2.5 py-0.5 text-[12px] font-semibold text-[#161615] shadow-xs tabular-nums hover:border-[#254EDB]/40 hover:bg-white"
          >
            <span>{displayValue}</span>
            <Pencil className="h-2.5 w-2.5 text-[#8C8980]" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {showSteppers && (
          <button
            type="button"
            disabled={disabled || value <= min}
            onClick={() => adjustStep(-step)}
            aria-label={`减少${label}`}
            className="np-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-white/80 text-[#161615] shadow-xs disabled:opacity-35"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        )}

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
              adjustStep(step);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              adjustStep(-step);
            }
          }}
          className={`relative flex h-8 flex-1 touch-none items-center select-none focus:outline-none ${
            disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
          }`}
        >
          {/* 毛玻璃轨道底槽 */}
          <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-white/75 bg-black/[0.08] shadow-inner">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${(ratio * 100).toFixed(2)}%`,
                backgroundColor: activeColor,
                opacity: 0.88,
              }}
            />
          </div>

          {/* 白瓷手感滑块手柄 */}
          <div
            className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] bg-[#FAF9F6] shadow-md transition-transform duration-150 ${
              dragging ? 'h-6 w-6 scale-110' : 'h-5 w-5'
            }`}
            style={{
              left: `calc(10px + (100% - 20px) * ${ratio.toFixed(4)})`,
              borderColor: activeColor,
            }}
          />

          {/* 拖动时浮现读数胶囊 */}
          {dragging && (
            <div
              className="pointer-events-none absolute -top-6 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#161615] px-2 py-0.5 text-[10px] font-semibold text-[#FAF9F6] shadow-sm tabular-nums"
              style={{
                left: `calc(10px + (100% - 20px) * ${ratio.toFixed(4)})`,
              }}
            >
              {displayValue}
            </div>
          )}
        </div>

        {showSteppers && (
          <button
            type="button"
            disabled={disabled || value >= max}
            onClick={() => adjustStep(step)}
            aria-label={`增加${label}`}
            className="np-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-white/80 text-[#161615] shadow-xs disabled:opacity-35"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {quickPresets && quickPresets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {quickPresets.map((preset) => {
            const active = Math.abs(value - preset.value) < 0.05;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(Number(clampVal(preset.value, min, max).toFixed(2)))}
                className={`np-press rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium tabular-nums ${
                  active
                    ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                    : 'border-black/[0.08] bg-white/70 text-[#52504A] hover:bg-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
