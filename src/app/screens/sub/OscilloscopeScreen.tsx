import { ChevronRight } from 'lucide-react';
import { HardwareFader } from '../../../prototype/HardwareFader';
import { Oscilloscope72h } from '../../components/shared/Oscilloscope72h';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { cognitiveLoadMeta, formatClock, formatDayClock } from '../../utils/timeFormat';

interface OscilloscopeScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function OscilloscopeScreen({ store, router }: OscilloscopeScreenProps) {
  const { input, output } = store;

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card space-y-2.5 p-3.5">
        <HardwareFader
          label="拖动滑块或点击下方曲线，预演任意时刻状态"
          value={input.nowHour}
          min={0}
          max={71}
          step={0.5}
          displayValue={formatDayClock(input.nowHour)}
          bubbleText={formatDayClock(input.nowHour)}
          activeColor="#254EDB"
          tickCount={12}
          majorEvery={4}
          onChange={store.setNowHour}
        />
        {!store.isLiveTime && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={store.syncToNow}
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
        onScrubNow={store.setNowHour}
        onApplyNapPatch={(np) => store.addNap(np.start_hour, np.duration_min)}
      />

      {output.napPatches.length > 0 && (
        <section className="np-glass-card border-[#1F7A5C]/25 bg-[#1F7A5C]/[0.05] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[13px] font-bold text-[#1F7A5C]">午间小睡恢复建议</h3>
            <span className="text-[11px] text-[#1F7A5C]">点击即可加入日程</span>
          </div>
          <div className="space-y-2">
            {output.napPatches.slice(0, 2).map((np, idx) => (
              <div
                key={`${np.start_hour}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white/80 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold text-[#161615] tabular-nums">
                    {formatDayClock(np.start_hour)} · 小睡 20 分钟（醒后精力 +{np.alertnessGainAfter2h}%）
                  </div>
                  <p className="text-[11px] text-[#6E6C66]">
                    比睡 50 分钟更清爽，不容易醒后发懵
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
        </section>
      )}

      <section className="np-glass-card p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-bold text-[#161615]">这段时间的日程安排</h3>
          <span className="text-[11px] text-[#6E6C66]">点击进入调整时间</span>
        </div>
        <div className="space-y-2">
          {output.placements.map((p) => {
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
      </section>
    </div>
  );
}
