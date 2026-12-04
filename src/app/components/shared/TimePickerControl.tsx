import { Clock3, Minus, Plus } from 'lucide-react';
import {
  dayTag,
  formatAnchorDayLabel,
  formatClock,
  getDayIndex,
} from '../../utils/timeFormat';

export interface TimePickerControlProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  stepMin?: number;
  showDaySelector?: boolean;
  anchorDateIso?: string;
  activeColor?: string;
  helperText?: string;
  quickPresets?: Array<{ label: string; hour24: number }>;
  onChange: (nextHour: number) => void;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveHourIntoRange(
  localHour: number,
  current: number,
  min: number,
  max: number,
  showDaySelector: boolean
): number {
  if (showDaySelector) {
    const dayBase = getDayIndex(current) * 24;
    return Number(clampVal(dayBase + localHour, min, max).toFixed(2));
  }
  const candidates = [localHour, localHour + 24, localHour - 24].filter(
    (c) => c >= min - 0.01 && c <= max + 0.01
  );
  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
    return Number(clampVal(candidates[0], min, max).toFixed(2));
  }
  return Number(clampVal(localHour, min, max).toFixed(2));
}

export function TimePickerControl({
  label,
  value,
  min = 0,
  max = 71.75,
  stepMin = 15,
  showDaySelector = false,
  anchorDateIso,
  activeColor = '#254EDB',
  helperText,
  quickPresets,
  onChange,
}: TimePickerControlProps) {
  const stepHours = stepMin / 60;
  const activeDay = getDayIndex(value);
  const localClock = formatClock(value);

  const handleNativeTimeChange = (timeStr: string) => {
    const parts = timeStr.split(':').map(Number);
    if (parts.length !== 2 || parts.some(Number.isNaN)) return;
    const pickedLocal = parts[0] + parts[1] / 60;
    onChange(resolveHourIntoRange(pickedLocal, value, min, max, showDaySelector));
  };

  const handleDaySwitch = (targetDay: 0 | 1 | 2) => {
    const localHour = ((value % 24) + 24) % 24;
    onChange(Number(clampVal(targetDay * 24 + localHour, min, max).toFixed(2)));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[#52504A]">{label}</span>
        {helperText && (
          <span className="text-[11px] font-medium text-[#6E6C66] tabular-nums">
            {helperText}
          </span>
        )}
      </div>

      {showDaySelector && (
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/[0.05] p-1">
          {([0, 1, 2] as const).map((dayIdx) => {
            const active = activeDay === dayIdx;
            const text = anchorDateIso
              ? formatAnchorDayLabel(anchorDateIso, dayIdx)
              : dayTag(dayIdx);
            return (
              <button
                key={dayIdx}
                type="button"
                onClick={() => handleDaySwitch(dayIdx)}
                className={`np-press rounded-lg py-1 text-[11px] font-semibold transition-all tabular-nums ${
                  active
                    ? 'bg-white text-[#161615] shadow-xs'
                    : 'text-[#6E6C66] hover:text-[#161615]'
                }`}
              >
                {text}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={value <= min + 0.01}
          onClick={() => onChange(Number(clampVal(value - stepHours, min, max).toFixed(2)))}
          className="np-press inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-black/[0.08] bg-white/80 px-2.5 text-[11.5px] font-semibold text-[#161615] shadow-xs disabled:opacity-35 tabular-nums"
        >
          <Minus className="h-3 w-3" />
          {stepMin}分
        </button>

        {/* 点击即可呼出系统原生时间滚轮或直接输入 */}
        <label className="np-press relative flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-black/[0.1] bg-white/90 px-3 shadow-xs hover:border-[#254EDB]/40">
          <Clock3 className="h-4 w-4 shrink-0" style={{ color: activeColor }} />
          <span className="text-[17px] font-bold tracking-tight text-[#161615] tabular-nums">
            {localClock}
          </span>
          <span className="rounded-md bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6C66]">
            修改
          </span>
          <input
            type="time"
            value={localClock}
            onChange={(e) => handleNativeTimeChange(e.target.value)}
            aria-label={`${label}时间选择`}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>

        <button
          type="button"
          disabled={value >= max - 0.01}
          onClick={() => onChange(Number(clampVal(value + stepHours, min, max).toFixed(2)))}
          className="np-press inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-black/[0.08] bg-white/80 px-2.5 text-[11.5px] font-semibold text-[#161615] shadow-xs disabled:opacity-35 tabular-nums"
        >
          <Plus className="h-3 w-3" />
          {stepMin}分
        </button>
      </div>

      {quickPresets && quickPresets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickPresets.map((preset) => {
            const target = resolveHourIntoRange(
              preset.hour24,
              value,
              min,
              max,
              showDaySelector
            );
            const active = Math.abs(value - target) < 0.05;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(target)}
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
