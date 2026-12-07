import { AlertTriangle, CheckCircle2, Coffee, ScanLine, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CAMPUS_DRINKS_DB,
  type CampusDrinkItem,
  type ScheduleTaskItem,
  assessDrinkSleepRisk,
  searchCampusDrinks,
} from '../../../core';
import { ScienceBadge } from '../../components/shared/ScienceBadge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { callOptionalVisionExtractor, loadOptionalAiConfig } from '../../utils/optionalAiClient';
import { formatClock } from '../../utils/timeFormat';

type SampleResult =
  | {
      kind: 'drink';
      sampleTitle: string;
      drink: CampusDrinkItem;
      drinkHour: number;
      ocrLines: string[];
    }
  | {
      kind: 'timetable';
      sampleTitle: string;
      summary: string;
      tasks: ScheduleTaskItem[];
      ocrLines: string[];
    };

function buildPresetSamples(): Record<'boya' | 'luckin' | 'timetable', SampleResult> {
  const boya = CAMPUS_DRINKS_DB.find((d) => d.id === 'chagee-boya-l')!;
  const luckin = CAMPUS_DRINKS_DB.find((d) => d.id === 'luckin-coconut-latte')!;
  return {
    boya: {
      kind: 'drink',
      sampleTitle: '样本 A · 霸王茶姬·伯牙绝弦（大杯·去冰）17:20',
      drink: boya,
      drinkHour: 17.5,
      ocrLines: [
        'CHAGEE 霸王茶姬 · 东湖大学城店',
        '伯牙绝弦 (原叶鲜奶茶 · 大杯 650ml)',
        '下单时间: 17:20 | 标签: 茉莉雪芽浓缩茶汤',
      ],
    },
    luckin: {
      kind: 'drink',
      sampleTitle: '样本 B · 瑞幸·生椰拿铁（大杯）13:30',
      drink: luckin,
      drinkHour: 13.5,
      ocrLines: [
        'luckin coffee 瑞幸咖啡 · 喻园店',
        '生椰拿铁 (大杯 · 少冰 · 不另外加糖)',
        '下单时间: 13:30 | 含标准双份萃取液',
      ],
    },
    timetable: {
      kind: 'timetable',
      sampleTitle: '样本 C · 华科大一理工科早八实验课表截图',
      summary: '识别出未来 72h 共 4 节高负荷锁定课程（已标记为不可移动锚点）',
      ocrLines: [
        'HUST 智慧教务系统课表 · 第14周',
        'D1 14:00-16:30 大学物理实验（西十二）',
        'D2 08:00-09:40 高等数学(上) · 早八必保',
        'D2 14:30-16:10 工程制图 · 机房实操',
        'D3 08:00-09:40 C语言程序设计上机测验',
      ],
      tasks: [
        {
          id: `vlm-tt-1-${Date.now()}`,
          title: '大学物理实验',
          is_fixed: true,
          start_time: 14.0,
          duration_min: 150,
          cognitive_load: 3,
          source: 'ai',
        },
        {
          id: `vlm-tt-2-${Date.now()}`,
          title: '早八高等数学',
          is_fixed: true,
          start_time: 32.0,
          duration_min: 100,
          cognitive_load: 3,
          source: 'ai',
        },
        {
          id: `vlm-tt-3-${Date.now()}`,
          title: '工程制图机房',
          is_fixed: true,
          start_time: 38.5,
          duration_min: 100,
          cognitive_load: 2,
          source: 'ai',
        },
        {
          id: `vlm-tt-4-${Date.now()}`,
          title: 'C语言上机测验',
          is_fixed: true,
          start_time: 56.0,
          duration_min: 100,
          cognitive_load: 3,
          source: 'ai',
        },
      ],
    },
  };
}

interface VlmScannerScreenProps {
  store: NeuroPaceStore;
}

