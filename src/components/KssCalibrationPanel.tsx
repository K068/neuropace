import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Gauge,
  Moon,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useState } from 'react';
import { EVENT_FEEL_OPTIONS, getPersonalProfile } from '../core/personalMemory';
import type { BlindSpotAlert, PvtSummary } from '../core/pvt';
import { formatSimTime } from '../core/simulator';
import type {
  ChronotypeParams,
  EventFeelTag,
  ParameterUncertainty,
  PredictionFeedbackRecord,
  SelfSleepLogInput,
  SelfSleepWakeFeel,
  SubjectiveDrainFeedback,
} from '../core/types';
import { CalibrationConvergenceViz } from '../viz/CalibrationConvergenceViz';
import { MiniPvtWidget } from './MiniPvtWidget';

interface KssCalibrationPanelProps {
  probeTime: number;
  predictedKssAtProbe: number;
  params: ChronotypeParams;
  uncertainty: ParameterUncertainty;
  lastPvtResult?: { summary: PvtSummary; blindSpot: BlindSpotAlert } | null;
  latestFeedback?: PredictionFeedbackRecord | null;
  onChangeProbeTime: (time: number) => void;
  onSubmitRichFeel: (
    time: number,
    kssScore: number,
    drainFeedback: SubjectiveDrainFeedback,
    eventTag: EventFeelTag
  ) => void;
  onSubmitSelfSleep: (input: SelfSleepLogInput) => void;
  onSubmitPvt: (time: number, rtMsList: number[]) => void;
}

const NATURAL_FEEL_CARDS: Array<{
  score: number;
  title: string;
  desc: string;
  style: string;
}> = [
  {
    score: 2,
    title: '神清气爽',
    desc: '脑力通透',
    style: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  },
  {
    score: 4,
    title: '较清醒',
    desc: '可稳态输出',
    style: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200',
  },
  {
    score: 5,
    title: '一般中性',
    desc: '不困不亢奋',
    style: 'border-slate-600 bg-slate-800/75 text-slate-200',
  },
  {
    score: 7,
    title: '明显犯困',
    desc: '眼皮发沉走神',
    style: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
  },
  {
    score: 9,
    title: '快撑不住',
    desc: '急需止损休息',
    style: 'border-rose-500/50 bg-rose-500/20 text-rose-200',
  },
];

