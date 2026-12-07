import { Lock, LockOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type {
  CognitiveLoadLevel,
  NapPatchRecommendation,
  NapPlanItem,
  ScheduledTaskPlacement,
  ScheduleTaskItem,
} from '../../../core';
import { sanitizeUiText } from '../../utils/plainCopy';
import {
  cognitiveLoadMeta,
  formatClock,
  formatDayClock,
  formatTimeSpan,
  getDayIndex,
} from '../../utils/timeFormat';

interface TaskScheduleTrackProps {
  placements: ScheduledTaskPlacement[];
  naps: NapPlanItem[];
  napPatches: NapPatchRecommendation[];
  mismatchCount: number;
  onAddTask: (task: Omit<ScheduleTaskItem, 'id'>) => void;
  onRemoveTask: (taskId: string) => void;
  onToggleFixed: (taskId: string) => void;
  onApplyOptimized: () => void;
  onApplyNapPatch: (patch: NapPatchRecommendation) => void;
  onRemoveNap: (napId: string) => void;
}

export function TaskScheduleTrack({
  placements,
  naps,
  napPatches,
  mismatchCount,
  onAddTask,
  onRemoveTask,
  onToggleFixed,
  onApplyOptimized,
  onApplyNapPatch,
  onRemoveNap,
}: TaskScheduleTrackProps) {
  const [title, setTitle] = useState('');
  const [isFixed, setIsFixed] = useState(false);
  const [load, setLoad] = useState<CognitiveLoadLevel>(3);
  const [startHour, setStartHour] = useState(14);
  const [durationMin, setDurationMin] = useState(90);

  const selectedDayIdx = getDayIndex(startHour);
  const selectedClockStr = formatClock(startHour);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    onAddTask({
      title: trimmed,
      is_fixed: isFixed,
      cognitive_load: load,
      start_time: startHour,
      duration_min: durationMin,
      source: 'manual',
    });
    setTitle('');
  };

  return (
    <div className="space-y-3">
      {/* 20 分钟午间短睡建议 */}
      {napPatches.length > 0 && (
        <div className="rounded-sm border border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.04] p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#1F7A5C]">午间短睡建议</span>
            <span className="text-[11px] text-[#6E6C66]">短睡 20 分钟更不容易醒后发懵</span>
          </div>
          <div className="space-y-2">
            {napPatches.slice(0, 2).map((np, idx) => (
              <div
                key={`${np.start_hour}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#DFDDD4] bg-[#FAF9F6] px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-[#161615] tabular-nums">
                    <span>{formatDayClock(np.start_hour)} · 20 分钟小睡</span>
                    <span className="rounded-sm bg-[#1F7A5C]/10 px-1.5 py-0.5 text-[10px] text-[#1F7A5C]">
                      2 小时后精力 +{np.alertnessGainAfter2h}%
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6E6C66]">
                    相比睡 50 分钟：醒来更不容易发懵，今晚睡眠质量也能少掉 {np.vs50mBedtimePenaltyPct}%。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyNapPatch(np)}
                  className="shrink-0 rounded-sm border border-[#1F7A5C] bg-[#1F7A5C] px-2.5 py-1 text-[11px] font-medium text-[#FAF9F6] transition hover:opacity-90"
                >
                  + 加入 20 分钟小睡
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 已安排的小睡 */}
      {naps.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {naps.map((n) => (
            <span
              key={n.id}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#1F7A5C]/40 bg-[#FAF9F6] px-2 py-1 text-[11px] text-[#1F7A5C] tabular-nums"
            >
              <span>
                小睡 {formatDayClock(n.start_hour)} ({n.duration_min} 分钟)
              </span>
              <button
                type="button"
                onClick={() => onRemoveNap(n.id)}
                className="text-[#8C8980] hover:text-[#FF4D00]"
                aria-label="移除小睡"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* 任务时间轴与一键重排 */}
      <div className="rounded-sm border border-[#DFDDD4] bg-[#FAF9F6] p-3">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[10.5px] font-semibold text-[#6E6C66]">日程时间轴</span>
            <h3 className="text-[13px] font-semibold text-[#161615]">
              固定日程与可调待办
              {mismatchCount > 0 && (
                <span className="ml-2 rounded-sm bg-[#FF4D00]/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#FF4D00]">
                  {mismatchCount} 项时段太累
                </span>
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={onApplyOptimized}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[#254EDB] bg-[#254EDB] px-2.5 py-1 text-[11px] font-medium text-[#FAF9F6] transition hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            自动避开固定日程重排
          </button>
        </div>

        <div className="space-y-1.5">
          {placements.map((p) => {
            const meta = cognitiveLoadMeta(p.cognitive_load);
            const isRisk = p.fitStatus === 'mismatch_risk';
            return (
              <div
                key={p.taskId}
                className={`flex items-center justify-between gap-2 rounded-sm border px-2.5 py-2 text-[12px] ${
                  isRisk
                    ? 'border-[#FF4D00]/50 bg-[#FF4D00]/[0.04]'
                    : 'border-[#E5E3DA] bg-[#F2F1EC]/50'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleFixed(p.taskId)}
                    title={p.is_fixed ? '固定日程 (点击转为可调)' : '可调待办 (点击转为固定)'}
                    className={`rounded-sm border p-1 transition ${
                      p.is_fixed
                        ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                        : 'border-[#D6D3C9] bg-[#FAF9F6] text-[#6E6C66]'
                    }`}
                  >
                    {p.is_fixed ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-semibold text-[#161615]">{p.title}</span>
                      <span
                        className="rounded-sm border px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          color: meta.color,
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                        }}
                      >
                        {meta.short}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] tabular-nums">
                      <span>{formatTimeSpan(p.start_hour, p.end_hour)}</span>
                      <span>· 预计精力 {p.avgAlertness}%</span>
                      <span className={isRisk ? 'font-medium text-[#FF4D00]' : 'text-[#8C8980]'}>
                        {sanitizeUiText(p.reason)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveTask(p.taskId)}
                  className="shrink-0 p-1 text-[#8C8980] transition hover:text-[#FF4D00]"
                  aria-label="删除任务"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* 快速添加任务 */}
        <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E5E3DA] pt-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="添加日程或待办（如：算法练习 / 组会）"
            className="min-w-[160px] flex-1 rounded-sm border border-[#D6D3C9] bg-[#FAF9F6] px-2.5 py-1.5 text-[12px] text-[#161615] placeholder:text-[#8C8980] focus:border-[#254EDB] focus:outline-none"
          />
          <select
            value={load}
            onChange={(e) => setLoad(Number(e.target.value) as CognitiveLoadLevel)}
            className="rounded-sm border border-[#D6D3C9] bg-[#FAF9F6] px-2 py-1.5 text-[11px] text-[#161615]"
          >
            <option value={3}>费脑任务</option>
            <option value={2}>日常事务</option>
            <option value={1}>轻松杂事</option>
          </select>
          <select
            value={selectedDayIdx}
            onChange={(e) => {
              const d = Number(e.target.value);
              const localH = ((startHour % 24) + 24) % 24;
              setStartHour(Number((d * 24 + localH).toFixed(2)));
            }}
            className="rounded-sm border border-[#D6D3C9] bg-[#FAF9F6] px-2 py-1.5 text-[11px] text-[#161615]"
          >
            <option value={0}>今天</option>
            <option value={1}>明天</option>
            <option value={2}>后天</option>
          </select>
          <input
            type="time"
            value={selectedClockStr}
            onChange={(e) => {
              const parts = e.target.value.split(':').map(Number);
              if (parts.length === 2 && !parts.some(Number.isNaN)) {
                setStartHour(Number((selectedDayIdx * 24 + parts[0] + parts[1] / 60).toFixed(2)));
              }
            }}
            className="rounded-sm border border-[#D6D3C9] bg-[#FAF9F6] px-2 py-1.5 text-[11px] tabular-nums"
          />
          <input
            type="number"
            min={15}
            max={360}
            step={15}
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value))}
            className="w-16 rounded-sm border border-[#D6D3C9] bg-[#FAF9F6] px-2 py-1.5 text-[11px] tabular-nums"
          />
          <span className="text-[11px] text-[#8C8980]">分钟</span>
          <button
            type="button"
            onClick={() => setIsFixed((v) => !v)}
            className={`rounded-sm border px-2 py-1.5 text-[11px] font-medium ${
              isFixed
                ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                : 'border-[#D6D3C9] bg-[#FAF9F6] text-[#6E6C66]'
            }`}
          >
            {isFixed ? '固定' : '可调'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-sm border border-[#161615] bg-[#161615] px-2.5 py-1.5 text-[11px] font-medium text-[#FAF9F6] transition hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            添加
          </button>
        </form>
      </div>
    </div>
  );
}
