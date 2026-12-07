import { Camera, Coffee, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CAMPUS_DRINKS_DB,
  type CampusDrinkCategory,
  assessDrinkSleepRisk,
  getCampusDrinkBrands,
  searchCampusDrinks,
} from '../../../core';
import { ScienceBadge } from '../../components/shared/ScienceBadge';
import { StimulantPluginDrawer } from '../../components/shared/StimulantPluginDrawer';
import type { AppRouter } from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatClock } from '../../utils/timeFormat';

interface StimulantPluginScreenProps {
  store: NeuroPaceStore;
  router?: AppRouter;
}

const CAT_TABS: Array<{ id: CampusDrinkCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'milk_tea', label: '茶饮奶茶' },
  { id: 'coffee', label: '现磨咖啡' },
  { id: 'energy', label: '能量饮料' },
  { id: 'tea', label: '纯茶/无因' },
];

export function StimulantPluginScreen({ store, router }: StimulantPluginScreenProps) {
  const { input, output } = store;
  const [query, setQuery] = useState('');
  const [brand, setBrand] = useState('全部');
  const [cat, setCat] = useState<CampusDrinkCategory | 'all'>('all');
  const [drinkHour, setDrinkHour] = useState(() => Math.round((input.nowHour % 24) * 2) / 2);
  const [toastMsg, setToastMsg] = useState('');

  const brands = useMemo(() => ['全部', ...getCampusDrinkBrands()], []);
  const items = useMemo(() => searchCampusDrinks(query, brand, cat).slice(0, 14), [query, brand, cat]);
  const bedHour = input.sleepBlocks[0] ? input.sleepBlocks[0].start % 24 || 23.5 : 23.5;

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card p-4">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coffee className="h-4 w-4 text-[#B45309]" />
            <h3 className="text-[14px] font-bold text-[#161615]">
              提神饮品计算（咖啡 / 浓茶 / 奶茶）
            </h3>
          </div>
          <ScienceBadge refKey="cyp1a2" compact />
        </div>
        <p className="text-[12px] leading-relaxed text-[#6E6C66]">
          默认关闭；开启后将按你的 CYP1A2 半衰期与体重，定量计算“最晚几点喝才不会侵蚀今晚深睡”。
        </p>
      </div>

      <StimulantPluginDrawer
        plugin={input.stimulantPlugin}
        cutoffHour={output.stimulantCutoffHour}
        nowHour={input.nowHour}
        onTogglePlugin={store.toggleStimulantPlugin}
        onAddDrink={store.addStimulantDrink}
        onRemoveDrink={store.removeStimulantDrink}
      />

      {/* 中国高校高频茶咖库 */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-bold text-[#161615]">
              中国高校茶咖库 ({CAMPUS_DRINKS_DB.length} 款真实单品)
            </h3>
            <p className="text-[11px] text-[#6E6C66]">点击任意饮品即刻计入，并实时预览深睡折损风险</p>
          </div>
          {router && (
            <button
              type="button"
              onClick={() => router.push({ kind: 'vlm-scanner' })}
              className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB]/12 px-3 py-1.5 text-[11px] font-bold text-[#254EDB]"
            >
              <Camera className="h-3.5 w-3.5" />
              拍杯贴识隐形咖啡因
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8980]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜 伯牙绝弦 / 生椰拿铁 / 东鹏 / 柠檬水..."
              className="w-full rounded-xl border border-black/[0.08] bg-white/85 py-1.5 pr-3 pl-8 text-[11.5px] focus:border-[#254EDB] focus:outline-none"
            />
          </div>
          <select
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="rounded-xl border border-black/[0.08] bg-white/85 px-2.5 py-1.5 text-[11.5px]"
          >
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white/85 px-2.5 py-1 text-[11.5px]">
            <span className="text-[#6E6C66]">饮用</span>
            <input
              type="number"
              min={6}
              max={23.5}
              step={0.5}
              value={drinkHour}
              onChange={(e) => setDrinkHour(Number(e.target.value))}
              className="w-11 bg-transparent text-center font-bold tabular-nums focus:outline-none"
            />
            <span className="text-[#8C8980]">点</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CAT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCat(t.id)}
              className={`np-press rounded-full px-3 py-1 text-[10.5px] font-semibold ${
                cat === t.id ? 'bg-[#161615] text-[#FAF9F6]' : 'bg-black/[0.05] text-[#6E6C66]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {toastMsg && (
          <div className="rounded-xl bg-[#1F7A5C]/12 px-3 py-2 text-[11.5px] font-semibold text-[#1F7A5C]">
            {toastMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((item) => {
            const risk = assessDrinkSleepRisk(item, drinkHour, bedHour, input.memoryStore.params);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const absH = Math.floor(input.nowHour / 24) * 24 + drinkHour;
                  store.addCampusDrink(item, absH);
                  setToastMsg(
                    `已添加 ${formatClock(drinkHour)}「${item.brand}·${item.name} (${item.mg}mg)」`
                  );
                }}
                className="np-press np-subcard flex items-center justify-between gap-2 p-2.5 text-left hover:border-[#161615]/30"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-[12px] font-bold text-[#161615]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          item.mg === 0 ? '#1F7A5C' : risk.isLate ? '#FF4D00' : '#254EDB',
                      }}
                    />
                    <span className="truncate">
                      {item.brand}·{item.name}
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-[#6E6C66]">{item.sizeLabel}</div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="text-[11.5px] font-bold text-[#161615]">{item.mg}mg</div>
                  <div
                    className="text-[9.5px] font-semibold"
                    style={{ color: risk.isLate ? '#FF4D00' : '#1F7A5C' }}
                  >
                    {item.mg === 0 ? '零风险' : risk.isLate ? `折损${risk.deepSleepLossPct}%` : '安全'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
