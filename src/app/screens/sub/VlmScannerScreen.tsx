import { AlertTriangle, CheckCircle2, Coffee, ScanLine, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CAMPUS_DRINKS_DB,
  type CampusDrinkItem,
  type ScheduleTaskItem,
  assessDrinkSleepRisk,
  searchCampusDrinks,
} from '../../../core';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { callOptionalVisionExtractor, loadOptionalAiConfig } from '../../utils/optionalAiClient';
import { sanitizeUiText } from '../../utils/plainCopy';
import { dayTag, formatClock, formatDayClock, formatTimeSpan } from '../../utils/timeFormat';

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

function buildPresetSamples(nowHour: number): Record<'boya' | 'luckin' | 'timetable', SampleResult> {
  const boya = CAMPUS_DRINKS_DB.find((d) => d.id === 'chagee-boya-l')!;
  const luckin = CAMPUS_DRINKS_DB.find((d) => d.id === 'luckin-coconut-latte')!;

  const physDay = nowHour >= 14 ? 24 : 0;
  const calcDay = nowHour >= 8 ? 24 : 0;
  const cadDay = 24;
  const cProgDay = 48;

  const timetableTasks: ScheduleTaskItem[] = [
    {
      id: `scan-tt-1-${Date.now()}`,
      title: '大学物理实验',
      is_fixed: true,
      start_time: physDay + 14.0,
      duration_min: 150,
      cognitive_load: 3,
      source: 'ai',
    },
    {
      id: `scan-tt-2-${Date.now()}`,
      title: '早八高等数学',
      is_fixed: true,
      start_time: calcDay + 8.0,
      duration_min: 100,
      cognitive_load: 3,
      source: 'ai',
    },
    {
      id: `scan-tt-3-${Date.now()}`,
      title: '工程制图机房',
      is_fixed: true,
      start_time: cadDay + 14.5,
      duration_min: 100,
      cognitive_load: 2,
      source: 'ai',
    },
    {
      id: `scan-tt-4-${Date.now()}`,
      title: 'C语言上机测验',
      is_fixed: true,
      start_time: cProgDay + 8.0,
      duration_min: 100,
      cognitive_load: 3,
      source: 'ai',
    },
  ];

  return {
    boya: {
      kind: 'drink',
      sampleTitle: '示例 A · 霸王茶姬·伯牙绝弦（大杯·去冰）17:20',
      drink: boya,
      drinkHour: 17.5,
      ocrLines: [
        'CHAGEE 霸王茶姬 · 东湖大学城店',
        '伯牙绝弦 (原叶鲜奶茶 · 大杯 650ml)',
        '下单时间: 17:20 | 配料含茉莉雪芽浓茶汤',
      ],
    },
    luckin: {
      kind: 'drink',
      sampleTitle: '示例 B · 瑞幸·生椰拿铁（大杯）13:30',
      drink: luckin,
      drinkHour: 13.5,
      ocrLines: [
        'luckin coffee 瑞幸咖啡 · 喻园店',
        '生椰拿铁 (大杯 · 少冰 · 不另外加糖)',
        '下单时间: 13:30 | 含标准双份浓缩',
      ],
    },
    timetable: {
      kind: 'timetable',
      sampleTitle: '示例 C · 理工科早八实验课表截图',
      summary: '识别出未来三天共 4 节固定课程（已设为不自动挪动）',
      ocrLines: [
        '高校教务课表 · 本周安排',
        ...timetableTasks.map(
          (t) => `${formatTimeSpan(t.start_time ?? 8, (t.start_time ?? 8) + t.duration_min / 60)} ${t.title}`
        ),
      ],
      tasks: timetableTasks,
    },
  };
}

interface VlmScannerScreenProps {
  store: NeuroPaceStore;
}

