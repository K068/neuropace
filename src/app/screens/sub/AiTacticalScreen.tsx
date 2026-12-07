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
import { ScienceBadge } from '../../components/shared/ScienceBadge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import {
  type OptionalAiConfig,
  createOptionalLlmCaller,
  loadOptionalAiConfig,
  saveOptionalAiConfig,
} from '../../utils/optionalAiClient';
import { formatClock, formatDayClock } from '../../utils/timeFormat';

const HUST_PRESETS = [
  {
    id: 'p1',
    tag: '早八微积分 + 大物实验 + C语言肝夜',
    prompt: '明早八点微积分小测，下午两点大物实验，今晚还得肝完 3 小时 C 语言大作业，帮我排雷',
  },
  {
    id: 'p2',
    tag: '突发拖堂到 22:30 紧急重排',
    prompt: '突发状况：今晚专业课拖堂到 22:30，原计划打乱了，帮我紧急重排并保住明早状态',
  },
  {
    id: 'p3',
    tag: '15:30 瑞幸生椰拿铁 vs 小睡精算',
    prompt: '下午三点半困得眼皮打架，现在喝一杯瑞幸生椰拿铁还是趴 20 分钟更划算？',
  },
];

const PIPELINE_STEPS = [
  '01 意图与负荷拆解',
  '02 PK/PD与双过程精算',
  '03 算力错配扫描',
  '04 入睡与禁咖红线反推',
  '05 allowedClocks 零幻觉校验通过',
] as const;

interface AiTacticalScreenProps {
  store: NeuroPaceStore;
}

