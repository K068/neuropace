import { Activity, AlertTriangle, CheckCircle2, Sparkles, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type BehavioralAnchorKind,
  type BehavioralCalibrationOutput,
  type BlindSpotAlert,
  PVT_PRESET_ALERT,
  PVT_PRESET_BLINDSPOT,
  type PvtSummary,
  detectFatigueBlindSpot,
  evaluatePvtTrials,
} from '../../../core';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';

const SUBJ_LEVELS = [
  { label: '很清醒', kss: 2.0 },
  { label: '状态稳', kss: 3.5 },
  { label: '有点累', kss: 5.0 },
  { label: '比较困', kss: 6.8 },
  { label: '非常困', kss: 8.5 },
];

const RECENT_SITUATIONS: Array<{
  kind: BehavioralAnchorKind;
  question: string;
  hint: string;
}> = [
  {
    kind: 'sleep_onset_over_30m',
    question: '昨晚躺下超过半小时没睡着',
    hint: '用来判断你是作息偏晚，还是喝了咖啡/茶影响入睡',
  },
  {
    kind: 'afternoon_focus_crash',
    question: '下午曾有一阵突然很困、走神',
    hint: '用来检查是不是最近缺觉，之后会避开这时段排难事',
  },
  {
    kind: 'nap_groggy_over_20m',
    question: '小睡醒来头昏沉沉超过 20 分钟',
    hint: '之后会只建议 15～20 分钟短睡，避免越睡越困',
  },
  {
    kind: 'nap_refreshed',
    question: '午休小睡一会后明显精神了',
    hint: '说明短睡对你很管用，疲惫时会更推荐小睡',
  },
];

type TrialPhase = 'idle' | 'waiting' | 'ready' | 'false_start' | 'done';

interface CommitState {
  beforeBand: number;
  afterBand: number;
  beforeMaturity: number;
  afterMaturity: number;
  pvtSummary: PvtSummary;
  blindSpot: BlindSpotAlert;
  anchorResult: BehavioralCalibrationOutput | null;
}

interface PvtLabScreenProps {
  store: NeuroPaceStore;
}

