import { Lock } from 'lucide-react';
import { IcsSyncBar } from '../../components/shared/IcsSyncBar';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatClock, formatDayClock } from '../../utils/timeFormat';

interface IcsSyncScreenProps {
  store: NeuroPaceStore;
}

export function IcsSyncScreen({ store }: IcsSyncScreenProps) {
  const { input } = store;
  const icsTasks = input.tasks.filter((t) => t.source === 'ics' || t.is_fixed);

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card p-4">
        <h3 className="text-[14px] font-bold text-[#161615]">导入课表或日历，同步日程</h3>
        <p className="mt-1 mb-3 text-[12px] leading-relaxed text-[#6E6C66]">
          支持直接导入苹果日历、飞书日历或学校课表导出的 `.ics` 文件，里面的课程和会议会自动设为固定时间；也可以把整理好的待办和小睡导出回手机日历。
        </p>
        <IcsSyncBar
          onImportIcsText={store.importIcsText}
          onExportIcsText={store.exportIcsText}
        />
      </div>

      <section className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-bold text-[#161615]">
            当前固定日程 ({icsTasks.length})
          </h3>
          <span className="text-[11px] text-[#6E6C66]">不会自动移动的时段</span>
        </div>
        {icsTasks.length === 0 ? (
          <p className="text-[12px] text-[#8C8980]">还没有固定日程，可以通过上方按钮导入 `.ics` 文件。</p>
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
                    ? `${formatDayClock(t.start_time)}–${formatClock(
                        t.start_time + t.duration_min / 60
                      )}`
                    : `${t.duration_min}分钟`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
