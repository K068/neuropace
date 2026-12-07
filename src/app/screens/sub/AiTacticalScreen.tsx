import {
  Check,
  Copy,
  Cpu,
  KeyRound,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import {
  type SandboxOutputContract,
  type ScheduleTaskItem,
  evaluateSandbox,
  formatCopyableBriefing,
  generateTacticalBriefing,
  parseScheduleFromNaturalLanguage,
} from '../../../core';
import { copyTextToClipboard } from '../../bridge/platformBridge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import {
  type OptionalAiConfig,
  createOptionalLlmCaller,
  loadOptionalAiConfig,
  saveOptionalAiConfig,
} from '../../utils/optionalAiClient';
import { sanitizeUiText } from '../../utils/plainCopy';
import { formatTimeSpan } from '../../utils/timeFormat';

const SCHEDULE_PRESETS = [
  {
    id: 'p1',
    tag: '早八微积分 + 大物实验 + C语言作业',
    prompt: '明早八点微积分小测，下午两点大物实验，今晚还得写完 3 小时 C 语言作业，帮我合理安排一下',
  },
  {
    id: 'p2',
    tag: '晚上拖堂到 22:30 临时调整',
    prompt: '突发状况：今晚专业课拖堂到 22:30，原计划打乱了，帮我重新调整并保住明早状态',
  },
  {
    id: 'p3',
    tag: '下午困了：喝咖啡还是小睡 20 分钟',
    prompt: '下午三点半困得眼皮打架，现在喝一杯瑞幸生椰拿铁还是小睡 20 分钟更划算？',
  },
];

const PIPELINE_STEPS = [
  '01 理解你的安排',
  '02 估算精力起伏',
  '03 找出容易犯困的时段',
  '04 寻找更合适的空闲',
  '05 核对时间准确无误',
] as const;

interface AiTacticalScreenProps {
  store: NeuroPaceStore;
}