const KSS_FINE_LABELS: Array<{ score: number; short: string; color: string }> = [
  { score: 1, short: '极醒', color: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' },
  { score: 2, short: '很醒', color: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' },
  { score: 3, short: '清醒', color: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200' },
  { score: 4, short: '较醒', color: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200' },
  { score: 5, short: '中性', color: 'border-slate-600 bg-slate-800/70 text-slate-200' },
  { score: 6, short: '微困', color: 'border-amber-500/35 bg-amber-500/10 text-amber-200' },
  { score: 7, short: '明困', color: 'border-amber-500/45 bg-amber-500/15 text-amber-200' },
  { score: 8, short: '很困', color: 'border-rose-500/40 bg-rose-500/15 text-rose-200' },
  { score: 9, short: '极困', color: 'border-rose-500/55 bg-rose-500/25 text-rose-200' },
];

const QUICK_PROBES = [
  { label: '晨起 09:00', time: 9.0 },
  { label: '午后 14:00', time: 14.0 },
  { label: '深夜 24:00', time: 24.0 },
  { label: '凌晨 03:30', time: 27.5 },
];

const WAKE_FEEL_OPTIONS: Array<{ val: SelfSleepWakeFeel; label: string }> = [
  { val: 'refreshed', label: '神清气爽' },
  { val: 'normal', label: '正常' },
  { val: 'groggy', label: '赖床发沉' },
  { val: 'exhausted', label: '像没睡过' },
];

function formatHourSlider(rawHour: number): string {
  const norm = ((rawHour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function KssCalibrationPanel({
  probeTime,
  predictedKssAtProbe,
  params,
  uncertainty,
  lastPvtResult,
  latestFeedback,
  onChangeProbeTime,
  onSubmitRichFeel,
  onSubmitSelfSleep,
  onSubmitPvt,
}: KssCalibrationPanelProps) {
  const [drainFeedback, setDrainFeedback] =
    useState<SubjectiveDrainFeedback>('normal');
  const [selectedTag, setSelectedTag] = useState<EventFeelTag>('none');
  const [showFineKss, setShowFineKss] = useState(false);

  // Zero-watch 5s morning sleep log state
  const [bedRaw, setBedRaw] = useState<number>(24.5); // 00:30
  const [wakeHour, setWakeHour] = useState<number>(7.5); // 07:30
  const [wakeFeel, setWakeFeel] = useState<SelfSleepWakeFeel>('normal');
  const [nightAwakenings, setNightAwakenings] = useState<0 | 1 | 2>(0);
  const [sleepSavedMsg, setSleepSavedMsg] = useState<string | null>(null);

  const profile = getPersonalProfile(params);

  const handleSaveSleepLog = () => {
    const bedHour = ((bedRaw % 24) + 24) % 24;
    onSubmitSelfSleep({
      bedHour,
      wakeHour,
      wakeFeel,
      nightAwakenings,
    });
    setSleepSavedMsg(
      `已写入零手表作息记忆 (${formatHourSlider(bedHour)} → ${formatHourSlider(wakeHour)})，节律相位与恢复曲线已矫正`
    );
    setTimeout(() => setSleepSavedMsg(null), 4000);
  };

  return (
    <div className="space-y-3">
      {/* Zero-Watch Positioning Header */}
      <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-950/35 to-purple-950/25 px-3 py-2 text-[11px] text-cyan-100">
        <div className="font-bold">无手表纯体感闭环 · 每次反馈都让产品更认识你</div>
        <div className="mt-0.5 text-[10px] text-slate-300">
          {Math.abs(profile.subjectiveBiasKss) >= 0.2
            ? `产品已记住你的主观偏移 (${profile.subjectiveBiasKss > 0 ? '+' : ''}${profile.subjectiveBiasKss.toFixed(2)} KSS)，提交体感时会自动补偿校正。`
            : '提交主观困倦 + 事件触发体感 + 晨起作息，即可替代手环驱动 5×5 EKF 收敛。'}
        </div>
      </div>

      {/* Probe Time Picker */}
      <div className="rounded-xl border border-purple-500/25 bg-slate-950/65 p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-purple-200">1. 此刻或回溯时刻</span>
          <span className="font-mono text-cyan-300 tabular-nums">
            {formatSimTime(probeTime)} · 预估 KSS {predictedKssAtProbe.toFixed(1)}
          </span>
        </div>

        <input
          type="range"
          min={1}
          max={70}
          step={0.5}
          value={probeTime}
          onChange={(e) => onChangeProbeTime(Number(e.target.value))}
          className="mb-2 w-full accent-purple-400 cursor-pointer"
        />

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROBES.map((qp) => (
            <button
              key={qp.time}
              type="button"
              onClick={() => onChangeProbeTime(qp.time)}
              className={`rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
                Math.abs(probeTime - qp.time) < 0.3
                  ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {qp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rich Subjective Feedback: Drain + Event Trigger + 5-level Feel */}
      <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3">
        {/* Drain Feeling */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1 font-semibold text-cyan-200">
              <Gauge className="h-3.5 w-3.5 text-cyan-400" />
              近期耗能体感（调整 κ_drain={params.drainRate.toFixed(2)}）
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
            {[
              { val: 'lighter' as const, label: '比预想轻松' },
              { val: 'normal' as const, label: '符合预期' },
              { val: 'heavier' as const, label: '比预想更耗神' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setDrainFeedback(opt.val)}
                className={`rounded-lg border py-1 text-center transition cursor-pointer ${
                  drainFeedback === opt.val
                    ? 'border-cyan-400 bg-cyan-500/20 font-semibold text-cyan-100'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Event Feel Tag */}
        <div>
          <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-amber-200">
            <Tag className="h-3.5 w-3.5 text-amber-400" />
            刚发生了什么体感触发？（可选，用于记忆你的敏感权重）
          </div>
          <div className="flex flex-wrap gap-1">
            {EVENT_FEEL_OPTIONS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={item.shortHint}
                onClick={() => setSelectedTag(item.tag)}
                className={`rounded-md border px-2 py-0.5 text-[10px] transition cursor-pointer ${
                  selectedTag === item.tag
                    ? 'border-amber-400 bg-amber-500/20 font-semibold text-amber-100'
                    : 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 5-level Quick Natural Feel */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 text-xs font-bold text-white">
              <Brain className="h-3.5 w-3.5 text-purple-400" />
              点一下此刻真实体感（自动纠偏 + 拟合）
            </span>
            <button
              type="button"
              onClick={() => setShowFineKss((v) => !v)}
              className="inline-flex items-center gap-0.5 text-[10px] text-cyan-300 hover:underline cursor-pointer"
            >
              {showFineKss ? '收起9级' : '1-9精细'}
              {showFineKss ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {NATURAL_FEEL_CARDS.map((card) => (
              <button
                key={card.score}
                type="button"
                onClick={() =>
                  onSubmitRichFeel(probeTime, card.score, drainFeedback, selectedTag)
                }
                className={`flex flex-col items-center rounded-lg border px-1 py-1.5 text-center transition hover:brightness-125 active:scale-95 cursor-pointer ${card.style}`}
              >
                <span className="text-[10.5px] font-bold leading-tight">{card.title}</span>
                <span className="mt-0.5 text-[9px] opacity-80">{card.desc}</span>
              </button>
            ))}
          </div>

          {showFineKss && (
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {KSS_FINE_LABELS.map((item) => (
                <button
                  key={item.score}
                  type="button"
                  onClick={() =>
                    onSubmitRichFeel(probeTime, item.score, drainFeedback, selectedTag)
                  }
                  className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] transition hover:brightness-125 cursor-pointer ${item.color}`}
                >
                  <span className="font-bold tabular-nums">{item.score}</span>
                  <span className="opacity-90">{item.short}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Zero-Watch 5s Morning Self-Sleep Log */}
      <div className="rounded-xl border border-indigo-500/30 bg-slate-950/75 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-200">
            <Moon className="h-3.5 w-3.5 text-indigo-400" />
            2. 零手表 5 秒晨起作息自报
          </span>
          <span className="text-[10px] text-slate-400">无需手环校准 ψ 与 τ_d</span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10.5px]">
          <div>
            <div className="mb-0.5 flex justify-between text-slate-300 tabular-nums">
              <span>昨晚约睡</span>
              <span className="font-mono text-indigo-300">{formatHourSlider(bedRaw)}</span>
            </div>
            <input
              type="range"
              min={21}
              max={28}
              step={0.5}
              value={bedRaw}
              onChange={(e) => setBedRaw(Number(e.target.value))}
              className="w-full accent-indigo-400 cursor-pointer"
            />
          </div>
          <div>
            <div className="mb-0.5 flex justify-between text-slate-300 tabular-nums">
              <span>今早醒来</span>
              <span className="font-mono text-cyan-300">{formatHourSlider(wakeHour)}</span>
            </div>
            <input
              type="range"
              min={5}
              max={12}
              step={0.5}
              value={wakeHour}
              onChange={(e) => setWakeHour(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1 text-[10px]">
          {WAKE_FEEL_OPTIONS.map((wf) => (
            <button
              key={wf.val}
              type="button"
              onClick={() => setWakeFeel(wf.val)}
              className={`rounded-md border py-1 text-center transition cursor-pointer ${
                wakeFeel === wf.val
                  ? 'border-indigo-400 bg-indigo-500/25 font-semibold text-indigo-100'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {wf.label}
            </button>
          ))}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px]">
          <div className="flex items-center gap-1 text-slate-400">
            <span>夜醒:</span>
            {([0, 1, 2] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setNightAwakenings(cnt)}
                className={`rounded border px-2 py-0.5 cursor-pointer ${
                  nightAwakenings === cnt
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                {cnt === 2 ? '2次+' : `${cnt}次`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveSleepLog}
            className="rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-3 py-1 text-[11px] font-semibold text-indigo-100 transition hover:bg-indigo-500/35 cursor-pointer"
          >
            写入今日作息记忆
          </button>
        </div>

        {sleepSavedMsg && (
          <div className="mt-2 rounded-md border border-emerald-500/35 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-200">
            {sleepSavedMsg}
          </div>
        )}
      </div>

      {/* 15s Screen Mini-PVT Anchor */}
      <div>
        <MiniPvtWidget
          probeTime={probeTime}
          lastResult={lastPvtResult}
          onSubmitPvt={onSubmitPvt}
        />
        <p className="mt-1 px-1 text-[10px] text-slate-400">
          无需手表，屏幕 15 秒反应时微测即可反推你的主观偏差 b_subj（目前 {profile.subjectiveBiasKss > 0 ? '+' : ''}
          {profile.subjectiveBiasKss.toFixed(2)} 级）。
        </p>
      </div>

      {/* Convergence Trajectory */}
      <div className="rounded-xl border border-cyan-500/25 bg-slate-950/75 p-3">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 font-semibold text-cyan-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            95% 预测置信区间收敛轨迹
          </span>
          <span className="text-[10px] text-emerald-300 tabular-nums">
            体感 {uncertainty.kssCheckIns.length} · PVT {uncertainty.pvtCheckIns?.length ?? 0}
          </span>
        </div>
        <CalibrationConvergenceViz history={uncertainty.uncertaintyHistory} />
      </div>

      {latestFeedback && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-2.5 text-[10.5px] text-emerald-200">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <div className="space-y-0.5 tabular-nums">
            <div className="font-semibold">
              {latestFeedback.timeLabel} · 预测 {latestFeedback.predictedAlertness}% vs 体感{' '}
              {latestFeedback.observedAlertness}% (误差 {latestFeedback.absError}%)
            </div>
            <div className="text-[10px] opacity-90">{latestFeedback.learnedNote}</div>
          </div>
        </div>
      )}
    </div>
  );
}
