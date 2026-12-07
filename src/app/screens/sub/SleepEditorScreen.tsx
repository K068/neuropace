import { Moon } from 'lucide-react';
import { GlassSlider } from '../../components/shared/GlassSlider';
import { TimePickerControl } from '../../components/shared/TimePickerControl';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';
import { formatClock, formatTimeSpan } from '../../utils/timeFormat';

interface SleepEditorScreenProps {
  store: NeuroPaceStore;
}

export function SleepEditorScreen({ store }: SleepEditorScreenProps) {
  const { input, output } = store;
  const bed = output.tonightBedtimeDeadline;

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card border-[#FF4D00]/25 bg-[#FF4D00]/[0.05] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-[#FF4D00]">今晚入睡建议</span>
          <Moon className="h-4 w-4 text-[#FF4D00]" />
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-2">
          <span className="text-[22px] font-bold text-[#FF4D00] tabular-nums">
            {formatClock(bed.latestBedHour)} 前睡
          </span>
          <span className="text-[11.5px] font-medium text-[#161615] tabular-nums">
            建议睡足 {bed.recommendedSleepHours.toFixed(1)} 小时
          </span>
        </div>
        <p className="mt-1 text-[11.5px] text-[#6E6C66]">{sanitizeUiText(bed.reason)}</p>
      </div>

      <div className="space-y-3.5">
        {input.sleepBlocks.map((sb, idx) => {
          const nightBase = idx <= 1 ? 0 : (idx - 1) * 24;
          const relativeStart = Number((sb.start - nightBase).toFixed(2));
          const duration = Number(Math.max(4, Math.min(11, sb.end - sb.start)).toFixed(2));
          const minStart = idx === 0 ? 0 : 19;
          const maxStart = idx === 0 ? 5 : 27;
          const titleLabel =
            idx === 0 ? '昨晚 / 今晨睡眠' : idx === 1 ? '今天晚上计划' : '明天晚上计划';

          return (
            <section key={sb.id} className="np-glass-card space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-bold text-[#161615]">{titleLabel}</h3>
                  <p className="text-[11px] text-[#6E6C66]">点击时间可直接选择几点睡，滑动下方条调整时长</p>
                </div>
                <span className="rounded-full bg-[#254EDB]/10 px-3 py-1 text-[11px] font-semibold text-[#254EDB] tabular-nums">
                  {formatTimeSpan(sb.start, sb.end)} ({duration.toFixed(1)} 小时)
                </span>
              </div>

              <TimePickerControl
                label="几点睡"
                value={Math.max(minStart, Math.min(maxStart, relativeStart))}
                min={minStart}
                max={maxStart}
                stepMin={15}
                activeColor="#254EDB"
                helperText={`约 ${formatClock(sb.end)} 醒来`}
                quickPresets={
                  idx === 0
                    ? [
                        { label: '00:00', hour24: 0 },
                        { label: '00:30', hour24: 0.5 },
                        { label: '01:00', hour24: 1 },
                        { label: '02:00', hour24: 2 },
                      ]
                    : [
                        { label: '22:30', hour24: 22.5 },
                        { label: '23:00', hour24: 23 },
                        { label: '23:30', hour24: 23.5 },
                        { label: '次日 00:30', hour24: 24.5 },
                      ]
                }
                onChange={(nextRelative) => {
                  const normalizedRelative =
                    idx > 0 && nextRelative < 12 ? nextRelative + 24 : nextRelative;
                  const nextStart = Math.max(
                    0,
                    nightBase + Math.max(minStart, Math.min(maxStart, normalizedRelative))
                  );
                  store.updateSleepBlockRange(sb.id, nextStart, nextStart + duration);
                }}
              />

              <GlassSlider
                label="睡多久"
                value={duration}
                min={4.5}
                max={10.5}
                step={0.5}
                unit="小时"
                displayValue={`${duration.toFixed(1)} 小时`}
                activeColor="#161615"
                quickPresets={[
                  { label: '6小时', value: 6 },
                  { label: '7小时', value: 7 },
                  { label: '7.5小时', value: 7.5 },
                  { label: '8小时', value: 8 },
                  { label: '9小时', value: 9 },
                ]}
                onChange={(nextDur) => {
                  store.updateSleepBlockRange(sb.id, sb.start, sb.start + nextDur);
                }}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}
