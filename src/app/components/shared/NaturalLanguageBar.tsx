import { Check, CornerDownLeft, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { ScheduleTaskItem } from '../../../core';
import { formatDayClock } from '../../utils/timeFormat';

interface NaturalLanguageBarProps {
  onParseText: (text: string) => Promise<{
    tasks: ScheduleTaskItem[];
    usedFallback: boolean;
    warnings: string[];
  }>;
  onConfirmTasks: (tasks: ScheduleTaskItem[]) => void;
  compact?: boolean;
}

export function NaturalLanguageBar({
  onParseText,
  onConfirmTasks,
  compact = false,
}: NaturalLanguageBarProps) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState<ScheduleTaskItem[] | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    const res = await onParseText(trimmed);
    setPending(res.tasks);
    setStatusNote(res.warnings.length > 0 ? res.warnings.join('；') : null);
  };

  const handleConfirm = () => {
    if (!pending || pending.length === 0) return;
    onConfirmTasks(pending);
    setPending(null);
    setStatusNote(null);
    setText('');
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
                ? '说说你的安排，如：明早9点开会，下午写2小时方案'
                : '直接说你的安排，例如：“明天上午9点固定高数课，下午写2小时论文”'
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

      {pending && (
        <div className="np-pop-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#254EDB]/25 bg-[#EEF2FF]/85 px-3 py-2 text-[11.5px] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#254EDB]">已识别 ({pending.length}):</span>
            {pending.map((t) => (
              <span
                key={t.id}
                className="rounded-full bg-white/90 px-2.5 py-0.5 text-[#161615] shadow-xs tabular-nums"
              >
                {t.is_fixed ? '固定 · ' : ''}
                {t.title} · {t.start_time !== undefined ? formatDayClock(t.start_time) : '灵活'} (
                {t.duration_min}分钟)
              </span>
            ))}
            {statusNote && <span className="text-[#6E6C66]">{statusNote}</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleConfirm}
              className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-3 py-1 font-semibold text-[#FAF9F6]"
            >
              <Check className="h-3 w-3" /> 添加到日程
            </button>
            <button
              type="button"
              onClick={() => {
                setPending(null);
                setStatusNote(null);
              }}
              className="np-press inline-flex items-center gap-0.5 rounded-full bg-white/80 px-2.5 py-1 text-[#6E6C66]"
            >
              <X className="h-3 w-3" /> 取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
