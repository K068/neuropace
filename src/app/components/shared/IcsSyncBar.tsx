import { CalendarArrowDown, CalendarArrowUp } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ScheduleTaskItem } from '../../../core';
import { downloadTextFile } from '../../bridge/platformBridge';

interface IcsSyncBarProps {
  onImportIcsText: (text: string) => ScheduleTaskItem[];
  onExportIcsText: () => string;
}

export function IcsSyncBar({ onImportIcsText, onExportIcsText }: IcsSyncBarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    const text = await file.text();
    const imported = onImportIcsText(text);
    setMessage(
      imported.length > 0
        ? `已导入 ${imported.length} 条固定日程`
        : '文件里没有未来 3 天内的有效日程'
    );
    setTimeout(() => setMessage(null), 3500);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) void handleFile(file);
      }}
      className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 text-[12px] transition ${
        dragging
          ? 'border-[#254EDB] bg-[#EEF2FF]/80'
          : 'border-black/[0.06] bg-white/60'
      }`}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".ics,text/calendar"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 font-semibold text-[#161615] hover:border-[#254EDB]"
      >
        <CalendarArrowDown className="h-4 w-4 text-[#254EDB]" />
        导入课表或日历 (.ics)
      </button>
      <button
        type="button"
        onClick={() => {
          const ics = onExportIcsText();
          downloadTextFile('neuropace-schedule.ics', ics, 'text/calendar;charset=utf-8');
        }}
        className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F2F1EC] px-3 py-1.5 font-semibold text-[#161615] hover:border-[#161615]"
      >
        <CalendarArrowUp className="h-4 w-4 text-[#1F7A5C]" />
        导出到系统日历
      </button>
      {message && <span className="np-pop-in font-medium text-[#254EDB]">{message}</span>}
    </div>
  );
}