export function PvtLabScreen({ store }: PvtLabScreenProps) {
  const { input } = store;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [subjectiveKss, setSubjectiveKss] = useState(3.5);
  const [selectedSituation, setSelectedSituation] = useState<BehavioralAnchorKind | null>(null);

  // 5 次反应力测试（含严格的防预判误判逻辑）
  const [trialPhase, setTrialPhase] = useState<TrialPhase>('idle');
  const [rtList, setRtList] = useState<number[]>([]);
  const [falseStarts, setFalseStarts] = useState(0);
  const [falseStartMsg, setFalseStartMsg] = useState('');
  const stimTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [commitResult, setCommitResult] = useState<CommitState | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const scheduleNextStimulus = (doneCount: number) => {
    if (doneCount >= 5) {
      setTrialPhase('done');
      return;
    }
    setTrialPhase('waiting');
    // 1.8s–4.5s 随机等待，减少卡节奏预判
    const delayMs = 1800 + Math.round(Math.random() * 2700);
    timerRef.current = setTimeout(() => {
      stimTimeRef.current = performance.now();
      setTrialPhase('ready');
    }, delayMs);
  };

  const handleStartPvt = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    setRtList([]);
    setFalseStarts(0);
    setFalseStartMsg('');
    setCommitResult(null);
    scheduleNextStimulus(0);
  };

  const triggerFalseStart = (reason: string) => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    setFalseStarts((prev) => prev + 1);
    setFalseStartMsg(reason);
    setTrialPhase('false_start');
    timerRef.current = setTimeout(() => {
      setFalseStartMsg('');
      scheduleNextStimulus(rtList.length);
    }, 1100);
  };

  const handlePadTap = () => {
    if (trialPhase === 'idle') {
      handleStartPvt();
      return;
    }
    if (trialPhase === 'false_start' || trialPhase === 'done') {
      return;
    }
    if (trialPhase === 'waiting') {
      triggerFalseStart('误判！还没变橙红色就点了（不算成绩，1 秒后重测这一轮）');
      return;
    }
    if (trialPhase === 'ready') {
      const rt = Math.round(performance.now() - stimTimeRef.current);
      // 人类视觉反应不可能低于 120 毫秒，视为盲点/预判
      if (rt < 120) {
        triggerFalseStart('误判！疑似提前预判（反应不足 120 毫秒），本轮不算数');
        return;
      }
      const next = [...rtList, Math.max(120, Math.min(1400, rt))];
      setRtList(next);
      scheduleNextStimulus(next.length);
    }
  };

  const effectiveTrials = rtList.length > 0 ? rtList : PVT_PRESET_BLINDSPOT;
  const pvtSummary = useMemo(() => evaluatePvtTrials(effectiveTrials), [effectiveTrials]);
  const blindSpot = useMemo(
    () => detectFatigueBlindSpot(subjectiveKss, pvtSummary.equivalentKss),
    [subjectiveKss, pvtSummary.equivalentKss]
  );

  const handleCommit = () => {
    const res = store.recordPvtCalibration(effectiveTrials, subjectiveKss, selectedSituation);
    setCommitResult(res);
  };

  const selectedLevelLabel =
    SUBJ_LEVELS.find((lv) => Math.abs(subjectiveKss - lv.kss) < 0.2)?.label ?? '中等';
  const selectedSituationItem = RECENT_SITUATIONS.find((s) => s.kind === selectedSituation);

  const plainResultExplanation = useMemo(() => {
    if (blindSpot.isBlindSpot) {
      return `你自己感觉「${selectedLevelLabel}」，但 5 次点击平均反应需要 ${pvtSummary.meanRtMs} 毫秒（正常清醒一般在 250 毫秒左右），说明身体已经比感觉更疲劳了。建议今晚早点休息，暂时别安排特别费脑的事。`;
    }
    return `你自己感觉「${selectedLevelLabel}」，实测平均反应 ${pvtSummary.meanRtMs} 毫秒，主观感受和身体真实反应速度基本一致。`;
  }, [blindSpot.isBlindSpot, selectedLevelLabel, pvtSummary.meanRtMs]);

  return (
    <div className="space-y-3.5 p-3.5">
      <section className="np-glass-card space-y-3 p-4">
        <div>
          <span className="text-[11px] font-bold text-[#FF4D00]">15 秒反应力测试</span>
          <h3 className="mt-0.5 text-[14.5px] font-bold text-[#161615]">
            测测你是不是“以为自己不困，其实已经累了”
          </h3>
        </div>

        {/* 3 步切换标签 */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 1 as const, label: '1. 选当前感觉' },
            { id: 2 as const, label: '2. 15 秒测反应' },
            { id: 3 as const, label: '3. 查看结果' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`np-press rounded-xl py-2 text-[11px] font-bold ${
                step === s.id
                  ? 'bg-[#161615] text-[#FAF9F6]'
                  : 'bg-white/75 text-[#6E6C66]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      {step === 1 && (
        <section className="np-glass-card space-y-3.5 p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-[12.5px]">
              <strong className="text-[#161615]">现在感觉有多困？</strong>
              <span className="text-[11.5px] font-bold text-[#254EDB]">
                当前选择：{selectedLevelLabel}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {SUBJ_LEVELS.map((lv) => (
                <button
                  key={lv.label}
                  type="button"
                  onClick={() => setSubjectiveKss(lv.kss)}
                  className={`np-press rounded-xl border py-2 text-[11px] font-semibold ${
                    Math.abs(subjectiveKss - lv.kss) < 0.2
                      ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                      : 'border-black/[0.08] bg-white/80 text-[#4F4E49]'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[12px] font-bold text-[#161615]">
              最近有这些情况吗？（可选，点选后会在测试结束时一并记录）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {RECENT_SITUATIONS.map((item) => {
                const active = selectedSituation === item.kind;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedSituation(active ? null : item.kind)}
                    className={`np-press np-subcard flex items-start justify-between gap-2 p-3 text-left transition-all ${
                      active
                        ? 'border-2 border-[#254EDB] bg-[#EEF2FF]'
                        : 'border border-black/[0.08] hover:border-[#254EDB]/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-[12px] font-bold ${
                          active ? 'text-[#254EDB]' : 'text-[#161615]'
                        }`}
                      >
                        {item.question}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[#6E6C66]">{item.hint}</div>
                    </div>
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        active ? 'text-[#254EDB]' : 'text-black/15'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {selectedSituationItem && (
              <div className="np-pop-in mt-2.5 rounded-xl bg-[#254EDB]/10 px-3 py-2 text-[11.5px] font-semibold text-[#254EDB]">
                已选中「{selectedSituationItem.question}」，点击下方按钮测完反应后，系统会一起帮你调整作息建议。
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setStep(2)}
            className="np-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF4D00] py-2.5 text-[12.5px] font-bold text-white"
          >
            <Zap className="h-4 w-4" />
            下一步：开始 15 秒反应测试
          </button>
        </section>
      )}

      {step === 2 && (
        <section className="np-glass-card space-y-3 p-4">
          <div className="rounded-xl bg-black/[0.04] px-3 py-2 text-[11.5px] text-[#52504A]">
            规则：等待黑色方块随机变成<strong className="text-[#FF4D00]">橙红色</strong>后再点击。若还没变色就提前点，将直接判定为<strong>误判</strong>并重测该轮。
          </div>

          <button
            type="button"
            onClick={handlePadTap}
            className={`np-press flex h-[184px] w-full flex-col items-center justify-center rounded-2xl border-2 px-4 text-center transition select-none ${
              trialPhase === 'ready'
                ? 'border-[#FF4D00] bg-[#FF4D00] text-white'
                : trialPhase === 'false_start'
                  ? 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]'
                  : trialPhase === 'waiting'
                    ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                    : trialPhase === 'done'
                      ? 'border-[#1F7A5C] bg-[#1F7A5C]/12 text-[#161615]'
                      : 'border-black/[0.1] bg-white/85 text-[#161615]'
            }`}
          >
            {trialPhase === 'idle' && (
              <>
                <Activity className="mb-1.5 h-6 w-6 text-[#254EDB]" />
                <div className="text-[14px] font-bold">点击开始 5 次反应速度测试</div>
                <div className="mt-1 text-[11px] text-[#6E6C66]">
                  1.8 到 4.5 秒内随时变橙红色，变色前千万别抢点
                </div>
              </>
            )}
            {trialPhase === 'waiting' && (
              <>
                <div className="text-[11.5px] text-[#A8A59B] tabular-nums">
                  第 {rtList.length + 1} / 5 次 · 等候变色
                </div>
                <div className="mt-1 text-[16px] font-bold">盯着屏幕 · 变色马上点</div>
              </>
            )}
            {trialPhase === 'false_start' && (
              <>
                <AlertTriangle className="mb-1.5 h-6 w-6 text-[#DC2626]" />
                <div className="text-[15px] font-bold">提前点击，算作误判！</div>
                <div className="mt-1 text-[11.5px] font-medium">{falseStartMsg}</div>
              </>
            )}
            {trialPhase === 'ready' && (
              <>
                <div className="text-[13px] font-bold">就是现在！</div>
                <div className="mt-1 text-[22px] font-bold">快点击！</div>
              </>
            )}
            {trialPhase === 'done' && (
              <>
                <CheckCircle2 className="mb-1 h-6 w-6 text-[#1F7A5C]" />
                <div className="text-[14px] font-bold">
                  测试完成 · 平均反应 {pvtSummary.meanRtMs} 毫秒
                  {pvtSummary.lapses > 0 ? `（反应较慢 ${pvtSummary.lapses} 次）` : ''}
                </div>
                {falseStarts > 0 && (
                  <div className="mt-1 text-[11px] font-medium text-[#B45309]">
                    其中提前抢点误判 {falseStarts} 次（已自动剔除）
                  </div>
                )}
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            {[0, 1, 2, 3, 4].map((idx) => {
              const val = rtList[idx];
              const isLapse = val !== undefined && val > 500;
              return (
                <span
                  key={idx}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                    val === undefined
                      ? 'bg-black/[0.05] text-[#8C8980]'
                      : isLapse
                        ? 'bg-[#FF4D00]/15 text-[#FF4D00]'
                        : 'bg-[#254EDB]/12 text-[#254EDB]'
                  }`}
                >
                  {val !== undefined ? `${val} 毫秒` : `第 ${idx + 1} 次 --`}
                </span>
              );
            })}
            {falseStarts > 0 && (
              <span className="rounded-xl bg-[#DC2626]/12 px-2.5 py-1 text-[11px] font-bold text-[#DC2626] tabular-nums">
                误判 {falseStarts} 次
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {trialPhase === 'done' && (
                <button
                  type="button"
                  onClick={handleStartPvt}
                  className="np-press rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#161615]"
                >
                  再测一次
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (timerRef.current !== null) clearTimeout(timerRef.current);
                  setFalseStarts(0);
                  setRtList(PVT_PRESET_BLINDSPOT);
                  setTrialPhase('done');
                  setStep(3);
                }}
                className="np-press inline-flex items-center gap-1 rounded-xl bg-[#FF4D00]/12 px-3 py-1.5 text-[11px] font-bold text-[#FF4D00]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                体验：嘴上不困但反应变慢
              </button>
              <button
                type="button"
                onClick={() => {
                  if (timerRef.current !== null) clearTimeout(timerRef.current);
                  setFalseStarts(0);
                  setRtList(PVT_PRESET_ALERT);
                  setTrialPhase('done');
                  setStep(3);
                }}
                className="np-press rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#585650]"
              >
                体验：精力充沛状态
              </button>
            </div>

            <button
              type="button"
              disabled={rtList.length === 0}
              onClick={() => setStep(3)}
              className="np-press rounded-xl bg-[#161615] px-4 py-2 text-[11.5px] font-bold text-[#FAF9F6] disabled:opacity-45"
            >
              查看测试结果
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="np-glass-card space-y-3.5 p-4">
          <div
            className={`rounded-2xl border p-3.5 ${
              blindSpot.isBlindSpot
                ? 'border-[#FF4D00]/40 bg-[#FF4D00]/[0.08]'
                : 'border-[#1F7A5C]/35 bg-[#1F7A5C]/[0.08]'
            }`}
          >
            <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#161615]">
              {blindSpot.isBlindSpot ? (
                <AlertTriangle className="h-4 w-4 text-[#FF4D00]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[#1F7A5C]" />
              )}
              <span>
                {blindSpot.isBlindSpot
                  ? '发现隐性疲劳：身体比你感觉的更累'
                  : '感觉与状态一致，大脑反应正常'}
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#4F4E49]">
              {plainResultExplanation}
            </p>
            {falseStarts > 0 && (
              <p className="mt-1 text-[11px] font-medium text-[#B45309]">
                本次测试出现 {falseStarts} 次提前抢点（误判），已自动剔除预判记录，仅按真实反应速度计算。
              </p>
            )}
            {selectedSituationItem && (
              <p className="mt-1 text-[11px] font-medium text-[#254EDB]">
                已关联情况：「{selectedSituationItem.question}」
              </p>
            )}

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="np-subcard p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6E6C66]">自己觉得有多清醒</span>
                  <strong className="tabular-nums">{selectedLevelLabel}</strong>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#254EDB]"
                    style={{ width: `${Math.max(12, ((9.2 - blindSpot.subjectiveKss) / 8.2) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="np-subcard p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6E6C66]">实测反应精力</span>
                  <strong
                    className="tabular-nums"
                    style={{ color: blindSpot.isBlindSpot ? '#FF4D00' : '#1F7A5C' }}
                  >
                    {pvtSummary.objectiveAlertnessPct}% ({pvtSummary.meanRtMs} 毫秒)
                  </strong>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pvtSummary.objectiveAlertnessPct}%`,
                      backgroundColor: blindSpot.isBlindSpot ? '#FF4D00' : '#1F7A5C',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="np-subcard space-y-2 p-3.5">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-[#6E6C66]">预测准确度更新</span>
              <span className="font-bold text-[#254EDB] tabular-nums">
                {commitResult
                  ? `误差范围从约 ${commitResult.beforeBand}% 缩小到约 ${commitResult.afterBand}%`
                  : `当前了解程度 ${input.memoryStore.maturityScore.toFixed(0)}%`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
              <div
                className="h-full rounded-full bg-[#254EDB] transition-all duration-700"
                style={{
                  width: `${commitResult ? commitResult.afterMaturity : input.memoryStore.maturityScore}%`,
                }}
              />
            </div>
            {commitResult && (
              <div className="text-[11.5px] font-semibold text-[#1F7A5C]">
                已记住这次测试结果（了解程度从 {commitResult.beforeMaturity.toFixed(0)}% 提升到{' '}
                {commitResult.afterMaturity.toFixed(0)}%
                {commitResult.anchorResult ? ` · ${sanitizeUiText(commitResult.anchorResult.deltaSummary)}` : ''}）
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCommit}
            className="np-press w-full rounded-xl bg-[#254EDB] py-2.5 text-[12.5px] font-bold text-white"
          >
            {commitResult ? '再次保存测试结果' : '保存结果，让精力预测更准'}
          </button>
        </section>
      )}
    </div>
  );
}
