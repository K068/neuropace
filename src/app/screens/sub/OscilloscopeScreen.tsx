import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { GlassSlider } from '../../components/shared/GlassSlider';
import { Oscilloscope72h } from '../../components/shared/Oscilloscope72h';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import {
  cognitiveLoadMeta,
  dayTag,
  formatClock,
  formatDayClock,
  getDayIndex,
} from '../../utils/timeFormat';

interface OscilloscopeScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function OscilloscopeScreen({ store, router }: OscilloscopeScreenProps) {
  const { input, output } = store;
  const [selectedDay, setSelectedDay] = useState<0 | 1 | 2>(() => getDayIndex(input.nowHour));

  const dayMin = selectedDay * 24;
  const dayMax = dayMin + 23.5;
  const sliderVal =
    getDayIndex(input.nowHour) === selectedDay
      ? input.nowHour
      : Number((dayMin + (input.nowHour % 24)).toFixed(2));

  const dayPlacements = output.placements.filter(
    (p) => p.end_hour > dayMin && p.start_hour < dayMin + 24
  );

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card space-y-2.5 p-3.5">
        <GlassSlider
          label={`滑动或点击输入 ${dayTag(selectedDay)} 时刻`}
          value={sliderVal}
          min={dayMin}
          max={dayMax}
          step={0.5}
          valueKind="clock"
          displayValue={formatDayClock(sliderVal)}
          activeColor="#254EDB"
          onChange={store.setNowHour}
        />
        {!store.isLiveTime && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                store.syncToNow();
                setSelectedDay(getDayIndex(input.nowHour));
              }}
              className="np-press rounded-full bg-[#254EDB]/12 px-3 py-1 text-[11px] font-semibold text-[#254EDB]"
            >
              ↺ 回到当前系统时间
            </button>
          </div>
        )}
      </div>

      <Oscilloscope72h
        points={output.timeline.points}
        sleepBlocks={input.sleepBlocks}
        placements={output.placements}
        naps={input.naps}
        napPatches={output.napPatches}
        nowHour={input.nowHour}
        latestBedHour={output.tonightBedtimeDeadline.latestBedHour}
        anchorDateIso={input.anchorDateIso}
        isLiveTime={store.isLiveTime}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        onScrubNow={store.setNowHour}
        onApplyNapPatch={(np) => store.addNap(np.start_hour, np.duration_min)}
      />

      {/* 小睡安排与自定义 */}
      <section className="np-glass-card border-[#1F7A5C]/25 bg-[#1F7A5C]/[0.05] p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-bold text-[#1F7A5C]">小睡与回血安排</h3>
            <span className="text-[11px] text-[#6E6C66]">支持自由设置时间与长度</span>
          </div>
          <button
            type="button"
            onClick={() =>
              router.push({
                kind: 'nap-editor',
                initialStartHour:
                  output.napPatches[0]?.start_hour ?? dayMin + 13.5,
                initialDurationMin: output.napPatches[0]?.duration_min ?? 20,
              })
            }
            className="np-press shrink-0 rounded-full border border-[#1F7A5C]/35 bg-white/85 px-3 py-1 text-[11.5px] font-semibold text-[#1F7A5C]"
          >
            + 自定义小睡
          </button>
        </div>

        {output.napPatches.length > 0 && (
          <div className="space-y-2">
            {output.napPatches.slice(0, 2).map((np, idx) => (
              <div
                key={`${np.start_hour}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white/80 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold text-[#161615] tabular-nums">
                    {formatDayClock(np.start_hour)} · {np.duration_min} 分钟（醒后精力 +{np.alertnessGainAfter2h}%）
                  </div>
                  <p className="text-[11px] text-[#6E6C66]">
                    浅睡眠回血推荐，也可点右上角自由改时长
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => store.addNap(np.start_hour, np.duration_min)}
                  className="np-press rounded-full bg-[#1F7A5C] px-3 py-1 text-[11.5px] font-semibold text-[#FAF9F6]"
                >
                  + 加入
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="np-glass-card p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-bold text-[#161615]">
            {dayTag(selectedDay)}的日程安排（{dayPlacements.length}）
          </h3>
          <span className="text-[11px] text-[#6E6C66]">点击进入调整时间</span>
        </div>
        {dayPlacements.length === 0 ? (
          <p className="py-3 text-center text-[12px] text-[#6E6C66]">
            {dayTag(selectedDay)}暂未安排日程
          </p>
        ) : (
          <div className="space-y-2">
            {dayPlacements.map((p) => {
              const meta = cognitiveLoadMeta(p.cognitive_load);
              const isRisk = p.fitStatus === 'mismatch_risk';
              return (
                <button
                  key={p.taskId}
                  type="button"
                  onClick={() => router.push({ kind: 'task-detail', taskId: p.taskId })}
                  className={`np-card-interactive group flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left ${
                    isRisk
                      ? 'border-[#FF4D00]/35 bg-[#FF4D00]/[0.06]'
                      : 'border-black/[0.06] bg-white/65'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-semibold text-[#161615]">
                        {p.title}
                      </span>
                      <span
                        className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          color: meta.color,
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                        }}
                      >
                        {meta.short}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6E6C66] tabular-nums">
                      {formatDayClock(p.start_hour)}–{formatClock(p.end_hour)} · 预计精力{' '}
                      {p.avgAlertness}%
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
