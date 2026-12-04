import { AlertTriangle, BedDouble, CheckCircle2, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { evaluateSandbox } from '../../../core';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatClock, formatDayClock } from '../../utils/timeFormat';
import { GlassSlider } from '../../components/shared/GlassSlider';
import { TimePickerControl } from '../../components/shared/TimePickerControl';

interface NapEditorScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
  napId?: string;
  initialStartHour?: number;
  initialDurationMin?: number;
}

function nearestAlertnessAt(
  points: Array<{ t: number; alertness: number }>,
  targetHour: number
): number {
  if (points.length === 0) return 60;
  let best = points[0];
  let diff = Math.abs(best.t - targetHour);
  for (const p of points) {
    const d = Math.abs(p.t - targetHour);
    if (d < diff) {
      best = p;
      diff = d;
    }
  }
  return best.alertness;
}

export function NapEditorScreen({
  store,
  router,
  napId,
  initialStartHour,
  initialDurationMin,
}: NapEditorScreenProps) {
  const { input } = store;
  const existingNap = useMemo(
    () => (napId ? input.naps.find((n) => n.id === napId) : undefined),
    [input.naps, napId]
  );

  const [startHour, setStartHour] = useState<number>(() => {
    if (existingNap) return existingNap.start_hour;
    if (initialStartHour !== undefined) return initialStartHour;
    return Math.min(71, Number((Math.round(input.nowHour * 4) / 4).toFixed(2)));
  });

  const [durationMin, setDurationMin] = useState<number>(() => {
    if (existingNap) return existingNap.duration_min;
    if (initialDurationMin !== undefined) return initialDurationMin;
    return 20;
  });

  const endHour = Number(Math.min(72, startHour + durationMin / 60).toFixed(2));
  const localStartHour = ((startHour % 24) + 24) % 24;

  // 实时带入底层生理引擎仿真：对比小睡前后的清醒度变化与今晚入睡影响
  const impact = useMemo(() => {
    const previewId = existingNap?.id ?? '__preview-nap__';
    const baseNaps = input.naps.filter((n) => n.id !== previewId);

    const withoutNap = evaluateSandbox({
      ...input,
      naps: baseNaps,
    });
    const withNap = evaluateSandbox({
      ...input,
      naps: [
        ...baseNaps,
        {
          id: previewId,
          start_hour: startHour,
          duration_min: durationMin,
          label: `${durationMin}分钟小睡`,
        },
      ],
    });

    const probeAfter2h = Math.min(71.5, endHour + 2.0);
    const gainAfter2h = Math.round(
      nearestAlertnessAt(withNap.timeline.points, probeAfter2h) -
        nearestAlertnessAt(withoutNap.timeline.points, probeAfter2h)
    );

    const probeWake30m = Math.min(71.5, endHour + 0.35);
    const inertiaDelta = Math.round(
      nearestAlertnessAt(withNap.timeline.points, probeWake30m) -
        nearestAlertnessAt(withoutNap.timeline.points, probeWake30m)
    );

    const bedShift = Number(
      (
        withNap.tonightBedtimeDeadline.latestBedHour -
        withoutNap.tonightBedtimeDeadline.latestBedHour
      ).toFixed(2)
    );

    return {
      gainAfter2h,
      inertiaDelta,
      bedShift,
      tonightBedText: formatClock(withNap.tonightBedtimeDeadline.latestBedHour),
    };
  }, [input, existingNap?.id, startHour, durationMin, endHour]);

  const inertiaAdvice = useMemo(() => {
    if (durationMin <= 25) {
      return {
        tone: 'good' as const,
        title: '清爽回血档位（10～25 分钟）',
        desc: '处于浅睡眠阶段醒来，几乎不会发懵，适合午间快速恢复专注力。',
      };
    }
    if (durationMin < 70) {
      return {
        tone: 'warn' as const,
        title: '容易睡沉发懵区间（26～69 分钟）',
        desc: '容易刚好进入深睡后被闹钟叫醒，刚醒半小时可能有些昏沉；建议缩短到 20 分钟左右，或延至 90 分钟走完一个完整周期。',
      };
    }
    return {
      tone: 'mid' as const,
      title: '完整周期深休（70～120 分钟）',
      desc: '能实打实补回较多精力，醒后昏沉较轻；注意别安排太晚，以免晚上不容易困。',
    };
  }, [durationMin]);

  const isLateNap = localStartHour >= 16.5;

  const handleSave = () => {
    const label = `${durationMin}分钟小睡`;
    if (existingNap) {
      store.updateNap(existingNap.id, startHour, durationMin, label);
    } else {
      store.addNap(startHour, durationMin, label);
    }
    router.pop();
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 核心配置卡 */}
      <section className="np-glass-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14.5px] font-bold text-[#161615]">
              {existingNap ? '编辑小睡窗口' : '安排一次自定义小睡'}
            </h3>
            <p className="text-[11px] text-[#6E6C66]">
              不再局限于 20 分钟，可自由调整开始时刻与睡眠时长
            </p>
          </div>
          <span className="rounded-full bg-[#1F7A5C]/12 px-3 py-1 text-[11px] font-semibold text-[#1F7A5C] tabular-nums">
            {formatDayClock(startHour)} – {formatClock(endHour)}
          </span>
        </div>

        <TimePickerControl
          label="小睡开始时间"
          value={startHour}
          min={0}
          max={71.5}
          stepMin={15}
          showDaySelector={true}
          anchorDateIso={input.anchorDateIso}
          activeColor="#1F7A5C"
          helperText={`约 ${formatClock(endHour)} 醒来`}
          quickPresets={[
            { label: '12:30', hour24: 12.5 },
            { label: '13:30', hour24: 13.5 },
            { label: '14:30', hour24: 14.5 },
            { label: '16:00', hour24: 16 },
          ]}
          onChange={setStartHour}
        />

        <GlassSlider
          label="计划小睡时长"
          value={durationMin}
          min={10}
          max={120}
          step={5}
          unit="分钟"
          displayValue={`${durationMin} 分钟`}
          activeColor={durationMin >= 26 && durationMin < 70 ? '#B45309' : '#1F7A5C'}
          quickPresets={[
            { label: '15分 快充', value: 15 },
            { label: '20分 清爽', value: 20 },
            { label: '45分 深度', value: 45 },
            { label: '90分 完整周期', value: 90 },
          ]}
          onChange={(v) => setDurationMin(Math.round(v))}
        />
      </section>

      {/* 底层生理引擎实时推演反馈 */}
      <section
        className={`np-glass-card space-y-2.5 p-4 ${
          inertiaAdvice.tone === 'warn'
            ? 'border-[#B45309]/30 bg-[#B45309]/[0.04]'
            : 'border-[#1F7A5C]/25 bg-[#1F7A5C]/[0.04]'
        }`}
      >
        <div className="flex items-center gap-1.5">
          {inertiaAdvice.tone === 'warn' ? (
            <AlertTriangle className="h-4 w-4 text-[#B45309]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-[#1F7A5C]" />
          )}
          <span className="text-[13px] font-bold text-[#161615]">{inertiaAdvice.title}</span>
        </div>

        <p className="text-[11.5px] leading-relaxed text-[#52504A]">{inertiaAdvice.desc}</p>

        <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
          <div className="np-subcard px-2.5 py-2">
            <div className="text-[10px] text-[#6E6C66]">醒后 2 小时精力</div>
            <div
              className={`mt-0.5 text-[14px] font-bold ${
                impact.gainAfter2h >= 0 ? 'text-[#1F7A5C]' : 'text-[#FF4D00]'
              }`}
            >
              {impact.gainAfter2h >= 0 ? `+${impact.gainAfter2h}%` : `${impact.gainAfter2h}%`}
            </div>
          </div>

          <div className="np-subcard px-2.5 py-2">
            <div className="text-[10px] text-[#6E6C66]">醒后 20 分钟体感</div>
            <div
              className={`mt-0.5 text-[13px] font-bold ${
                impact.inertiaDelta < -4 ? 'text-[#B45309]' : 'text-[#161615]'
              }`}
            >
              {impact.inertiaDelta < -4 ? `略发懵 (${impact.inertiaDelta}%)` : '较清醒'}
            </div>
          </div>

          <div className="np-subcard px-2.5 py-2">
            <div className="text-[10px] text-[#6E6C66]">今晚建议入睡</div>
            <div className="mt-0.5 text-[13px] font-bold text-[#161615]">
              {impact.tonightBedText}
            </div>
          </div>
        </div>

        {isLateNap && (
          <div className="flex items-start gap-1.5 rounded-xl bg-[#FF4D00]/10 px-3 py-2 text-[11px] text-[#FF4D00]">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              这次小睡安排在下午四点半之后，可能会稍微推迟晚上犯困的时间，建议控制好时长。
            </span>
          </div>
        )}
      </section>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          className="np-press flex-1 rounded-xl bg-[#1F7A5C] py-3 text-[13px] font-semibold text-[#FAF9F6] shadow-xs"
        >
          {existingNap ? '保存小睡修改' : '+ 加入这个小睡计划'}
        </button>

        {existingNap && (
          <button
            type="button"
            onClick={() => {
              store.removeNap(existingNap.id);
              router.pop();
            }}
            className="np-press inline-flex items-center gap-1 rounded-xl border border-[#FF4D00]/30 bg-white/80 px-4 py-3 text-[12.5px] font-semibold text-[#FF4D00]"
          >
            <Trash2 className="h-4 w-4" />
            删除
          </button>
        )}
      </div>

      {/* 已安排小睡快捷列表 */}
      {input.naps.length > 0 && (
        <section className="np-glass-card space-y-2 p-3.5">
          <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#161615]">
            <BedDouble className="h-3.5 w-3.5 text-[#1F7A5C]" />
            当前已安排的小睡（{input.naps.length}）
          </div>
          <div className="space-y-1.5">
            {input.naps.map((n) => (
              <div
                key={n.id}
                className="np-subcard flex items-center justify-between gap-2 px-3 py-2 text-[12px] tabular-nums"
              >
                <span className="font-medium text-[#161615]">
                  {formatDayClock(n.start_hour)} –{' '}
                  {formatClock(n.start_hour + n.duration_min / 60)} · {n.duration_min} 分钟
                </span>
                <button
                  type="button"
                  onClick={() => store.removeNap(n.id)}
                  className="text-[11px] font-semibold text-[#FF4D00]"
                >
                  移除
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
