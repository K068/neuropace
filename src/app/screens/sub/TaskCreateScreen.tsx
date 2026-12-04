import { Lock, LockOpen, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CognitiveLoadLevel } from '../../../core';
import { GlassSlider } from '../../components/shared/GlassSlider';
import { TimePickerControl } from '../../components/shared/TimePickerControl';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatClock, formatDayClock } from '../../utils/timeFormat';

interface TaskCreateScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function TaskCreateScreen({ store, router }: TaskCreateScreenProps) {
  const { input, output } = store;
  const [title, setTitle] = useState('');
  const [isFixed, setIsFixed] = useState(false);
  const [load, setLoad] = useState<CognitiveLoadLevel>(3);
  const [startHour, setStartHour] = useState(
    Math.min(70, Math.round((input.nowHour + 1) * 2) / 2)
  );
  const [durationMin, setDurationMin] = useState(90);

  const previewAlertness = useMemo(() => {
    const pts = output.timeline.points;
    if (pts.length === 0) return 65;
    let best = pts[0];
    let diff = Math.abs(best.t - startHour);
    for (const p of pts) {
      const d = Math.abs(p.t - startHour);
      if (d < diff) {
        best = p;
        diff = d;
      }
    }
    return best.alertness;
  }, [output.timeline.points, startHour]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    store.addTask({
      title: trimmed,
      is_fixed: isFixed,
      cognitive_load: load,
      start_time: startHour,
      duration_min: durationMin,
      source: 'manual',
    });
    router.pop();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 p-3.5">
      <div className="np-glass-card space-y-4 p-4">
        <div>
          <label className="block text-[12px] font-semibold text-[#6E6C66]">
            要做什么事？
          </label>
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：写项目方案 / 下午英语课"
            className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-white/85 px-3 py-2.5 text-[13px] text-[#161615] placeholder:text-[#8C8980] focus:border-[#254EDB] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="np-subcard flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2">
            {isFixed ? (
              <Lock className="h-4 w-4 text-[#161615]" />
            ) : (
              <LockOpen className="h-4 w-4 text-[#254EDB]" />
            )}
            <span className="text-[12.5px] font-semibold text-[#161615]">
              {isFixed ? '固定时间（到点必须开始）' : '可调整时间（方便自动安排）'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsFixed((v) => !v)}
            className={`np-press rounded-full px-3 py-1 text-[11.5px] font-semibold ${
              isFixed
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'border border-black/[0.08] bg-white text-[#161615]'
            }`}
          >
            {isFixed ? '已固定' : '设为固定'}
          </button>
        </div>

        <div>
          <div className="mb-1.5 text-[11.5px] font-medium text-[#6E6C66]">费脑程度</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { level: 3 as CognitiveLoadLevel, label: '费脑任务' },
                { level: 2 as CognitiveLoadLevel, label: '日常事务' },
                { level: 1 as CognitiveLoadLevel, label: '轻松杂事' },
              ] as const
            ).map((item) => (
              <button
                key={item.level}
                type="button"
                onClick={() => setLoad(item.level)}
                className={`np-press rounded-xl border py-2 text-[12px] font-semibold ${
                  load === item.level
                    ? 'border-[#254EDB] bg-[#EEF2FF] text-[#254EDB]'
                    : 'border-black/[0.06] bg-white/75 text-[#161615]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <TimePickerControl
          label="计划开始时间"
          value={startHour}
          min={0}
          max={71.5}
          stepMin={15}
          showDaySelector={true}
          anchorDateIso={input.anchorDateIso}
          activeColor="#254EDB"
          helperText={`${formatDayClock(startHour)} – ${formatClock(
            startHour + durationMin / 60
          )}`}
          quickPresets={[
            { label: '09:00', hour24: 9 },
            { label: '13:30', hour24: 13.5 },
            { label: '15:30', hour24: 15.5 },
            { label: '19:30', hour24: 19.5 },
          ]}
          onChange={setStartHour}
        />

        <div className="np-subcard flex items-center justify-between px-3 py-2 text-[12px] tabular-nums">
          <span className="text-[#6E6C66]">届时预计精力</span>
          <span
            className={`font-bold ${
              previewAlertness >= 70
                ? 'text-[#1F7A5C]'
                : previewAlertness < 45
                  ? 'text-[#FF4D00]'
                  : 'text-[#161615]'
            }`}
          >
            {previewAlertness.toFixed(0)}%
            {load === 3 && previewAlertness < 55 ? '（有点疲惫，建议换个时间）' : ''}
          </span>
        </div>

        <GlassSlider
          label="需要多久"
          value={durationMin}
          min={15}
          max={360}
          step={15}
          unit="分钟"
          displayValue={`${durationMin} 分钟`}
          activeColor="#161615"
          quickPresets={[
            { label: '30分钟', value: 30 },
            { label: '60分钟', value: 60 },
            { label: '90分钟', value: 90 },
            { label: '120分钟', value: 120 },
          ]}
          onChange={(nextDur) => setDurationMin(Math.round(nextDur))}
        />
      </div>

      <button
        type="submit"
        className="np-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#161615] py-3 text-[13px] font-semibold text-[#FAF9F6] shadow-sm hover:opacity-90"
      >
        <Plus className="h-4 w-4" />
        保存日程
      </button>
    </form>
  );
}
