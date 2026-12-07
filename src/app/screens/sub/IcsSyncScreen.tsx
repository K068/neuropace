import { Check, Copy, Download, Lock, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildSampleCampusIcs } from '../../../core';
import { copyTextToClipboard, downloadTextFile } from '../../bridge/platformBridge';
import { IcsSyncBar } from '../../components/shared/IcsSyncBar';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatClock, formatTimeSpan } from '../../utils/timeFormat';

interface IcsSyncScreenProps {
  store: NeuroPaceStore;
}

export function IcsSyncScreen({ store }: IcsSyncScreenProps) {
  const { input, output } = store;
  const icsTasks = input.tasks.filter((t) => t.source === 'ics' || t.is_fixed);

  const [includeAlarms, setIncludeAlarms] = useState(true);
  const [includeCutoff, setIncludeCutoff] = useState(true);
  const [includeBedline, setIncludeBedline] = useState(true);
  const [includeFixed, setIncludeFixed] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copiedIcs, setCopiedIcs] = useState(false);

  const previewIcs = useMemo(
    () =>
      store.exportIcsText({
        includeFixedTasks: includeFixed,
        includeNaps: true,
        includeAlarms,
        caffeineCutoffHour: includeCutoff ? output.stimulantCutoffHour ?? 15.0 : null,
        tonightBedtimeHour: includeBedline ? output.tonightBedtimeDeadline.latestBedHour : null,
        bedtimeTargetSummary: output.briefingFacts.targetTaskSummary,
        halfLifeHours: input.memoryStore.params.halfLife,
      }),
    [
      store,
      includeFixed,
      includeAlarms,
      includeCutoff,
      includeBedline,
      output.stimulantCutoffHour,
      output.tonightBedtimeDeadline.latestBedHour,
      output.briefingFacts.targetTaskSummary,
      input.memoryStore.params.halfLife,
    ]
  );

  const handleLoadHustSample = () => {
    const sampleIcs = buildSampleCampusIcs(input.anchorDateIso, input.nowHour);
    const imported = store.importIcsText(sampleIcs);
    setStatusMsg(`已导入校园示例课表，解析出 ${imported.length} 节固定课程。`);
  };

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold text-[#161615]">导入课表或日历，同步日程</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[#6E6C66]">
              支持 WakeUp 课程表 / 苹果日历 / 飞书导出的日历文件（支持每周重复课表），自动设为固定日程。
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadHustSample}
            className="np-press inline-flex items-center gap-1 rounded-xl bg-[#254EDB] px-3 py-1.5 text-[11.5px] font-semibold text-white"
          >
            <Sparkles className="h-3.5 w-3.5" />
            载入校园示例课表
          </button>
        </div>

        <IcsSyncBar
          onImportIcsText={store.importIcsText}
          onExportIcsText={() => previewIcs}
        />

        {statusMsg && (
          <div className="rounded-xl bg-[#1F7A5C]/12 px-3 py-2 text-[11.5px] font-semibold text-[#1F7A5C]">
            {statusMsg}
          </div>
        )}
      </div>

      {/* 日历提醒导出配置 */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-bold text-[#161615]">
              导出带提前提醒的日历文件
            </h3>
            <p className="text-[11px] text-[#6E6C66] tabular-nums">
              最晚饮用提神饮品 {formatClock(output.stimulantCutoffHour ?? 15.0)} · 建议入睡{' '}
              {formatClock(output.tonightBedtimeDeadline.latestBedHour)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const ok = await copyTextToClipboard(previewIcs);
                if (ok) {
                  setCopiedIcs(true);
                  setTimeout(() => setCopiedIcs(false), 1800);
                }
              }}
              className="np-press inline-flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#161615]"
            >
              {copiedIcs ? <Check className="h-3.5 w-3.5 text-[#1F7A5C]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedIcs ? '已复制' : '复制内容'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `neuropace-schedule-${input.anchorDateIso}.ics`,
                  previewIcs,
                  'text/calendar;charset=utf-8'
                )
              }
              className="np-press inline-flex items-center gap-1 rounded-xl bg-[#FF4D00] px-3.5 py-1.5 text-[11.5px] font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              导出日历文件
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-1.5 text-[11.5px] sm:grid-cols-2">
          <label className="np-subcard flex cursor-pointer items-center gap-2 px-3 py-2">
            <input
              type="checkbox"
              checked={includeAlarms}
              onChange={(e) => setIncludeAlarms(e.target.checked)}
            />
            <span>开启日程提前提醒闹钟</span>
          </label>
          <label className="np-subcard flex cursor-pointer items-center gap-2 px-3 py-2">
            <input
              type="checkbox"
              checked={includeCutoff}
              onChange={(e) => setIncludeCutoff(e.target.checked)}
            />
            <span>加入最晚喝咖啡 / 茶提醒</span>
          </label>
          <label className="np-subcard flex cursor-pointer items-center gap-2 px-3 py-2">
            <input
              type="checkbox"
              checked={includeBedline}
              onChange={(e) => setIncludeBedline(e.target.checked)}
            />
            <span>加入今晚建议入睡提醒</span>
          </label>
          <label className="np-subcard flex cursor-pointer items-center gap-2 px-3 py-2">
            <input
              type="checkbox"
              checked={includeFixed}
              onChange={(e) => setIncludeFixed(e.target.checked)}
            />
            <span>一并导出已固定的课程和会议</span>
          </label>
        </div>

        <pre className="max-h-[140px] overflow-auto rounded-xl bg-[#161615] p-3 font-mono text-[10px] leading-relaxed text-[#E5E3DB]">
          {previewIcs}
        </pre>
      </section>

      <section className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-bold text-[#161615]">
            当前固定日程 ({icsTasks.length})
          </h3>
          <span className="text-[11px] text-[#6E6C66]">不会自动移动的时段</span>
        </div>
        {icsTasks.length === 0 ? (
          <p className="text-[12px] text-[#8C8980]">还没有固定日程，可以通过上方按钮导入课表文件。</p>
        ) : (
          <div className="space-y-2">
            {icsTasks.map((t) => (
              <div
                key={t.id}
                className="np-subcard flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#161615]" />
                  <span className="truncate font-semibold text-[#161615]">{t.title}</span>
                </div>
                <span className="shrink-0 text-[#6E6C66] tabular-nums">
                  {t.start_time !== undefined
                    ? formatTimeSpan(t.start_time, t.start_time + t.duration_min / 60)
                    : `${t.duration_min} 分钟`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
