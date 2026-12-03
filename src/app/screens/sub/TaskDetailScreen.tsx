import { AlertTriangle, CheckCircle2, Lock, LockOpen, Sparkles, Trash2 } from 'lucide-react';
import type { CognitiveLoadLevel } from '../../../core';
import { HardwareFader } from '../../../prototype/HardwareFader';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';
import { formatClock, formatDayClock } from '../../utils/timeFormat';

interface TaskDetailScreenProps {
  taskId: string;
  store: NeuroPaceStore;
  router: AppRouter;
}

export function TaskDetailScreen({ taskId, store, router }: TaskDetailScreenProps) {
  const { input, output } = store;
  const task = input.tasks.find((t) => t.id === taskId);
  const placement = output.placements.find((p) => p.taskId === taskId);
  const optimized = output.optimizedPlacements.find((p) => p.taskId === taskId);

  if (!task || !placement) {
    return (
      <div className="p-4">
        <div className="np-glass-card p-6 text-center">
          <p className="text-[13px] text-[#6E6C66]">这项日程不存在或已被删除。</p>
          <button
            type="button"
            onClick={router.pop}
            className="np-press mt-3 rounded-full bg-[#161615] px-4 py-1.5 text-[12px] font-semibold text-[#FAF9F6]"
          >
            返回上一页
          </button>
        </div>
      </div>
    );
  }

  const isRisk = placement.fitStatus === 'mismatch_risk';
  const isOptimal = placement.fitStatus === 'optimal';
  const startVal = task.start_time ?? placement.start_hour;
  const canMoveToOptimal =
    !task.is_fixed &&
    optimized &&
    Math.abs(optimized.start_hour - placement.start_hour) >= 0.4;

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 状态评估横幅 */}
      <div
        className={`np-glass-card p-4 ${
          isRisk
            ? 'border-[#FF4D00]/35 bg-[#FF4D00]/[0.06]'
            : isOptimal
              ? 'border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.06]'
              : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {isRisk ? (
              <AlertTriangle className="h-4 w-4 text-[#FF4D00]" />
            ) : (
              <CheckCircle2
                className={`h-4 w-4 ${isOptimal ? 'text-[#1F7A5C]' : 'text-[#254EDB]'}`}
              />
            )}
            <span
              className={`text-[13px] font-bold ${
                isRisk ? 'text-[#FF4D00]' : isOptimal ? 'text-[#1F7A5C]' : 'text-[#161615]'
              }`}
            >
              {isRisk ? '这个时段可能太累' : isOptimal ? '精力状态刚刚好' : '时段基本合适'}
            </span>
          </div>
          <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#161615] tabular-nums">
            平均精力 {placement.avgAlertness}%
          </span>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-[#161615]">
          {sanitizeUiText(placement.reason)}
        </p>

        {canMoveToOptimal && optimized && (
          <button
            type="button"
            onClick={() => store.updateTask(task.id, { start_time: optimized.start_hour })}
            className="np-press mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#254EDB] py-2 text-[12px] font-semibold text-[#FAF9F6]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            改到精力更好的时段（{formatDayClock(optimized.start_hour)} · 精力{' '}
            {optimized.avgAlertness}%）
          </button>
        )}
      </div>

      {/* 基本设置 */}
      <div className="np-glass-card space-y-4 p-4">
        <div>
          <label className="text-[11.5px] font-semibold text-[#6E6C66]">日程名称</label>
          <input
            type="text"
            value={task.title}
            onChange={(e) => store.updateTask(task.id, { title: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-white/80 px-3 py-2 text-[13.5px] font-semibold text-[#161615] focus:border-[#254EDB] focus:bg-white focus:outline-none"
          />
        </div>

        {/* 固定/可调开关 */}
        <div className="np-subcard flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            {task.is_fixed ? (
              <Lock className="h-4 w-4 text-[#161615]" />
            ) : (
              <LockOpen className="h-4 w-4 text-[#254EDB]" />
            )}
            <div>
              <div className="text-[12.5px] font-semibold text-[#161615]">
                {task.is_fixed ? '固定时间（不可挪动）' : '可调整时间（允许智能安排）'}
              </div>
              <div className="text-[11px] text-[#6E6C66]">
                {task.is_fixed
                  ? '上课、开会等必须准点开始的事，重排时不会动它'
                  : '一键排程时会自动帮你挪到更清醒的时段'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => store.toggleTaskFixed(task.id)}
            className={`np-press shrink-0 rounded-full px-3 py-1 text-[11.5px] font-semibold ${
              task.is_fixed
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'border border-black/[0.08] bg-white text-[#161615]'
            }`}
          >
            {task.is_fixed ? '改为可调' : '设为固定'}
          </button>
        </div>

        {/* 费脑程度 */}
        <div>
          <div className="mb-1.5 text-[11.5px] font-medium text-[#6E6C66]">这件事有多费脑子？</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { level: 3 as CognitiveLoadLevel, label: '费脑任务', sub: '需要非常专注' },
                { level: 2 as CognitiveLoadLevel, label: '日常事务', sub: '常规沟通/处理' },
                { level: 1 as CognitiveLoadLevel, label: '轻松杂事', sub: '累的时候也能做' },
              ] as const
            ).map((item) => {
              const active = task.cognitive_load === item.level;
              return (
                <button
                  key={item.level}
                  type="button"
                  onClick={() => store.updateTask(task.id, { cognitive_load: item.level })}
                  className={`np-press rounded-xl border px-2.5 py-2 text-left ${
                    active
                      ? 'border-[#254EDB] bg-[#EEF2FF]'
                      : 'border-black/[0.06] bg-white/65 hover:border-black/20'
                  }`}
                >
                  <div className="text-[12px] font-semibold text-[#161615]">{item.label}</div>
                  <div className="text-[10px] text-[#6E6C66]">{item.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <HardwareFader
          label="开始时间"
          value={startVal}
          min={0}
          max={70}
          step={0.5}
          displayValue={`${formatDayClock(startVal)} – ${formatClock(
            startVal + task.duration_min / 60
          )}`}
          bubbleText={formatDayClock(startVal)}
          activeColor={isRisk ? '#FF4D00' : '#254EDB'}
          tickCount={12}
          majorEvery={4}
          onChange={(next) => store.updateTask(task.id, { start_time: next })}
        />

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
            <span className="text-[#6E6C66]">预计耗时</span>
            <span className="font-semibold text-[#161615] tabular-nums">
              {task.duration_min} 分钟
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[30, 60, 90, 120].map((dur) => (
              <button
                key={dur}
                type="button"
                onClick={() => store.updateTask(task.id, { duration_min: dur })}
                className={`np-press rounded-xl border py-1.5 text-[11.5px] font-semibold tabular-nums ${
                  task.duration_min === dur
                    ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                    : 'border-black/[0.06] bg-white/75 text-[#161615]'
                }`}
              >
                {dur}分钟
              </button>
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          store.removeTask(task.id);
          router.pop();
        }}
        className="np-press np-glass-card inline-flex w-full items-center justify-center gap-1.5 border-[#FF4D00]/30 py-2.5 text-[12.5px] font-semibold text-[#FF4D00] hover:bg-[#FF4D00]/[0.06]"
      >
        <Trash2 className="h-4 w-4" />
        删除这项日程
      </button>
    </div>
  );
}
