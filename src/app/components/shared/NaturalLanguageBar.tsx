import { BedDouble, Check, Coffee, CornerDownLeft, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { ScheduleTaskItem, StimulantDrinkKind } from '../../../core';
import {
  type ParsedDrinkIntent,
  type ParsedNapIntent,
  type ParsedScheduleTaskDraft,
  type ParsedTaskMutation,
  formatMutationSummary,
  parseLocalScheduleUtterance,
} from '../../nlu/scheduleNlu';
import { dayTag, formatDayClock, getDayIndex } from '../../utils/timeFormat';

interface NaturalLanguageBarProps {
  anchorDateIso: string;
  nowHour: number;
  existingTasks?: ScheduleTaskItem[];
  onConfirmTasks: (tasks: ScheduleTaskItem[]) => void;
  onAddNap?: (startHour: number, durationMin: number, label?: string) => void;
  onAddDrink?: (timeHour: number, kind: StimulantDrinkKind, mg: number, label: string) => void;
  onMutateTask?: (mut: ParsedTaskMutation) => void;
  compact?: boolean;
}

export function NaturalLanguageBar({
  anchorDateIso,
  nowHour,
  existingTasks = [],
  onConfirmTasks,
  onAddNap,
  onAddDrink,
  onMutateTask,
  compact = false,
}: NaturalLanguageBarProps) {
  const [text, setText] = useState('');
  const [draftTasks, setDraftTasks] = useState<ParsedScheduleTaskDraft[] | null>(null);
  const [draftNaps, setDraftNaps] = useState<ParsedNapIntent[]>([]);
  const [draftDrinks, setDraftDrinks] = useState<ParsedDrinkIntent[]>([]);
  const [draftMutations, setDraftMutations] = useState<ParsedTaskMutation[]>([]);
  const [assistantSummary, setAssistantSummary] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const hasAnyDraft =
    (draftTasks && draftTasks.length > 0) ||
    draftNaps.length > 0 ||
    draftDrinks.length > 0 ||
    draftMutations.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    const res = parseLocalScheduleUtterance(trimmed, anchorDateIso, nowHour, existingTasks);
    setDraftTasks(res.tasks);
    setDraftNaps(res.naps);
    setDraftDrinks(res.drinks);
    setDraftMutations(res.mutations);
    setAssistantSummary(res.assistantSummary);
    setStatusNote(res.warnings.length > 0 ? res.warnings.join('；') : null);
  };

  const handleClear = () => {
    setDraftTasks(null);
    setDraftNaps([]);
    setDraftDrinks([]);
    setDraftMutations([]);
    setAssistantSummary(null);
    setStatusNote(null);
  };

  const handleConfirm = () => {
    if (draftTasks && draftTasks.length > 0) {
      onConfirmTasks(draftTasks.map((d) => d.task));
    }
    if (onAddNap) {
      for (const nap of draftNaps) {
        onAddNap(nap.startHour, nap.durationMin, nap.label);
      }
    }
    if (onAddDrink) {
      for (const drk of draftDrinks) {
        onAddDrink(drk.timeHour, drk.kind, drk.mg, drk.label);
      }
    }
    if (onMutateTask) {
      for (const mut of draftMutations) {
        onMutateTask(mut);
      }
    }
    handleClear();
    setText('');
  };

  const patchTaskDraft = (
    idx: number,
    patch: Partial<ScheduleTaskItem>,
    clearSlot?: 'time' | 'duration'
  ) => {
    setDraftTasks((prev) =>
      prev
        ? prev.map((item, i) =>
            i === idx
              ? {
                  task: { ...item.task, ...patch },
                  missingSlots: clearSlot
                    ? item.missingSlots.filter((s) => s !== clearSlot)
                    : item.missingSlots,
                }
              : item
          )
        : prev
    );
  };

  return (
    <div className="space-y-2">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Sparkles className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#254EDB]" />
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              compact
                ? '如：明天两点半到四点开会，或刚才喝了一杯美式'
                : '直接说你的安排，如：“明天上午9点半到11点开会，下午写2小时方案”'
            }
            className="w-full rounded-xl border border-black/[0.08] bg-white/80 py-2 pr-3 pl-9 text-[12.5px] text-[#161615] backdrop-blur-md placeholder:text-[#8C8980] focus:border-[#254EDB] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="np-press inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#161615] px-3 py-2 text-[12px] font-semibold text-[#FAF9F6] hover:opacity-90"
        >
          <CornerDownLeft className="h-3.5 w-3.5" />
          识别
        </button>
      </form>

      {assistantSummary && (
        <div className="np-pop-in space-y-2.5 rounded-2xl border border-[#254EDB]/25 bg-[#EEF2FF]/90 p-3 text-[11.5px] backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold text-[#254EDB]">{assistantSummary}</span>
            <button
              type="button"
              onClick={handleClear}
              className="np-press shrink-0 rounded-full p-0.5 text-[#6E6C66] hover:bg-black/[0.06]"
              aria-label="关闭识别卡片"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {statusNote && (
            <div className="rounded-lg bg-[#B45309]/10 px-2.5 py-1 text-[11px] text-[#B45309]">
              {statusNote}
            </div>
          )}

          {/* 日程草稿与缺项快速补全 */}
          {draftTasks && draftTasks.length > 0 && (
            <div className="space-y-2">
              {draftTasks.map((draft, idx) => {
                const t = draft.task;
                const startHr = t.start_time ?? nowHour;
                const activeDay = getDayIndex(startHr);
                const missingTime = draft.missingSlots.includes('time');
                const missingDur = draft.missingSlots.includes('duration');

                return (
                  <div
                    key={t.id}
                    className="space-y-1.5 rounded-xl border border-white/85 bg-white/90 p-2.5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="font-semibold text-[#161615] tabular-nums">
                        {t.title} · {formatDayClock(startHr)} ({t.duration_min}分钟)
                      </div>
                      <button
                        type="button"
                        onClick={() => patchTaskDraft(idx, { is_fixed: !t.is_fixed })}
                        className={`np-press rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.is_fixed
                            ? 'bg-[#161615] text-[#FAF9F6]'
                            : 'bg-[#254EDB]/12 text-[#254EDB]'
                        }`}
                      >
                        {t.is_fixed ? '固定时间' : '可自动调'}
                      </button>
                    </div>

                    {(missingTime || missingDur) && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {missingTime && (
                          <>
                            <span className="text-[10px] font-semibold text-[#B45309]">
                              几点？
                            </span>
                            {([0, 1, 2] as const).map((d) => (
                              <button
                                key={`d-${d}`}
                                type="button"
                                onClick={() =>
                                  patchTaskDraft(
                                    idx,
                                    { start_time: d * 24 + (startHr % 24) },
                                    'time'
                                  )
                                }
                                className={`np-press rounded-full px-2 py-0.5 text-[10px] ${
                                  activeDay === d
                                    ? 'bg-[#161615] text-[#FAF9F6]'
                                    : 'bg-black/[0.06] text-[#52504A]'
                                }`}
                              >
                                {dayTag(d)}
                              </button>
                            ))}
                            {[9, 14, 19.5].map((h) => (
                              <button
                                key={`h-${h}`}
                                type="button"
                                onClick={() =>
                                  patchTaskDraft(
                                    idx,
                                    { start_time: activeDay * 24 + h },
                                    'time'
                                  )
                                }
                                className="np-press rounded-full bg-[#B45309]/12 px-2 py-0.5 text-[10px] font-medium text-[#B45309] tabular-nums"
                              >
                                {h === 19.5 ? '19:30' : `${String(h).padStart(2, '0')}:00`}
                              </button>
                            ))}
                          </>
                        )}

                        {missingDur && (
                          <>
                            <span className="ml-1 text-[10px] font-semibold text-[#B45309]">
                              多久？
                            </span>
                            {[30, 60, 90, 120].map((m) => (
                              <button
                                key={`m-${m}`}
                                type="button"
                                onClick={() =>
                                  patchTaskDraft(idx, { duration_min: m }, 'duration')
                                }
                                className={`np-press rounded-full px-2 py-0.5 text-[10px] tabular-nums ${
                                  t.duration_min === m
                                    ? 'bg-[#254EDB] text-white'
                                    : 'bg-black/[0.06] text-[#52504A]'
                                }`}
                              >
                                {m}分
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 小睡 / 提神饮品 / 调整已有日程识别徽章 */}
          {(draftNaps.length > 0 || draftDrinks.length > 0 || draftMutations.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {draftNaps.map((nap) => (
                <span
                  key={nap.id}
                  className="inline-flex items-center gap-1 rounded-full bg-[#1F7A5C]/15 px-2.5 py-1 text-[11px] font-semibold text-[#1F7A5C] tabular-nums"
                >
                  <BedDouble className="h-3 w-3" />
                  小睡 {formatDayClock(nap.startHour)} · {nap.durationMin}分钟
                </span>
              ))}
              {draftDrinks.map((drk) => (
                <span
                  key={drk.id}
                  className="inline-flex items-center gap-1 rounded-full bg-[#B45309]/15 px-2.5 py-1 text-[11px] font-semibold text-[#B45309] tabular-nums"
                >
                  <Coffee className="h-3 w-3" />
                  {drk.label} · {formatDayClock(drk.timeHour)}
                </span>
              ))}
              {draftMutations.map((mut) => (
                <span
                  key={mut.id}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FF4D00]/12 px-2.5 py-1 text-[11px] font-semibold text-[#FF4D00] tabular-nums"
                >
                  {formatMutationSummary(mut)}
                </span>
              ))}
            </div>
          )}

          {hasAnyDraft && (
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleClear}
                className="np-press rounded-full bg-white/80 px-3 py-1 text-[11px] font-medium text-[#6E6C66]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-3.5 py-1 text-[11.5px] font-semibold text-[#FAF9F6]"
              >
                <Check className="h-3.5 w-3.5" />
                确认写入日程
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
