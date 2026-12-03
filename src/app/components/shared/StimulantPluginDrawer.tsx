import { Coffee, Plus, Power, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  StimulantDrinkItem,
  StimulantDrinkKind,
  StimulantPluginConfig,
} from '../../../core';
import { formatClock, formatDayClock, getLocalHourDecimal } from '../../utils/timeFormat';

interface StimulantPluginDrawerProps {
  plugin: StimulantPluginConfig;
  cutoffHour: number | null;
  nowHour: number;
  onTogglePlugin: (enabled?: boolean) => void;
  onAddDrink: (drink: Omit<StimulantDrinkItem, 'id'>) => void;
  onRemoveDrink: (id: string) => void;
}

const DRINK_PRESETS: Array<{ kind: StimulantDrinkKind; label: string; mg: number }> = [
  { kind: 'coffee', label: '美式/手冲咖啡', mg: 110 },
  { kind: 'strong_tea', label: '浓茶/乌龙茶', mg: 65 },
  { kind: 'milk_tea', label: '现制奶茶', mg: 85 },
  { kind: 'energy', label: '提神功能饮料', mg: 100 },
];

export function StimulantPluginDrawer({
  plugin,
  cutoffHour,
  nowHour,
  onTogglePlugin,
  onAddDrink,
  onRemoveDrink,
}: StimulantPluginDrawerProps) {
  const [kind, setKind] = useState<StimulantDrinkKind>('coffee');
  const [timeHour, setTimeHour] = useState<number>(Math.round(nowHour * 2) / 2);

  useEffect(() => {
    setTimeHour(Math.round(nowHour * 2) / 2);
  }, [nowHour]);

  if (!plugin.enabled) {
    return (
      <button
        type="button"
        onClick={() => onTogglePlugin(true)}
        className="np-press np-glass-card flex w-full items-center justify-center gap-1.5 border-dashed border-[#B45309]/35 px-4 py-3 text-[12.5px] font-semibold text-[#6E6C66] hover:border-[#B45309] hover:text-[#161615]"
      >
        <Plus className="h-4 w-4 text-[#B45309]" />
        开启提神饮品计算（咖啡 / 浓茶 / 奶茶）
      </button>
    );
  }

  const preset = DRINK_PRESETS.find((p) => p.kind === kind) ?? DRINK_PRESETS[0];

  return (
    <div className="np-glass-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Coffee className="h-4 w-4 text-[#B45309]" />
          <span className="text-[13px] font-bold text-[#161615]">提神饮品记录（已开启）</span>
          {cutoffHour !== null && (
            <span className="rounded-full bg-[#B45309]/12 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#B45309] tabular-nums">
              今天建议 {formatClock(cutoffHour)} 前喝完
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onTogglePlugin(false)}
          className="np-press inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-[11px] font-medium text-[#6E6C66] hover:text-[#FF4D00]"
        >
          <Power className="h-3 w-3" /> 关闭
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as StimulantDrinkKind)}
          className="rounded-xl border border-black/[0.08] bg-white/85 px-2.5 py-1.5 text-[12px] text-[#161615]"
        >
          {DRINK_PRESETS.map((p) => (
            <option key={p.kind} value={p.kind}>
              {p.label} (约 {p.mg}mg)
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white/85 px-2.5 py-1.5 text-[12px]">
          <span className="text-[#6E6C66]">喝的时间</span>
          <input
            type="number"
            min={0}
            max={71}
            step={0.5}
            value={timeHour}
            onChange={(e) => setTimeHour(Number(e.target.value))}
            className="w-12 bg-transparent text-center font-semibold text-[#161615] focus:outline-none tabular-nums"
          />
          <span className="text-[#8C8980]">点</span>
        </div>
        <button
          type="button"
          onClick={() =>
            onAddDrink({
              kind: preset.kind,
              label: preset.label,
              mg: preset.mg,
              time_hour: timeHour,
            })
          }
          className="np-press inline-flex items-center gap-1 rounded-xl bg-[#161615] px-3 py-1.5 text-[12px] font-semibold text-[#FAF9F6]"
        >
          <Plus className="h-3.5 w-3.5" /> 记一杯
        </button>
        <button
          type="button"
          onClick={() => {
            const liveNow = getLocalHourDecimal();
            setTimeHour(liveNow);
            onAddDrink({
              kind: preset.kind,
              label: preset.label,
              mg: preset.mg,
              time_hour: liveNow,
            });
          }}
          className="np-press inline-flex items-center gap-1 rounded-xl bg-[#B45309]/12 px-3 py-1.5 text-[12px] font-semibold text-[#B45309]"
        >
          刚喝（现在）
        </button>
      </div>

      {plugin.drinks.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {plugin.drinks.map((d) => (
            <span
              key={d.id}
              className="np-pop-in inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] px-3 py-1 text-[11.5px] text-[#161615] tabular-nums"
            >
              <span>
                {d.label} · {formatDayClock(d.time_hour)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveDrink(d.id)}
                className="text-[#8C8980] hover:text-[#FF4D00]"
                aria-label="删除饮品"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