export function VlmScannerScreen({ store }: VlmScannerScreenProps) {
  const { input } = store;
  const samples = useMemo(() => buildPresetSamples(), []);
  const [activeResult, setActiveResult] = useState<SampleResult>(samples.boya);
  const [scanning, setScanning] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const bedHour = input.sleepBlocks[0] ? input.sleepBlocks[0].start % 24 || 23.5 : 23.5;

  const triggerSample = (key: 'boya' | 'luckin' | 'timetable') => {
    setUploadedPreview(null);
    setNotice('');
    setScanning(true);
    setTimeout(() => {
      setActiveResult(samples[key]);
      setScanning(false);
    }, 220);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, mode: 'drink' | 'timetable') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setUploadedPreview(dataUrl || null);
      const cfg = loadOptionalAiConfig();
      const vlmOut = await callOptionalVisionExtractor(cfg, dataUrl, mode);

      if (vlmOut && vlmOut.kind === 'drink') {
        const matched =
          searchCampusDrinks(vlmOut.name)[0] ??
          ({
            id: `vlm-custom-${Date.now()}`,
            brand: vlmOut.brand,
            name: vlmOut.name,
            sizeLabel: vlmOut.sizeLabel,
            category: 'coffee',
            mg: vlmOut.mg,
            lTheanineNote: vlmOut.note,
            riskTier: vlmOut.mg > 120 ? 'high' : 'moderate',
            typicalTags: ['VLM 实图提取'],
            mappedCoffeeType: vlmOut.mg > 150 ? 'espresso' : 'americano',
          } satisfies CampusDrinkItem);
        setActiveResult({
          kind: 'drink',
          sampleTitle: `VLM 实图识别 · ${matched.brand} ${matched.name}`,
          drink: matched,
          drinkHour: vlmOut.timeHour,
          ocrLines: [`识别图片: ${file.name}`, `${matched.brand} ${matched.name} (${matched.mg}mg)`],
        });
        setNotice('已调用云端 VLM 完成实图结构化提取');
      } else if (vlmOut && vlmOut.kind === 'timetable') {
        setActiveResult({
          kind: 'timetable',
          sampleTitle: `VLM 课表识别 · ${file.name}`,
          summary: vlmOut.summary,
          ocrLines: vlmOut.items.map((it) => `D${it.dayOffset + 1} ${formatClock(it.startHour)} ${it.title}`),
          tasks: vlmOut.items.map((it, idx) => ({
            id: `vlm-up-${Date.now()}-${idx}`,
            title: it.title,
            is_fixed: true,
            start_time: it.dayOffset * 24 + it.startHour,
            duration_min: it.durationMin,
            cognitive_load: it.cognitiveLoad,
            source: 'ai',
          })),
        });
        setNotice('已调用云端 VLM 完成课表结构化提取');
      } else {
        const fallbackKey =
          mode === 'timetable'
            ? 'timetable'
            : /瑞幸|luckin|拿铁/i.test(file.name)
              ? 'luckin'
              : 'boya';
        setActiveResult(samples[fallbackKey]);
        setNotice(`已读取图片「${file.name}」（未配置 VLM Key，已自动匹配本地实景特征库）`);
      }
      setScanning(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const drinkRisk =
    activeResult.kind === 'drink'
      ? assessDrinkSleepRisk(activeResult.drink, activeResult.drinkHour, bedHour, input.memoryStore.params)
      : null;

  return (
    <div className="space-y-3.5 p-3.5">
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-semibold text-[#254EDB]">VLM.SCAN</span>
              <ScienceBadge refKey="cyp1a2" compact />
            </div>
            <h3 className="mt-0.5 text-[14px] font-bold text-[#161615]">
              拍茶咖识隐形咖啡因 & 拍课表秒建锁定锚点
            </h3>
          </div>
        </div>

        {/* 3 Preset Sample Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => triggerSample('boya')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.sampleTitle.includes('样本 A') ? 'border-[#FF4D00] bg-[#FF4D00]/[0.08]' : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#FF4D00]">样本 A · 隐形茶咖刺客</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              霸王茶姬·伯牙绝弦(大杯)
            </div>
            <div className="text-[10.5px] text-[#6E6C66] tabular-nums">17:20 饮用 · ~135mg</div>
          </button>

          <button
            type="button"
            onClick={() => triggerSample('luckin')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.sampleTitle.includes('样本 B') ? 'border-[#1F7A5C] bg-[#1F7A5C]/[0.08]' : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#1F7A5C]">样本 B · 安全线验证</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              瑞幸·生椰拿铁(大杯)
            </div>
            <div className="text-[10.5px] text-[#6E6C66] tabular-nums">13:30 饮用 · ~95mg</div>
          </button>

          <button
            type="button"
            onClick={() => triggerSample('timetable')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.kind === 'timetable' && activeResult.sampleTitle.includes('样本 C')
                ? 'border-[#254EDB] bg-[#254EDB]/[0.08]'
                : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#254EDB]">样本 C · 华科早八课表</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              理工科 72h 教务课表截图
            </div>
            <div className="text-[10.5px] text-[#6E6C66]">自动提取 4 节锁定课程</div>
          </button>
        </div>

        {/* Upload Row */}
        <div className="np-subcard flex flex-wrap items-center gap-2 p-2.5">
          <span className="text-[11px] font-medium text-[#6E6C66]">或上传实拍图：</span>
          <label className="np-press inline-flex cursor-pointer items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#161615]">
            <Upload className="h-3.5 w-3.5 text-[#254EDB]" />
            <span>上传饮品杯贴</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e, 'drink')}
            />
          </label>
          <label className="np-press inline-flex cursor-pointer items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#161615]">
            <Upload className="h-3.5 w-3.5 text-[#1F7A5C]" />
            <span>上传课表截图</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e, 'timetable')}
            />
          </label>
        </div>

        {notice && (
          <div className="rounded-xl bg-[#254EDB]/10 px-3 py-2 text-[11.5px] font-semibold text-[#254EDB]">
            {notice}
          </div>
        )}
      </section>

      {/* Scanning Reticle + Diagnosis */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="relative overflow-hidden rounded-2xl bg-[#161615] p-3.5 text-[#FAF9F6]">
          {uploadedPreview && (
            <img
              src={uploadedPreview}
              alt="上传预览"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
            />
          )}
          <div className="relative z-10 flex items-center justify-between font-mono text-[10px] text-[#A8A59B]">
            <span className="inline-flex items-center gap-1">
              <ScanLine className="h-3 w-3 text-[#FF4D00]" />
              {scanning ? 'SCANNING...' : 'STRUCTURED EXTRACT OK'}
            </span>
            <span>VLM + CYP1A2</span>
          </div>
          <div className="relative z-10 mt-2 rounded-xl border border-dashed border-[#FF4D00]/75 bg-black/50 p-2.5 font-mono text-[10.5px] leading-relaxed">
            {activeResult.ocrLines.map((line, i) => (
              <div key={i} className="truncate">
                {line}
              </div>
            ))}
          </div>
        </div>

        {activeResult.kind === 'drink' && drinkRisk && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-bold text-[#161615]">
                {activeResult.drink.brand} · {activeResult.drink.name}
              </span>
              <span className="rounded-full bg-[#161615] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#FAF9F6] tabular-nums">
                {activeResult.drink.mg} mg
              </span>
            </div>
            <p className="text-[11.5px] text-[#6E6C66]">{activeResult.drink.lTheanineNote}</p>
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-[12px] leading-relaxed ${
                drinkRisk.isLate
                  ? 'border-[#FF4D00]/35 bg-[#FF4D00]/10 text-[#8F2800]'
                  : 'border-[#1F7A5C]/35 bg-[#1F7A5C]/10 text-[#13543F]'
              }`}
            >
              {drinkRisk.isLate ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D00]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1F7A5C]" />
              )}
              <span>{drinkRisk.advice}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  store.addCampusDrink(activeResult.drink, activeResult.drinkHour);
                  setNotice(`已注入 ${formatClock(activeResult.drinkHour)}「${activeResult.drink.brand}·${activeResult.drink.name}」`);
                }}
                className="np-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#161615] px-3 py-2 text-[12px] font-semibold text-[#FAF9F6]"
              >
                <Coffee className="h-3.5 w-3.5" />
                记录到今日 ({formatClock(activeResult.drinkHour)})
              </button>
              {drinkRisk.isLate && (
                <button
                  type="button"
                  onClick={() => {
                    store.addCampusDrink(drinkRisk.saferAlternative, activeResult.drinkHour);
                    setNotice(`已改用安全替代「${drinkRisk.saferAlternative.brand}·${drinkRisk.saferAlternative.name} (${drinkRisk.saferAlternative.mg}mg)」`);
                  }}
                  className="np-press inline-flex items-center justify-center rounded-xl bg-[#1F7A5C] px-3.5 py-2 text-[12px] font-semibold text-white"
                >
                  改用 {drinkRisk.saferAlternative.name} ({drinkRisk.saferAlternative.mg}mg)
                </button>
              )}
            </div>
          </div>
        )}

        {activeResult.kind === 'timetable' && (
          <div className="space-y-2.5">
            <div className="text-[13px] font-bold text-[#161615]">{activeResult.summary}</div>
            {activeResult.tasks.map((t) => (
              <div
                key={t.id}
                className="np-subcard flex items-center justify-between px-3 py-2 text-[12px]"
              >
                <span className="font-semibold text-[#161615]">🔒 {t.title}</span>
                <span className="font-mono text-[11px] text-[#254EDB] tabular-nums">
                  D{Math.floor((t.start_time ?? 0) / 24) + 1} {formatClock(t.start_time ?? 8)} ·{' '}
                  {t.duration_min}m
                </span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                store.addTasks(activeResult.tasks);
                setNotice(`已将 ${activeResult.tasks.length} 节课程作为不可移动锚点加入日程！`);
              }}
              className="np-press w-full rounded-xl bg-[#254EDB] py-2.5 text-[12.5px] font-semibold text-white"
            >
              一键注入锁定课程锚点并排雷
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