export function AiTacticalScreen({ store }: AiTacticalScreenProps) {
  const { input, output } = store;
  const [text, setText] = useState(SCHEDULE_PRESETS[0].prompt);
  const [running, setRunning] = useState(false);
  const [stepProgress, setStepProgress] = useState(5);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [aiCfg, setAiCfg] = useState<OptionalAiConfig>(() => loadOptionalAiConfig());

  const [previewOutput, setPreviewOutput] = useState<SandboxOutputContract>(output);
  const [parsedTasks, setParsedTasks] = useState<ScheduleTaskItem[]>(input.tasks);
  const [briefingText, setBriefingText] = useState('');
  const [usedFallback, setUsedFallback] = useState(true);
  const [tradeoffMode, setTradeoffMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState('');

  const handleSaveCfg = (next: OptionalAiConfig) => {
    setAiCfg(next);
    saveOptionalAiConfig(next);
  };

  const runPipeline = async (rawPrompt: string) => {
    const clean = rawPrompt.trim();
    if (!clean || running) return;
    setText(clean);
    setRunning(true);
    setAppliedNotice('');
    setStepProgress(1);

    const isTradeoff = /(瑞幸|生椰拿铁|咖啡|还是|趴|小睡)/.test(clean);
    setTradeoffMode(isTradeoff);

    const llmCaller = createOptionalLlmCaller(aiCfg);
    const parsed = await parseScheduleFromNaturalLanguage(
      clean,
      input.anchorDateIso,
      isTradeoff ? 15.5 : input.nowHour,
      llmCaller
    );
    setStepProgress(2);

    const nextTasks =
      !isTradeoff && parsed.tasks.length > 0 ? parsed.tasks : input.tasks;
    setParsedTasks(nextTasks);

    await new Promise((r) => setTimeout(r, 80));
    setStepProgress(3);

    const simOut = evaluateSandbox({
      ...input,
      nowHour: isTradeoff ? 15.5 : input.nowHour,
      tasks: nextTasks,
    });
    setPreviewOutput(simOut);

    await new Promise((r) => setTimeout(r, 80));
    setStepProgress(4);

    const advisor = await generateTacticalBriefing(simOut, input.memoryStore, llmCaller);
    setStepProgress(5);
    setBriefingText(advisor.text);
    setUsedFallback(parsed.usedFallback || advisor.usedFallback);
    setRunning(false);
  };

  const handleCopyBriefing = async () => {
    const textToCopy = sanitizeUiText(formatCopyableBriefing(previewOutput, input.memoryStore));
    const ok = await copyTextToClipboard(textToCopy);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleApplyParsedTasks = () => {
    const existingIds = new Set(input.tasks.map((t) => t.id));
    const fresh = parsedTasks.filter((t) => !existingIds.has(t.id));
    if (fresh.length > 0) {
      store.addTasks(fresh);
      setAppliedNotice(`已将 ${fresh.length} 项安排加入日程，并更新了全天精力预测`);
    } else {
      store.applyOptimizedSchedule();
      setAppliedNotice('已按精力高峰重新整理了可调日程');
    }
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* Header & Input */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#161615] text-[#FAF9F6]">
              <Cpu className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-[14px] font-bold text-[#161615]">智能日程分析与排期</h3>
          </div>

          <button
            type="button"
            onClick={() => setShowKeyConfig((v) => !v)}
            className="np-press inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/80 px-2.5 py-1 text-[10.5px] font-semibold text-[#585650]"
          >
            <KeyRound className="h-3 w-3" />
            {aiCfg.enabled && aiCfg.apiKey.trim() ? '已连云端助手' : '离线可用'}
          </button>
        </div>

        {showKeyConfig && (
          <div className="np-subcard space-y-2 p-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#161615]">可选连接外部大模型（不填也能本地直接用）</span>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={aiCfg.enabled}
                  onChange={(e) => handleSaveCfg({ ...aiCfg, enabled: e.target.checked })}
                />
                <span>启用</span>
              </label>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={aiCfg.provider}
                onChange={(e) =>
                  handleSaveCfg({
                    ...aiCfg,
                    provider: e.target.value === 'gemini' ? 'gemini' : 'openai_compat',
                  })
                }
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              >
                <option value="openai_compat">OpenAI 兼容接口</option>
                <option value="gemini">Gemini 接口</option>
              </select>
              <input
                type="password"
                value={aiCfg.apiKey}
                onChange={(e) =>
                  handleSaveCfg({
                    ...aiCfg,
                    apiKey: e.target.value,
                    enabled: Boolean(e.target.value.trim()),
                  })
                }
                placeholder="填写密钥（仅保存在本次打开期间）"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.baseUrl}
                onChange={(e) => handleSaveCfg({ ...aiCfg, baseUrl: e.target.value })}
                placeholder="接口地址"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.model}
                onChange={(e) => handleSaveCfg({ ...aiCfg, model: e.target.value })}
                placeholder="模型名称"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runPipeline(text);
            }}
            placeholder="说说你的安排，比如：明早八点高数小测，今晚写 3 小时实验报告..."
            className="flex-1 rounded-xl border border-black/[0.08] bg-white/85 px-3 py-2 text-[12.5px] text-[#161615] focus:border-[#254EDB] focus:outline-none"
          />
          <button
            type="button"
            disabled={running}
            onClick={() => void runPipeline(text)}
            className="np-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#161615] px-4 py-2 text-[12px] font-semibold text-[#FAF9F6] disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? '分析中...' : '开始分析日程'}
          </button>
        </div>

        {/* 3 Preset Capsules */}
        <div className="flex flex-wrap gap-1.5">
          {SCHEDULE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void runPipeline(p.prompt)}
              className="np-press inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/75 px-3 py-1 text-[11px] font-medium text-[#161615] hover:border-[#254EDB] hover:text-[#254EDB]"
            >
              <Sparkles className="h-3 w-3 text-[#254EDB]" />
              {p.tag}
            </button>
          ))}
        </div>

        {/* 5-Step Pipeline */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {PIPELINE_STEPS.map((label, idx) => {
            const stepNum = idx + 1;
            const active = stepProgress >= stepNum;
            const isGuard = idx === 4 && active;
            return (
              <div
                key={label}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-semibold ${
                  isGuard
                    ? 'border-[#1F7A5C]/35 bg-[#1F7A5C]/12 text-[#1F7A5C]'
                    : active
                      ? 'border-[#254EDB]/30 bg-[#254EDB]/10 text-[#161615]'
                      : 'border-black/[0.06] bg-white/50 text-[#8C8980]'
                }`}
              >
                {isGuard ? (
                  <ShieldCheck className="h-3 w-3 shrink-0 text-[#1F7A5C]" />
                ) : (
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      active ? 'bg-[#254EDB]' : 'bg-[#C5C2B8]'
                    }`}
                  />
                )}
                <span className="truncate">{label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Output */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#254EDB]">
            {usedFallback ? '本地计算 · 时间已核对' : '智能整理 · 时间已核对'}
          </span>
          <span className="text-[11px] font-semibold text-[#161615] tabular-nums">
            已核对 {previewOutput.briefingFacts.allowedClocks.length} 个关键时间点 · 今晚建议{' '}
            {previewOutput.briefingFacts.tonightLatestBedClock} 前睡
          </span>
        </div>

        <p className="np-subcard p-3 text-[12.5px] leading-relaxed font-medium text-[#161615]">
          {sanitizeUiText(
            briefingText ||
              `现在精力约 ${previewOutput.briefingFacts.currentAlertnessPct}%，为了保住${previewOutput.briefingFacts.targetTaskSummary}，今晚建议 ${previewOutput.briefingFacts.tonightLatestBedClock} 前入睡。`
          )}
        </p>

        {tradeoffMode && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="np-subcard space-y-1.5 p-3">
              <div className="flex items-center justify-between text-[12px]">
                <strong className="text-[#161615]">选择 A · 喝瑞幸生椰拿铁 (95mg)</strong>
                <span className="font-bold text-[#FF4D00] tabular-nums">
                  影响入睡 {previewOutput.immediateDecision.canTakeStimulantNow.sleepImpactPct}%
                </span>
              </div>
              <p className="text-[11px] text-[#6E6C66]">
                {sanitizeUiText(previewOutput.immediateDecision.canTakeStimulantNow.reason)}
              </p>
              <button
                type="button"
                onClick={() => {
                  store.addStimulantDrink({
                    time_hour: 15.5,
                    kind: 'coffee',
                    mg: 95,
                    label: '瑞幸咖啡·生椰拿铁',
                  });
                  setAppliedNotice('已记录 15:30 喝了一杯生椰拿铁');
                }}
                className="np-press rounded-xl bg-[#161615] px-3 py-1.5 text-[11px] font-semibold text-[#FAF9F6]"
              >
                记一杯 15:30 生椰拿铁
              </button>
            </div>

            <div className="np-subcard space-y-1.5 border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.07] p-3">
              <div className="flex items-center justify-between text-[12px]">
                <strong className="text-[#161615]">选择 B · 小睡 20 分钟</strong>
                <span className="font-bold text-[#1F7A5C]">不耽误晚上睡觉</span>
              </div>
              <p className="text-[11px] text-[#4F4E49]">
                {sanitizeUiText(previewOutput.immediateDecision.canNapNow.reason)}
              </p>
              <button
                type="button"
                onClick={() => {
                  store.addNap(15.5, 20, '午后 20 分钟小睡');
                  setAppliedNotice('已安排 15:30 小睡 20 分钟');
                }}
                className="np-press rounded-xl bg-[#1F7A5C] px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                安排 15:30 小睡 20 分钟
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleApplyParsedTasks}
            className="np-press rounded-xl bg-[#254EDB] px-3.5 py-2 text-[11.5px] font-semibold text-white"
          >
            把这些安排加入日程
          </button>
          <button
            type="button"
            onClick={() => void handleCopyBriefing()}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/85 px-3.5 py-2 text-[11.5px] font-semibold text-[#161615]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#1F7A5C]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制总结' : '复制日程与状态总结'}
          </button>
        </div>

        {appliedNotice && (
          <div className="rounded-xl bg-[#1F7A5C]/12 px-3 py-2 text-[11.5px] font-semibold text-[#1F7A5C]">
            {appliedNotice}
          </div>
        )}

        {/* Optimized Placements */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[12px] font-bold text-[#161615]">
            <span>整理后的日程清单 ({previewOutput.optimizedPlacements.length})</span>
            <span className="text-[11px] text-[#6E6C66]">
              疲劳时段提醒 {previewOutput.mismatchAlerts.length} 项
            </span>
          </div>
          {previewOutput.optimizedPlacements
            .slice()
            .sort((a, b) => a.start_hour - b.start_hour)
            .map((pl) => {
              const isRisk = pl.fitStatus === 'mismatch_risk';
              const loadText = pl.cognitive_load === 3 ? '费脑' : pl.cognitive_load === 2 ? '日常' : '轻松';
              return (
                <div
                  key={pl.taskId}
                  className="np-subcard flex items-center justify-between gap-2 px-3 py-2 text-[11.5px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#161615]">
                      {pl.is_fixed ? '固定 · ' : ''}
                      {pl.title}
                    </div>
                    <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                      {formatTimeSpan(pl.start_hour, pl.end_hour)} · {loadText}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                      isRisk
                        ? 'bg-[#FF4D00]/12 text-[#FF4D00]'
                        : pl.fitStatus === 'optimal'
                          ? 'bg-[#1F7A5C]/12 text-[#1F7A5C]'
                          : 'bg-[#254EDB]/12 text-[#254EDB]'
                    }`}
                  >
                    预计精力 {pl.avgAlertness}%
                  </span>
                </div>
              );
            })}
        </div>
      </section>
    </div>
  );
}