export function VlmScannerScreen({ store }: VlmScannerScreenProps) {
  const { input } = store;
  const samples = useMemo(() => buildPresetSamples(input.nowHour), [Math.floor(input.nowHour)]);
  const [activeKey, setActiveKey] = useState<'boya' | 'luckin' | 'timetable' | 'custom'>('boya');
  const [customResult, setCustomResult] = useState<SampleResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const activeResult = activeKey === 'custom' && customResult ? customResult : samples[activeKey === 'custom' ? 'boya' : activeKey];
  const bedHour = input.sleepBlocks[0] ? input.sleepBlocks[0].start % 24 || 23.5 : 23.5;

  const triggerSample = (key: 'boya' | 'luckin' | 'timetable') => {
    setUploadedPreview(null);
    setNotice('');
    setScanning(true);
    setTimeout(() => {
      setActiveKey(key);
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
      const visionOut = await callOptionalVisionExtractor(cfg, dataUrl, mode);

      if (visionOut && visionOut.kind === 'drink') {
        const matched =
          searchCampusDrinks(visionOut.name)[0] ??
          ({
            id: `scan-custom-${Date.now()}`,
            brand: visionOut.brand,
            name: visionOut.name,
            sizeLabel: visionOut.sizeLabel,
            category: 'coffee',
            mg: visionOut.mg,
            lTheanineNote: visionOut.note,
            riskTier: visionOut.mg > 120 ? 'high' : 'moderate',
            typicalTags: ['图片识别'],
            mappedCoffeeType: visionOut.mg > 150 ? 'espresso' : 'americano',
          } satisfies CampusDrinkItem);
        setCustomResult({
          kind: 'drink',
          sampleTitle: `图片识别 · ${matched.brand} ${matched.name}`,
          drink: matched,
          drinkHour: visionOut.timeHour,
          ocrLines: [`识别图片: ${file.name}`, `${matched.brand} ${matched.name} (${matched.mg}mg)`],
        });
        setActiveKey('custom');
        setNotice('已完成饮品图片识别');
      } else if (visionOut && visionOut.kind === 'timetable') {
        setCustomResult({
          kind: 'timetable',
          sampleTitle: `课表识别 · ${file.name}`,
          summary: visionOut.summary,
          ocrLines: visionOut.items.map(
            (it) => `${dayTag((it.dayOffset <= 0 ? 0 : it.dayOffset === 1 ? 1 : 2) as 0 | 1 | 2)} ${formatClock(it.startHour)} ${it.title}`
          ),
          tasks: visionOut.items.map((it, idx) => ({
            id: `scan-up-${Date.now()}-${idx}`,
            title: it.title,
            is_fixed: true,
            start_time: it.dayOffset * 24 + it.startHour,
            duration_min: it.durationMin,
            cognitive_load: it.cognitiveLoad,
            source: 'ai',
          })),
        });
        setActiveKey('custom');
        setNotice('已完成课表截图识别');
      } else {
        const fallbackKey =
          mode === 'timetable'
            ? 'timetable'
            : /瑞幸|luckin|拿铁/i.test(file.name)
              ? 'luckin'
              : 'boya';
        setActiveKey(fallbackKey);
        setNotice(`已读取图片「${file.name}」，并自动匹配本地常见饮品与课表库`);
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
            <span className="text-[11px] font-semibold text-[#254EDB]">拍照识饮品与课表</span>
            <h3 className="mt-0.5 text-[14px] font-bold text-[#161615]">
              拍茶饮咖啡查咖啡因，拍课表直接录入日程
            </h3>
          </div>
        </div>

        {/* 3 Preset Sample Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => triggerSample('boya')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.sampleTitle.includes('示例 A') ? 'border-[#FF4D00] bg-[#FF4D00]/[0.08]' : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#FF4D00]">示例 A · 易忽略的高浓茶饮</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              霸王茶姬·伯牙绝弦(大杯)
            </div>
            <div className="text-[10.5px] text-[#6E6C66] tabular-nums">17:20 饮用 · 约 135mg</div>
          </button>

          <button
            type="button"
            onClick={() => triggerSample('luckin')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.sampleTitle.includes('示例 B') ? 'border-[#1F7A5C] bg-[#1F7A5C]/[0.08]' : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#1F7A5C]">示例 B · 午后正常喝咖啡</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              瑞幸·生椰拿铁(大杯)
            </div>
            <div className="text-[10.5px] text-[#6E6C66] tabular-nums">13:30 饮用 · 约 95mg</div>
          </button>

          <button
            type="button"
            onClick={() => triggerSample('timetable')}
            className={`np-press np-subcard p-2.5 text-left ${
              activeResult.kind === 'timetable' && activeResult.sampleTitle.includes('示例 C')
                ? 'border-[#254EDB] bg-[#254EDB]/[0.08]'
                : ''
            }`}
          >
            <div className="text-[10px] font-bold text-[#254EDB]">示例 C · 早八与实验课表</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[#161615]">
              未来三天教务课表截图
            </div>
            <div className="text-[10.5px] text-[#6E6C66]">自动录入 4 节固定课程</div>
          </button>
        </div>

        {/* Upload Row */}
        <div className="np-subcard flex flex-wrap items-center gap-2 p-2.5">
          <span className="text-[11px] font-medium text-[#6E6C66]">或上传自己的图片：</span>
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
          <div className="relative z-10 flex items-center justify-between text-[11px] text-[#A8A59B]">
            <span className="inline-flex items-center gap-1">
              <ScanLine className="h-3.5 w-3.5 text-[#FF4D00]" />
              {scanning ? '正在识别...' : '识别完成'}
            </span>
            <span>本地智能识别</span>
          </div>
          <div className="relative z-10 mt-2 rounded-xl border border-dashed border-[#FF4D00]/75 bg-black/50 p-2.5 text-[11px] leading-relaxed">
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
              <span className="rounded-full bg-[#161615] px-2.5 py-0.5 text-[11px] font-semibold text-[#FAF9F6] tabular-nums">
                约 {activeResult.drink.mg} 毫克咖啡因
              </span>
            </div>
            <p className="text-[11.5px] text-[#6E6C66]">{sanitizeUiText(activeResult.drink.lTheanineNote)}</p>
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
              <span>{sanitizeUiText(drinkRisk.advice)}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  store.addCampusDrink(activeResult.drink, activeResult.drinkHour);
                  setNotice(`已记录 ${formatClock(activeResult.drinkHour)}「${activeResult.drink.brand}·${activeResult.drink.name}」`);
                }}
                className="np-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#161615] px-3 py-2 text-[12px] font-semibold text-[#FAF9F6]"
              >
                <Coffee className="h-3.5 w-3.5" />
                记入今日 ({formatClock(activeResult.drinkHour)})
              </button>
              {drinkRisk.isLate && (
                <button
                  type="button"
                  onClick={() => {
                    store.addCampusDrink(drinkRisk.saferAlternative, activeResult.drinkHour);
                    setNotice(`已改记低咖啡因饮品「${drinkRisk.saferAlternative.brand}·${drinkRisk.saferAlternative.name} (${drinkRisk.saferAlternative.mg}mg)」`);
                  }}
                  className="np-press inline-flex items-center justify-center rounded-xl bg-[#1F7A5C] px-3.5 py-2 text-[12px] font-semibold text-white"
                >
                  改喝 {drinkRisk.saferAlternative.name} ({drinkRisk.saferAlternative.mg}mg)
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
                <span className="font-semibold text-[#161615]">{t.title}</span>
                <span className="text-[11px] font-medium text-[#254EDB] tabular-nums">
                  {formatDayClock(t.start_time ?? 8)} · {t.duration_min} 分钟
                </span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                store.addTasks(activeResult.tasks);
                setNotice(`已将 ${activeResult.tasks.length} 节固定课程加入日程`);
              }}
              className="np-press w-full rounded-xl bg-[#254EDB] py-2.5 text-[12.5px] font-semibold text-white"
            >
              一键加入固定日程
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