export function AiTacticalScreen({ store }: AiTacticalScreenProps) {
  const { input, output } = store;
  const [text, setText] = useState(HUST_PRESETS[0].prompt);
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
    const textToCopy = formatCopyableBriefing(previewOutput, input.memoryStore);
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
      setAppliedNotice(`已将 ${fresh.length} 项排雷任务注入日程，并重算全天曲线`);
    } else {
      store.applyOptimizedSchedule();
      setAppliedNotice('已按当前最佳清醒波峰重新对齐弹性任务');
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
            <h3 className="text-[14px] font-bold text-[#161615]">Neuro-Symbolic 三明治战术舱</h3>
            <ScienceBadge refKey="borbely" compact />
          </div>

          <button
            type="button"
            onClick={() => setShowKeyConfig((v) => !v)}
            className="np-press inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/80 px-2.5 py-1 text-[10.5px] font-semibold text-[#585650]"
          >
            <KeyRound className="h-3 w-3" />
            {aiCfg.enabled && aiCfg.apiKey.trim() ? 'BYOK 云端+护栏' : '零Key离线可用'}
          </button>
        </div>

        {showKeyConfig && (
          <div className="np-subcard space-y-2 p-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#161615]">可选配置云端 API Key（不填也可 100% 本地运行）</span>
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
                <option value="openai_compat">OpenAI 兼容 (DeepSeek / Qwen)</option>
                <option value="gemini">Google Gemini API</option>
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
                placeholder="sk-... / AIza... (仅暂存当前会话)"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.baseUrl}
                onChange={(e) => handleSaveCfg({ ...aiCfg, baseUrl: e.target.value })}
                placeholder="Base URL"
                className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
              />
              <input
                type="text"
                value={aiCfg.model}
                onChange={(e) => handleSaveCfg({ ...aiCfg, model: e.target.value })}
                placeholder="Model (如 deepseek-chat)"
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
            placeholder="输入安排，如：明早八点高数小测，今晚肝3小时实验报告..."
            className="flex-1 rounded-xl border border-black/[0.08] bg-white/85 px-3 py-2 text-[12.5px] text-[#161615] focus:border-[#254EDB] focus:outline-none"
          />
          <button
            type="button"
            disabled={running}
            onClick={() => void runPipeline(text)}
            className="np-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#161615] px-4 py-2 text-[12px] font-semibold text-[#FAF9F6] disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? '推演中...' : '执行三明治排雷'}
          </button>
        </div>

        {/* 3 HUST Preset Capsules */}
        <div className="flex flex-wrap gap-1.5">
          {HUST_PRESETS.map((p) => (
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

        {/* 5-Step Transparent Agent Pipeline */}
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

      {/* Output & Guardrails */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold text-[#254EDB]">
            {usedFallback ? 'DETERMINISTIC GUARDRAIL · 零幻觉输出' : 'LLM + ALLOWED_CLOCKS VERIFIED'}
          </span>
          <span className="text-[11px] font-semibold text-[#161615] tabular-nums">
            白名单时刻 {previewOutput.briefingFacts.allowedClocks.length} 个 · 今晚底线{' '}
            {previewOutput.briefingFacts.tonightLatestBedClock}
          </span>
        </div>

        <p className="np-subcard p-3 text-[12.5px] leading-relaxed font-medium text-[#161615]">
          {briefingText ||
            `当前算力 ${previewOutput.briefingFacts.currentAlertnessPct}%（±${previewOutput.briefingFacts.bandHalfWidthPct}%），为保${previewOutput.briefingFacts.targetTaskSummary}，今晚最晚 ${previewOutput.briefingFacts.tonightLatestBedClock} 入睡。`}
        </p>

        {tradeoffMode && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="np-subcard space-y-1.5 p-3">
              <div className="flex items-center justify-between text-[12px]">
                <strong className="text-[#161615]">选项 A · 瑞幸生椰拿铁 (95mg)</strong>
                <span className="font-bold text-[#FF4D00] tabular-nums">
                  折损深睡 {previewOutput.immediateDecision.canTakeStimulantNow.sleepImpactPct}%
                </span>
              </div>
              <p className="text-[11px] text-[#6E6C66]">
                {previewOutput.immediateDecision.canTakeStimulantNow.reason}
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
                  setAppliedNotice('已记入 15:30 瑞幸生椰拿铁，请查看今晚深睡影响');
                }}
                className="np-press rounded-xl bg-[#161615] px-3 py-1.5 text-[11px] font-semibold text-[#FAF9F6]"
              >
                15:30 记一杯生椰拿铁
              </button>
            </div>

            <div className="np-subcard space-y-1.5 border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.07] p-3">
              <div className="flex items-center justify-between text-[12px]">
                <strong className="text-[#161615]">选项 B · 20 分钟科学小睡</strong>
                <span className="font-bold text-[#1F7A5C]">零咖啡因代价</span>
              </div>
              <p className="text-[11px] text-[#4F4E49]">
                {previewOutput.immediateDecision.canNapNow.reason}
              </p>
              <button
                type="button"
                onClick={() => {
                  store.addNap(15.5, 20, '午后 20m 科学泄压');
                  setAppliedNotice('已插入 15:30 · 20m 浅睡泄压补丁');
                }}
                className="np-press rounded-xl bg-[#1F7A5C] px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                插入 15:30 · 20m 小睡补丁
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
            把排雷结果同步到我的日程
          </button>
          <button
            type="button"
            onClick={() => void handleCopyBriefing()}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/85 px-3.5 py-2 text-[11.5px] font-semibold text-[#161615]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#1F7A5C]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制简报' : '一键复制 AI 生理约束简报'}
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
            <span>排雷与锚点清单 ({previewOutput.optimizedPlacements.length})</span>
            <span className="text-[11px] text-[#6E6C66]">
              错配风险 {previewOutput.mismatchAlerts.length} 项
            </span>
          </div>
          {previewOutput.optimizedPlacements.map((pl) => {
            const isRisk = pl.fitStatus === 'mismatch_risk';
            return (
              <div
                key={pl.taskId}
                className="np-subcard flex items-center justify-between gap-2 px-3 py-2 text-[11.5px]"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#161615]">
                    {pl.is_fixed ? '🔒 ' : '⚡ '}
                    {pl.title}
                  </div>
                  <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                    建议 {formatDayClock(pl.start_hour)}–{formatClock(pl.end_hour)} · 负荷 L{pl.cognitive_load}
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
                  算力 {pl.avgAlertness}%
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
