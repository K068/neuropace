import { CalendarSync, Camera, ChevronRight, Cpu, Lock, LockOpen, Plus, Sparkles } from 'lucide-react';
import { NaturalLanguageBar } from '../components/shared/NaturalLanguageBar';
import type { AppRouter } from '../navigation/useAppRouter';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { cognitiveLoadMeta, formatDayClock, formatTimeSpan } from '../utils/timeFormat';

interface ScheduleScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function ScheduleScreen({ store, router }: ScheduleScreenProps) {
  const { input, output } = store;
  const fixedPlacements = output.placements
    .filter((p) => p.is_fixed)
    .slice()
    .sort((a, b) => a.start_hour - b.start_hour);
  const flexPlacements = output.placements
    .filter((p) => !p.is_fixed)
    .slice()
    .sort((a, b) => a.start_hour - b.start_hour);

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 顶部操作栏 */}
      <div className="np-glass-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.push({ kind: 'task-create' })}
            className="np-press inline-flex items-center gap-1.5 rounded-xl bg-[#161615] px-3 py-1.5 text-[12px] font-semibold text-[#FAF9F6]"
          >
            <Plus className="h-3.5 w-3.5" />
            新建日程
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'ics-sync' })}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/80 px-3 py-1.5 text-[12px] font-medium text-[#161615]"
          >
            <CalendarSync className="h-3.5 w-3.5 text-[#254EDB]" />
            日历课表
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'ai-tactical' })}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/80 px-3 py-1.5 text-[12px] font-medium text-[#161615]"
          >
            <Cpu className="h-3.5 w-3.5 text-[#161615]" />
            智能分析
          </button>
          <button
            type="button"
            onClick={() => router.push({ kind: 'vlm-scanner' })}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/80 px-3 py-1.5 text-[12px] font-medium text-[#161615]"
          >
            <Camera className="h-3.5 w-3.5 text-[#1F7A5C]" />
            拍照录课
          </button>
        </div>

        <button
          type="button"
          onClick={store.applyOptimizedSchedule}
          className="np-press inline-flex items-center gap-1.5 rounded-xl bg-[#254EDB] px-3 py-1.5 text-[12px] font-semibold text-[#FAF9F6]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          一键智能排程
        </button>
      </div>

      {/* 一句话录入栏（本地强语义解析 + 缺项补全） */}
      <NaturalLanguageBar
        compact
        anchorDateIso={input.anchorDateIso}
        nowHour={input.nowHour}
        existingTasks={input.tasks}
        onConfirmTasks={store.addTasks}
        onAddNap={store.addNap}
        onAddDrink={(timeHour, kind, mg, label) =>
          store.addStimulantDrink({ time_hour: timeHour, kind, mg, label })
        }
        onMutateTask={(mut) => {
          if (mut.action === 'delete') {
            store.removeTask(mut.targetTaskId);
          } else {
            store.updateTask(mut.targetTaskId, {
              ...(mut.newStartHour !== undefined ? { start_time: mut.newStartHour } : {}),
              ...(mut.newDurationMin !== undefined ? { duration_min: mut.newDurationMin } : {}),
            });
          }
        }}
      />

      {/* 小睡窗口与推荐 */}
      <section className="np-glass-card border-[#1F7A5C]/25 bg-[#1F7A5C]/[0.05] p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-bold text-[#1F7A5C]">小睡休息安排</h3>
            <span className="text-[11px] text-[#6E6C66]">支持自由设定开始时刻与时长（10～120 分钟）</span>
          </div>
          <button
            type="button"
            onClick={() =>
              router.push({
                kind: 'nap-editor',
                initialStartHour: output.napPatches[0]?.start_hour ?? input.nowHour,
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
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white/80 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold text-[#161615] tabular-nums">
                    推荐 {formatDayClock(np.start_hour)} · {np.duration_min} 分钟（醒后精力 +{np.alertnessGainAfter2h}%）
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6E6C66]">
                    浅睡眠快速回血，醒后不容易发懵
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => store.addNap(np.start_hour, np.duration_min)}
                  className="np-press shrink-0 rounded-full bg-[#1F7A5C] px-3 py-1 text-[11.5px] font-semibold text-[#FAF9F6]"
                >
                  + 一键加入
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 已安排小睡标签（点击可修改时间与时长） */}
      {input.naps.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {input.naps.map((n) => (
            <span
              key={n.id}
              className="np-pop-in inline-flex items-center gap-1.5 rounded-full border border-[#1F7A5C]/30 bg-white/85 px-3 py-1 text-[11.5px] font-medium text-[#1F7A5C] tabular-nums"
            >
              <button
                type="button"
                onClick={() => router.push({ kind: 'nap-editor', napId: n.id })}
                className="font-semibold hover:underline"
              >
                小睡 {formatDayClock(n.start_hour)} ({n.duration_min}分钟) ✎
              </button>
              <button
                type="button"
                onClick={() => store.removeNap(n.id)}
                className="ml-0.5 text-[#8C8980] hover:text-[#FF4D00]"
                aria-label="移除小睡"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* 分组任务列表 */}
      {(
        [
          {
            title: `固定日程 (${fixedPlacements.length})`,
            sub: '上课、开会等不可挪动的时间',
            items: fixedPlacements,
            locked: true,
          },
          {
            title: `可调整待办 (${flexPlacements.length})`,
            sub: '系统会帮你放到精力最好的时段',
            items: flexPlacements,
            locked: false,
          },
        ] as const
      ).map((group) => (
        <section key={group.title} className="np-glass-card p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {group.locked ? (
                <Lock className="h-4 w-4 text-[#161615]" />
              ) : (
                <LockOpen className="h-4 w-4 text-[#254EDB]" />
              )}
              <div>
                <h3 className="text-[13.5px] font-bold text-[#161615]">{group.title}</h3>
                <p className="text-[10.5px] text-[#6E6C66]">{group.sub}</p>
              </div>
            </div>
            <span className="text-[11px] text-[#8C8980]">点击可修改</span>
          </div>

          {group.items.length === 0 ? (
            <p className="text-[12px] text-[#8C8980]">暂时没有安排。</p>
          ) : (
            <div className="space-y-2">
              {group.items.map((p) => {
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
                      <div className="flex flex-wrap items-center gap-1.5">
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
                        {isRisk && (
                          <span className="rounded-full bg-[#FF4D00]/12 px-2 py-0.5 text-[10px] font-semibold text-[#FF4D00]">
                            安排太累
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6E6C66] tabular-nums">
                        {formatTimeSpan(p.start_hour, p.end_hour)} · 预计精力{' '}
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
      ))}
    </div>
  );
}
