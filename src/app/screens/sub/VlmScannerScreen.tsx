import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Coffee,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CAMPUS_DRINKS_DB,
  type CampusDrinkItem,
  type CognitiveLoadLevel,
  type ScheduleTaskItem,
  assessDrinkSleepRisk,
  getCampusDrinkBrands,
  searchCampusDrinks,
} from '../../../core';
import { TimePickerControl } from '../../components/shared/TimePickerControl';
import type { AppRouter } from '../../navigation/useAppRouter';
import { parseLocalScheduleUtterance } from '../../nlu/scheduleNlu';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import {
  type OptionalAiConfig,
  VISION_PROVIDER_PRESETS,
  callOptionalVisionExtractor,
  loadOptionalAiConfig,
  saveOptionalAiConfig,
} from '../../utils/optionalAiClient';
import { sanitizeUiText } from '../../utils/plainCopy';
import { formatDayClock, formatTimeSpan } from '../../utils/timeFormat';

interface VlmScannerScreenProps {
  store: NeuroPaceStore;
  router?: AppRouter;
}

export function VlmScannerScreen({ store, router }: VlmScannerScreenProps) {
  const { input } = store;
  const [activeTab, setActiveTab] = useState<'drink' | 'timetable'>('drink');
  const [showModelCfg, setShowModelCfg] = useState(false);
  const [aiCfg, setAiCfg] = useState<OptionalAiConfig>(() => loadOptionalAiConfig());

  const [scanning, setScanning] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'info' | 'warn' | 'ok';
    text: string;
  } | null>(null);

  // --- 饮品查询与手动/识图录入 ---
  const [drinkQuery, setDrinkQuery] = useState('');
  const [drinkBrand, setDrinkBrand] = useState('全部');
  const [selectedDrink, setSelectedDrink] = useState<CampusDrinkItem>(
    () => CAMPUS_DRINKS_DB.find((d) => d.id === 'chagee-boya-l') ?? CAMPUS_DRINKS_DB[0]
  );
  const [customDrinkName, setCustomDrinkName] = useState('霸王茶姬·伯牙绝弦');
  const [customMg, setCustomMg] = useState(135);
  const [drinkHour, setDrinkHour] = useState<number>(() => Math.round(input.nowHour * 2) / 2);

  const brands = useMemo(() => ['全部', ...getCampusDrinkBrands()], []);
  const drinkList = useMemo(
    () => searchCampusDrinks(drinkQuery, drinkBrand, 'all').slice(0, 24),
    [drinkQuery, drinkBrand]
  );

  // --- 课表文字/识图/手动录入 ---
  const [timetableText, setTimetableText] = useState('');
  const [draftCourses, setDraftCourses] = useState<ScheduleTaskItem[]>([]);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseStart, setCourseStart] = useState<number>(() =>
    input.nowHour % 24 >= 8 ? 32 : 8
  );
  const [courseDuration, setCourseDuration] = useState(100);
  const [courseLoad, setCourseLoad] = useState<CognitiveLoadLevel>(3);

  const tonightSleep = input.sleepBlocks[1] ?? input.sleepBlocks[0];
  const bedHour = tonightSleep ? tonightSleep.start % 24 || 23.5 : 23.5;

  const updateCfg = (next: OptionalAiConfig) => {
    setAiCfg(next);
    saveOptionalAiConfig(next);
  };

  const applySelectedDrink = (item: CampusDrinkItem) => {
    setSelectedDrink(item);
    setCustomDrinkName(`${item.brand}·${item.name}`);
    setCustomMg(item.mg);
  };

  const currentDrinkItem: CampusDrinkItem = useMemo(
    () => ({
      ...selectedDrink,
      name: customDrinkName.trim() || selectedDrink.name,
      mg: Math.max(0, Math.min(400, customMg)),
    }),
    [selectedDrink, customDrinkName, customMg]
  );

  const drinkRisk = useMemo(
    () =>
      assessDrinkSleepRisk(
        currentDrinkItem,
        drinkHour % 24,
        bedHour,
        input.memoryStore.params
      ),
    [currentDrinkItem, drinkHour, bedHour, input.memoryStore.params]
  );

  const handleFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'drink' | 'timetable'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setStatusNotice(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setUploadedPreview(dataUrl || null);
      const res = await callOptionalVisionExtractor(aiCfg, dataUrl, mode);

      if (res.ok && res.data.kind === 'drink') {
        const matched =
          searchCampusDrinks(res.data.name)[0] ??
          ({
            id: `scan-custom-${Date.now()}`,
            brand: res.data.brand,
            name: res.data.name,
            sizeLabel: res.data.sizeLabel,
            category: 'coffee',
            mg: res.data.mg,
            lTheanineNote: res.data.note,
            riskTier: res.data.mg > 120 ? 'high' : 'moderate',
            typicalTags: ['图片识别'],
            mappedCoffeeType: res.data.mg > 150 ? 'espresso' : 'americano',
          } satisfies CampusDrinkItem);
        setSelectedDrink(matched);
        setCustomDrinkName(`${matched.brand}·${matched.name}`);
        setCustomMg(res.data.mg);
        const dayBase = Math.floor(input.nowHour / 24) * 24;
        setDrinkHour(dayBase + res.data.timeHour);
        setStatusNotice({
          tone: 'ok',
          text: `已识别图片「${file.name}」：${matched.brand}·${matched.name}（约 ${res.data.mg}mg），可直接微调后记录`,
        });
      } else if (res.ok && res.data.kind === 'timetable') {
        const extracted: ScheduleTaskItem[] = res.data.items.map((it, idx) => ({
          id: `scan-tt-${Date.now()}-${idx}`,
          title: it.title,
          is_fixed: true,
          start_time: it.dayOffset * 24 + it.startHour,
          duration_min: it.durationMin,
          cognitive_load: it.cognitiveLoad,
          source: 'ai',
        }));
        setDraftCourses((prev) => [...prev, ...extracted]);
        setStatusNotice({
          tone: 'ok',
          text: `已从图片识别出 ${extracted.length} 节课程，请核对下方列表后加入日程`,
        });
      } else if (!res.ok) {
        setStatusNotice({
          tone: res.reason === 'no_key' ? 'info' : 'warn',
          text:
            res.reason === 'no_key'
              ? `已加载照片「${file.name}」。未配置看图大模型时不会瞎猜结果：请直接对照照片在下方搜索/填写，或点右上角填写通义千问 / 智谱 / GPT-4o / Gemini 看图密钥。`
              : res.message,
        });
      }
      setScanning(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleParseTimetableText = () => {
    const clean = timetableText.trim();
    if (!clean) return;
    const parsed = parseLocalScheduleUtterance(
      clean,
      input.anchorDateIso,
      input.nowHour,
      input.tasks
    );
    if (parsed.tasks.length === 0) {
      setStatusNotice({
        tone: 'warn',
        text: '没有识别出带时间的课程，可以写成“明早八点高数 100分钟，下午两点大物实验”或直接用下方表单添加',
      });
      return;
    }
    const fixedCourses = parsed.tasks.map((d) => ({
      ...d.task,
      is_fixed: true,
    }));
    setDraftCourses((prev) => [...prev, ...fixedCourses]);
    setTimetableText('');
    setStatusNotice({
      tone: 'ok',
      text: `已离线解析出 ${fixedCourses.length} 节课程，核对时间后点“全部加入日程”即可`,
    });
  };

  const handleAddSingleCourse = (e: React.FormEvent) => {
    e.preventDefault();
    const title = courseTitle.trim();
    if (!title) return;
    const item: ScheduleTaskItem = {
      id: `course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      is_fixed: true,
      start_time: courseStart,
      duration_min: courseDuration,
      cognitive_load: courseLoad,
      source: 'manual',
    };
    setDraftCourses((prev) => [...prev, item]);
    setCourseTitle('');
    setStatusNotice({
      tone: 'ok',
      text: `已将「${title}」放入待确认课程列表`,
    });
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 顶部模式切换 + 识图模型设置 */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold text-[#161615]">饮品查询与课表录入</h3>
            <p className="text-[11px] text-[#6E6C66]">
              无需联网也能搜常见茶饮咖啡、解析文字课表；如需拍照自动识图可配置支持看图的模型
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModelCfg((v) => !v)}
            className="np-press inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/85 px-2.5 py-1 text-[10.5px] font-semibold text-[#585650]"
          >
            <KeyRound className="h-3 w-3 text-[#254EDB]" />
            {aiCfg.enabled && aiCfg.apiKey.trim()
              ? `识图模型: ${aiCfg.model}`
              : '配置看图模型'}
          </button>
        </div>

        {showModelCfg && (
          <div className="np-subcard space-y-2.5 p-3 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#161615]">
                选择支持看图的模型（纯文字模型如 deepseek-chat 无法识别图片）
              </span>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={aiCfg.enabled}
                  onChange={(e) => updateCfg({ ...aiCfg, enabled: e.target.checked })}
                />
                <span>启用云端识图</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VISION_PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updateCfg({
                      ...aiCfg,
                      provider: preset.provider,
                      baseUrl: preset.baseUrl,
                      model: preset.model,
                      enabled: Boolean(aiCfg.apiKey.trim()),
                    })
                  }
                  className={`np-press rounded-full border px-2.5 py-1 text-[10.5px] font-semibold ${
                    aiCfg.model === preset.model
                      ? 'border-[#254EDB] bg-[#254EDB] text-white'
                      : 'border-black/[0.08] bg-white text-[#161615]'
                  }`}
                >
                  {preset.label} ({preset.model})
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="password"
                value={aiCfg.apiKey}
                onChange={(e) =>
                  updateCfg({
                    ...aiCfg,
                    apiKey: e.target.value,
                    enabled: Boolean(e.target.value.trim()),
                  })
                }
                placeholder="填写 API 密钥（仅保存在本机）"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.model}
                onChange={(e) => updateCfg({ ...aiCfg, model: e.target.value })}
                placeholder="看图模型名称（如 qwen-vl-plus）"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.baseUrl}
                onChange={(e) => updateCfg({ ...aiCfg, baseUrl: e.target.value })}
                placeholder="接口地址"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] sm:col-span-2"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('drink');
              setStatusNotice(null);
            }}
            className={`np-press inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[12px] font-bold ${
              activeTab === 'drink'
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'bg-white/75 text-[#6E6C66]'
            }`}
          >
            <Coffee className="h-3.5 w-3.5" />
            查咖啡因并记录
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('timetable');
              setStatusNotice(null);
            }}
            className={`np-press inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[12px] font-bold ${
              activeTab === 'timetable'
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'bg-white/75 text-[#6E6C66]'
            }`}
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            课表快速录入
          </button>
        </div>

        {/* 可选照片上传（带真实预览与诚实提示） */}
        <div className="np-subcard flex flex-wrap items-center justify-between gap-2 p-2.5">
          <span className="text-[11px] text-[#6E6C66]">
            {scanning ? '正在识别图片...' : '可选：拍照或上传截图对照'}
          </span>
          <label className="np-press inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#161615]">
            <Upload className="h-3.5 w-3.5 text-[#254EDB]" />
            <span>{activeTab === 'drink' ? '上传饮品照片/菜单' : '上传课表截图'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e, activeTab)}
            />
          </label>
        </div>

        {uploadedPreview && (
          <div className="overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] p-2">
            <img
              src={uploadedPreview}
              alt="上传照片预览"
              className="mx-auto max-h-48 w-auto rounded-lg object-contain"
            />
          </div>
        )}

        {statusNotice && (
          <div
            className={`rounded-xl px-3 py-2 text-[11.5px] font-semibold ${
              statusNotice.tone === 'ok'
                ? 'bg-[#1F7A5C]/12 text-[#1F7A5C]'
                : statusNotice.tone === 'warn'
                  ? 'bg-[#FF4D00]/12 text-[#FF4D00]'
                  : 'bg-[#254EDB]/10 text-[#254EDB]'
            }`}
          >
            {statusNotice.text}
          </div>
        )}
      </section>

      {activeTab === 'drink' && (
        <>
          {/* 常见饮品实时搜索 */}
          <section className="np-glass-card space-y-2.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-[#161615]">从常见饮品库选择</span>
              <span className="text-[10.5px] text-[#6E6C66]">点选下方任意饮品</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8C8980]" />
                <input
                  type="text"
                  value={drinkQuery}
                  onChange={(e) => setDrinkQuery(e.target.value)}
                  placeholder="搜 伯牙绝弦 / 拿铁 / 美式 / 红牛 / 柠檬水..."
                  className="w-full rounded-xl border border-black/[0.08] bg-white/85 py-1.5 pr-3 pl-8 text-[11.5px] focus:border-[#254EDB] focus:outline-none"
                />
              </div>
              <select
                value={drinkBrand}
                onChange={(e) => setDrinkBrand(e.target.value)}
                className="rounded-xl border border-black/[0.08] bg-white/85 px-2.5 py-1.5 text-[11.5px]"
              >
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid max-h-[210px] grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {drinkList.map((d) => {
                const active = selectedDrink.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => applySelectedDrink(d)}
                    className={`np-press np-subcard flex items-center justify-between gap-2 px-3 py-2 text-left ${
                      active ? 'border-[#254EDB] bg-[#EEF2FF]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-semibold text-[#161615]">
                        {d.brand}·{d.name}
                      </div>
                      <div className="truncate text-[10px] text-[#6E6C66]">{d.sizeLabel}</div>
                    </div>
                    <span className="shrink-0 text-[11px] font-bold text-[#B45309] tabular-nums">
                      {d.mg}mg
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 当前饮品编辑 + 睡眠影响评估 + 记录 */}
          <section className="np-glass-card space-y-3 p-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-medium text-[#6E6C66]">饮品名称（可修改）</label>
                <input
                  type="text"
                  value={customDrinkName}
                  onChange={(e) => setCustomDrinkName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-black/[0.08] bg-white/90 px-3 py-1.5 text-[12.5px] font-semibold text-[#161615]"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[#6E6C66]">
                  估算咖啡因（毫克）
                </label>
                <input
                  type="number"
                  min={0}
                  max={400}
                  step={5}
                  value={customMg}
                  onChange={(e) => setCustomMg(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-black/[0.08] bg-white/90 px-3 py-1.5 text-[12.5px] font-semibold text-[#161615] tabular-nums"
                />
              </div>
            </div>

            <TimePickerControl
              label="什么时候喝的"
              value={drinkHour}
              min={0}
              max={71.5}
              stepMin={15}
              showDaySelector={true}
              anchorDateIso={input.anchorDateIso}
              activeColor="#B45309"
              helperText={formatDayClock(drinkHour)}
              onChange={setDrinkHour}
            />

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
                  store.addStimulantDrink({
                    time_hour: drinkHour,
                    kind: currentDrinkItem.category === 'tea' ? 'strong_tea' : 'coffee',
                    mg: currentDrinkItem.mg,
                    label: currentDrinkItem.name,
                  });
                  setStatusNotice({
                    tone: 'ok',
                    text: `已记入 ${formatDayClock(drinkHour)}「${currentDrinkItem.name} (${currentDrinkItem.mg}mg)」`,
                  });
                }}
                className="np-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#161615] px-3 py-2 text-[12px] font-semibold text-[#FAF9F6]"
              >
                <Coffee className="h-3.5 w-3.5" />
                记录这杯饮品 ({formatDayClock(drinkHour)})
              </button>
              {drinkRisk.isLate && (
                <button
                  type="button"
                  onClick={() => {
                    store.addCampusDrink(drinkRisk.saferAlternative, drinkHour);
                    setStatusNotice({
                      tone: 'ok',
                      text: `已改记低咖啡因饮品「${drinkRisk.saferAlternative.brand}·${drinkRisk.saferAlternative.name}」`,
                    });
                  }}
                  className="np-press inline-flex items-center justify-center rounded-xl bg-[#1F7A5C] px-3.5 py-2 text-[12px] font-semibold text-white"
                >
                  改喝 {drinkRisk.saferAlternative.name} ({drinkRisk.saferAlternative.mg}mg)
                </button>
              )}
            </div>
          </section>
        </>
      )}

      {activeTab === 'timetable' && (
        <>
          {/* 方式 1：一句话 / 粘贴文字识别课程 */}
          <section className="np-glass-card space-y-2.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-[#161615]">方式 1：粘贴或输入课表文字</span>
              {router && (
                <button
                  type="button"
                  onClick={() => router.push({ kind: 'ics-sync' })}
                  className="np-press text-[11px] font-semibold text-[#254EDB]"
                >
                  或者导入日历文件 →
                </button>
              )}
            </div>
            <textarea
              rows={2}
              value={timetableText}
              onChange={(e) => setTimetableText(e.target.value)}
              placeholder="例如：明天早八高数 100分钟，明天下午两点大物实验 2小时，后天上午10点英语课"
              className="w-full rounded-xl border border-black/[0.08] bg-white/85 p-2.5 text-[12px] text-[#161615] focus:border-[#254EDB] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleParseTimetableText}
              className="np-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#254EDB] py-2 text-[12px] font-semibold text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              离线解析文字为课程
            </button>
          </section>

          {/* 方式 2：直接手动添加一节课 */}
          <section className="np-glass-card space-y-3 p-4">
            <h4 className="text-[13px] font-bold text-[#161615]">方式 2：直接添加一节课</h4>
            <form onSubmit={handleAddSingleCourse} className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  placeholder="课程名（如：高等数学 / 大物实验）"
                  className="min-w-[160px] flex-1 rounded-xl border border-black/[0.08] bg-white/90 px-3 py-1.5 text-[12px]"
                />
                <select
                  value={courseDuration}
                  onChange={(e) => setCourseDuration(Number(e.target.value))}
                  className="rounded-xl border border-black/[0.08] bg-white/90 px-2.5 py-1.5 text-[11.5px]"
                >
                  <option value={45}>45 分钟 (1 节)</option>
                  <option value={90}>90 分钟</option>
                  <option value={100}>100 分钟 (2 节)</option>
                  <option value={120}>120 分钟</option>
                  <option value={150}>150 分钟 (3 节)</option>
                </select>
                <select
                  value={courseLoad}
                  onChange={(e) => setCourseLoad(Number(e.target.value) as CognitiveLoadLevel)}
                  className="rounded-xl border border-black/[0.08] bg-white/90 px-2.5 py-1.5 text-[11.5px]"
                >
                  <option value={3}>费脑课程</option>
                  <option value={2}>常规课程</option>
                  <option value={1}>轻松选修</option>
                </select>
              </div>
              <TimePickerControl
                label="上课时间"
                value={courseStart}
                min={0}
                max={71.5}
                stepMin={15}
                showDaySelector={true}
                anchorDateIso={input.anchorDateIso}
                activeColor="#254EDB"
                helperText={formatTimeSpan(courseStart, courseStart + courseDuration / 60)}
                quickPresets={[
                  { label: '08:00', hour24: 8 },
                  { label: '10:10', hour24: 10.17 },
                  { label: '14:00', hour24: 14 },
                  { label: '19:00', hour24: 19 },
                ]}
                onChange={setCourseStart}
              />
              <button
                type="submit"
                disabled={!courseTitle.trim()}
                className="np-press inline-flex w-full items-center justify-center gap-1 rounded-xl border border-black/[0.1] bg-white py-2 text-[12px] font-semibold text-[#161615] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                添加到下方待确认课程
              </button>
            </form>
          </section>

          {/* 待确认课程列表 */}
          {draftCourses.length > 0 && (
            <section className="np-glass-card space-y-2.5 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-[#161615]">
                  待加入日程的课程 ({draftCourses.length})
                </span>
                <button
                  type="button"
                  onClick={() => setDraftCourses([])}
                  className="text-[11px] text-[#6E6C66] hover:text-[#FF4D00]"
                >
                  清空
                </button>
              </div>
              {draftCourses.map((t) => (
                <div
                  key={t.id}
                  className="np-subcard flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#161615]">{t.title}</div>
                    <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                      {formatTimeSpan(t.start_time ?? 8, (t.start_time ?? 8) + t.duration_min / 60)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftCourses((prev) => prev.filter((item) => item.id !== t.id))
                    }
                    className="p-1 text-[#8C8980] hover:text-[#FF4D00]"
                    aria-label="删除课程"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  store.addTasks(draftCourses);
                  setStatusNotice({
                    tone: 'ok',
                    text: `已将 ${draftCourses.length} 节固定课程加入日程`,
                  });
                  setDraftCourses([]);
                }}
                className="np-press w-full rounded-xl bg-[#1F7A5C] py-2.5 text-[12.5px] font-bold text-white"
              >
                全部加入固定日程
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}
