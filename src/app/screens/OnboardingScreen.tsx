import {
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  BedDouble,
  Check,
  CheckCircle2,
  Clock3,
  Coffee,
  GlassWater,
  Moon,
  Shuffle,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HardwareFader } from '../../prototype/HardwareFader';
import { AmbientOrbs } from '../components/shared/AmbientOrbs';
import {
  BUSY_SLEEP_PRESETS,
  DEFAULT_BUSY_SLEEP,
  FIT_TARGET_PCT,
  ONBOARDING_QUESTION_BANK,
  type OnboardingAnswers,
  type OnboardingOptionIconKey,
  type OnboardingQuestionId,
  buildOnboardingPayload,
  computeSleepDuration,
  evaluateOnboardingState,
} from '../onboarding/adaptiveQuestionnaire';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { formatClock } from '../utils/timeFormat';

interface OnboardingScreenProps {
  store: NeuroPaceStore;
  isMobileViewport: boolean;
}

type OnboardingStage = 'welcome' | 'questions' | 'summary';

function renderOptionIcon(iconKey: OnboardingOptionIconKey, active: boolean) {
  const cls = `h-4 w-4 ${active ? 'text-[#254EDB]' : 'text-[#52504A]'}`;
  switch (iconKey) {
    case 'sunrise':
      return <Sunrise className={cls} />;
    case 'sun':
      return <Sun className={cls} />;
    case 'sunset':
      return <Sunset className={cls} />;
    case 'moon':
      return <Moon className={cls} />;
    case 'coffee':
      return <Coffee className={cls} />;
    case 'cup_water':
      return <GlassWater className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'battery_full':
      return <BatteryCharging className={cls} />;
    case 'battery_mid':
      return <BatteryMedium className={cls} />;
    case 'battery_low':
      return <BatteryLow className={cls} />;
    case 'bed':
      return <BedDouble className={cls} />;
    case 'shuffle':
      return <Shuffle className={cls} />;
    case 'clock':
    default:
      return <Clock3 className={cls} />;
  }
}

function getAnswerForQuestion(
  answers: OnboardingAnswers,
  qId: OnboardingQuestionId
): string | undefined {
  switch (qId) {
    case 'free_day_shift':
      return answers.freeDayShift;
    case 'peak_window':
      return answers.peakWindow;
    case 'drink_habit':
      return answers.drinkHabit;
    case 'drink_sleep_impact':
      return answers.drinkSleepImpact;
    case 'afternoon_energy':
      return answers.afternoonEnergy;
    case 'wake_feeling':
      return answers.wakeFeeling;
    case 'night_alertness':
      return answers.nightAlertness;
    case 'nap_habit':
      return answers.napHabit;
    default:
      return undefined;
  }
}

function withQuestionAnswer(
  prev: OnboardingAnswers,
  qId: OnboardingQuestionId,
  value: string
): OnboardingAnswers {
  const next: OnboardingAnswers = { ...prev };
  switch (qId) {
    case 'free_day_shift':
      next.freeDayShift = value as OnboardingAnswers['freeDayShift'];
      break;
    case 'peak_window':
      next.peakWindow = value as OnboardingAnswers['peakWindow'];
      break;
    case 'drink_habit':
      next.drinkHabit = value as OnboardingAnswers['drinkHabit'];
      if (value === 'none') {
        delete next.drinkSleepImpact;
      }
      break;
    case 'drink_sleep_impact':
      next.drinkSleepImpact = value as OnboardingAnswers['drinkSleepImpact'];
      break;
    case 'afternoon_energy':
      next.afternoonEnergy = value as OnboardingAnswers['afternoonEnergy'];
      break;
    case 'wake_feeling':
      next.wakeFeeling = value as OnboardingAnswers['wakeFeeling'];
      break;
    case 'night_alertness':
      next.nightAlertness = value as OnboardingAnswers['nightAlertness'];
      break;
    case 'nap_habit':
      next.napHabit = value as OnboardingAnswers['napHabit'];
      break;
    default:
      break;
  }
  return next;
}

function clearQuestionAnswer(
  prev: OnboardingAnswers,
  qId: OnboardingQuestionId
): OnboardingAnswers {
  const next: OnboardingAnswers = { ...prev };
  switch (qId) {
    case 'busy_sleep':
      delete next.busySleep;
      break;
    case 'free_day_shift':
      delete next.freeDayShift;
      break;
    case 'peak_window':
      delete next.peakWindow;
      break;
    case 'drink_habit':
      delete next.drinkHabit;
      delete next.drinkSleepImpact;
      break;
    case 'drink_sleep_impact':
      delete next.drinkSleepImpact;
      break;
    case 'afternoon_energy':
      delete next.afternoonEnergy;
      break;
    case 'wake_feeling':
      delete next.wakeFeeling;
      break;
    case 'night_alertness':
      delete next.nightAlertness;
      break;
    case 'nap_habit':
      delete next.napHabit;
      break;
  }
  return next;
}

export function OnboardingScreen({ store, isMobileViewport }: OnboardingScreenProps) {
  const [stage, setStage] = useState<OnboardingStage>('welcome');
  const [answers, setAnswers] = useState<OnboardingAnswers>({});
  const [history, setHistory] = useState<OnboardingQuestionId[]>([]);
  const [activeQuestionId, setActiveQuestionId] = useState<OnboardingQuestionId>('busy_sleep');
  const [direction, setDirection] = useState<'push' | 'pop'>('push');
  const [pendingChoice, setPendingChoice] = useState<string | null>(null);

  const [draftBedHour, setDraftBedHour] = useState<number>(DEFAULT_BUSY_SLEEP.bedHour);
  const [draftWakeHour, setDraftWakeHour] = useState<number>(DEFAULT_BUSY_SLEEP.wakeHour);

  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  const evaluation = useMemo(() => evaluateOnboardingState(answers), [answers]);

  const summaryPayload = useMemo(() => {
    if (stage !== 'summary') return null;
    return buildOnboardingPayload(
      answers,
      store.input.memoryStore.params,
      store.input.memoryStore.uncertainty
    );
  }, [stage, answers, store.input.memoryStore.params, store.input.memoryStore.uncertainty]);

  const currentQuestion = ONBOARDING_QUESTION_BANK[activeQuestionId];
  const stepIndex = history.length + 1;
  const draftDuration = computeSleepDuration(draftBedHour, draftWakeHour);

  const handleStart = () => {
    setDirection('push');
    setActiveQuestionId('busy_sleep');
    setHistory([]);
    setStage('questions');
  };

  const handleBack = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setPendingChoice(null);
    setDirection('pop');

    if (stage === 'summary') {
      setStage('questions');
      return;
    }

    if (history.length === 0) {
      setStage('welcome');
      return;
    }

    const prevId = history[history.length - 1];
    setAnswers((prev) => clearQuestionAnswer(prev, activeQuestionId));
    setHistory((prev) => prev.slice(0, -1));
    setActiveQuestionId(prevId);
  };

  const handleConfirmSleepRange = () => {
    const nextAnswers: OnboardingAnswers = {
      ...answers,
      busySleep: {
        bedHour: draftBedHour,
        wakeHour: draftWakeHour,
      },
    };
    const nextEval = evaluateOnboardingState(nextAnswers);
    setAnswers(nextAnswers);
    setDirection('push');

    if (nextEval.isReadyToFinish || !nextEval.nextQuestion) {
      setStage('summary');
    } else {
      setHistory((prev) => [...prev, 'busy_sleep']);
      setActiveQuestionId(nextEval.nextQuestion.id);
    }
  };

  const handleSelectOption = (value: string) => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    setPendingChoice(value);

    const qId = activeQuestionId;
    const nextAnswers = withQuestionAnswer(answers, qId, value);
    const nextEval = evaluateOnboardingState(nextAnswers);

    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      setAnswers(nextAnswers);
      setPendingChoice(null);
      setDirection('push');

      if (nextEval.isReadyToFinish || !nextEval.nextQuestion) {
        setStage('summary');
      } else {
        setHistory((prev) => (prev[prev.length - 1] === qId ? prev : [...prev, qId]));
        setActiveQuestionId(nextEval.nextQuestion.id);
      }
    }, 220);
  };

  const animClass = direction === 'push' ? 'screen-push-in' : 'screen-pop-in';
  const fitColor = evaluation.fitPct >= FIT_TARGET_PCT ? '#1F7A5C' : '#254EDB';

  return (
    <div className="np-ambient-bg relative h-full min-h-full w-full overflow-y-auto text-[#161615]">
      <AmbientOrbs />

      <div
        className={`relative z-10 mx-auto flex min-h-full flex-col ${
          isMobileViewport
            ? 'max-w-[440px] px-4 pt-[max(18px,env(safe-area-inset-top))] pb-[max(28px,env(safe-area-inset-bottom))]'
            : 'max-w-[540px] justify-center px-6 py-10'
        }`}
      >
        {/* 欢迎起始页 */}
        {stage === 'welcome' && (
          <div className="my-auto space-y-4 screen-push-in">
            <section className="np-glass-card np-pop-in p-6">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#161615] text-[12px] font-bold tracking-wider text-[#FAF9F6] shadow-xs">
                    NP
                  </div>
                  <div>
                    <div className="text-[13px] font-bold text-[#161615]">NeuroPace</div>
                    <div className="text-[11px] text-[#6E6C66]">个人精力与作息小助手</div>
                  </div>
                </div>
                <span className="rounded-full bg-[#254EDB]/10 px-2.5 py-1 text-[10.5px] font-semibold text-[#254EDB]">
                  初次见面
                </span>
              </div>

              <h1 className="text-[22px] leading-snug font-bold tracking-tight text-[#161615]">
                先花 1 分钟，让我认识一下你的日常作息
              </h1>
              <p className="mt-2.5 text-[13px] leading-relaxed text-[#52504A]">
                每个人精神最好的时段、作息弹性都不太一样。接下来我会问几个很日常的小问题，问题数量会随我对你的了解程度动态调整——只要拟合把握度达到{' '}
                <span className="font-semibold text-[#161615]">80% 以上</span> 就立刻停止。
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <span className="np-subcard px-3 py-1.5 text-[11.5px] font-medium text-[#52504A]">
                  通常仅需 4～6 题
                </span>
                <span className="np-subcard px-3 py-1.5 text-[11.5px] font-medium text-[#52504A]">
                  无任何专业术语
                </span>
                <span className="np-subcard px-3 py-1.5 text-[11.5px] font-medium text-[#52504A]">
                  适合所有年龄与生活节奏
                </span>
              </div>

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={handleStart}
                  className="np-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[#161615] px-4 py-3.5 text-[14px] font-semibold text-[#FAF9F6] shadow-sm hover:bg-[#2a2a28]"
                >
                  开始了解我的作息
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={store.skipOnboarding}
                  className="np-press w-full rounded-xl py-2 text-[12px] font-medium text-[#6E6C66] hover:bg-black/[0.04] hover:text-[#161615]"
                >
                  先跳过，直接进入界面看看
                </button>
              </div>
            </section>
          </div>
        )}

        {/* 动态作答阶段 */}
        {stage === 'questions' && (
          <div className="flex flex-1 flex-col gap-3.5">
            {/* 顶部导航栏 */}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleBack}
                className="np-press inline-flex items-center gap-1 rounded-full bg-white/60 px-3 py-1.5 text-[12px] font-medium text-[#161615] backdrop-blur-md border border-white/80"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {history.length === 0 ? '返回说明' : '上一题'}
              </button>

              <span className="rounded-full bg-white/60 px-3 py-1 text-[11px] font-semibold text-[#52504A] backdrop-blur-md border border-white/75 tabular-nums">
                第 {stepIndex} 题 · 动态适配
              </span>

              <button
                type="button"
                onClick={store.skipOnboarding}
                className="np-press rounded-full px-2.5 py-1.5 text-[12px] font-medium text-[#6E6C66] hover:bg-black/[0.05] hover:text-[#161615]"
              >
                跳过
              </button>
            </div>

            {/* 实时拟合进度卡片 */}
            <section className="np-subcard p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12px] font-semibold text-[#161615]">作息了解度</div>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span
                    className="text-[16px] font-bold transition-colors duration-300"
                    style={{ color: fitColor }}
                  >
                    {evaluation.fitPct}%
                  </span>
                  <span className="text-[10.5px] text-[#6E6C66]">/ 80% 即可完成</span>
                </div>
              </div>

              <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.min(100, evaluation.fitPct)}%`,
                    backgroundColor: fitColor,
                  }}
                />
                {/* 80% 达标标线 */}
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#161615]/35"
                  style={{ left: `${FIT_TARGET_PCT}%` }}
                />
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-[#6E6C66]">
                {evaluation.statusHint}
              </p>
            </section>

            {/* 问题主体卡片 */}
            <section
              key={currentQuestion.id}
              className={`np-glass-card p-5 ${animClass}`}
            >
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#254EDB]/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#254EDB]">
                <Sparkles className="h-3 w-3" />
                {currentQuestion.categoryTag}
              </div>

              <h2 className="text-[18px] leading-snug font-bold tracking-tight text-[#161615]">
                {currentQuestion.title}
              </h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[#6E6C66]">
                {currentQuestion.subtitle}
              </p>

              {/* Q1: 作息时间区间 */}
              {currentQuestion.kind === 'sleep_range' ? (
                <div className="mt-4 space-y-4">
                  <div>
                    <div className="mb-2 text-[11px] font-medium text-[#6E6C66]">
                      快捷选择常见作息（也可下方微调）
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {BUSY_SLEEP_PRESETS.map((preset) => {
                        const isMatch =
                          Math.abs(draftBedHour - preset.bedHour) < 0.05 &&
                          Math.abs(draftWakeHour - preset.wakeHour) < 0.05;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setDraftBedHour(preset.bedHour);
                              setDraftWakeHour(preset.wakeHour);
                            }}
                            className={`np-press rounded-xl border px-3 py-2 text-left ${
                              isMatch
                                ? 'border-[#254EDB] bg-[#254EDB]/10 text-[#254EDB]'
                                : 'border-black/[0.08] bg-white/55 text-[#161615] hover:bg-white/80'
                            }`}
                          >
                            <div className="text-[12px] font-semibold">{preset.label}</div>
                            <div className="text-[11px] opacity-80 tabular-nums">
                              {preset.timeText}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="np-subcard space-y-3.5 p-3.5">
                    <HardwareFader
                      label="平时大约几点睡"
                      value={draftBedHour}
                      min={19.5}
                      max={27.5}
                      step={0.5}
                      displayValue={formatClock(draftBedHour)}
                      bubbleText={formatClock(draftBedHour)}
                      activeColor="#254EDB"
                      tickCount={9}
                      majorEvery={4}
                      onChange={setDraftBedHour}
                    />
                    <HardwareFader
                      label="平时大约几点起"
                      value={draftWakeHour}
                      min={4.5}
                      max={12.0}
                      step={0.5}
                      displayValue={formatClock(draftWakeHour)}
                      bubbleText={formatClock(draftWakeHour)}
                      activeColor="#1F7A5C"
                      tickCount={9}
                      majorEvery={4}
                      onChange={setDraftWakeHour}
                    />
                    <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 text-[11.5px]">
                      <span className="text-[#6E6C66]">推算平时每晚睡</span>
                      <span className="rounded-full bg-[#1F7A5C]/10 px-2.5 py-0.5 font-semibold text-[#1F7A5C] tabular-nums">
                        {draftDuration.toFixed(1)} 小时
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmSleepRange}
                    className="np-press flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#161615] px-4 py-3 text-[13.5px] font-semibold text-[#FAF9F6] shadow-xs hover:bg-[#2a2a28]"
                  >
                    选好了，下一题
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                /* 单选题选项 */
                <div className="mt-4 space-y-2.5">
                  {currentQuestion.options?.map((opt) => {
                    const savedVal = getAnswerForQuestion(answers, currentQuestion.id);
                    const isSelected = (pendingChoice ?? savedVal) === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectOption(opt.value)}
                        className={`np-card-interactive np-press flex w-full items-center justify-between gap-3 rounded-[14px] border p-3.5 text-left ${
                          isSelected
                            ? 'border-[#254EDB] bg-[#254EDB]/10 shadow-sm'
                            : 'border-white/75 bg-white/55 hover:bg-white/80'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                              isSelected ? 'bg-[#254EDB]/15' : 'bg-black/[0.045]'
                            }`}
                          >
                            {renderOptionIcon(opt.iconKey, isSelected)}
                          </div>
                          <div className="min-w-0">
                            <div
                              className={`text-[13.5px] font-semibold ${
                                isSelected ? 'text-[#254EDB]' : 'text-[#161615]'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <div className="mt-0.5 text-[11.5px] leading-snug text-[#6E6C66]">
                              {opt.desc}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all ${
                            isSelected
                              ? 'border-[#254EDB] bg-[#254EDB] text-white'
                              : 'border-black/[0.14] bg-white/60 text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 拟合完成汇总页 */}
        {stage === 'summary' && summaryPayload && (
          <div className="my-auto space-y-3.5 screen-push-in">
            <section className="np-glass-card np-pop-in p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1F7A5C]/12 px-3 py-1 text-[11px] font-semibold text-[#1F7A5C] tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  了解度 {summaryPayload.fitPct}% · 共回答 {summaryPayload.answeredCount} 题
                </span>
                <span className="text-[11px] text-[#6E6C66]">个性化初始完成</span>
              </div>

              <div className="np-subcard p-4">
                <div className="text-[11px] font-medium text-[#6E6C66]">你的精力节律类型</div>
                <div className="mt-1 text-[20px] font-bold tracking-tight text-[#161615]">
                  {summaryPayload.summary.rhythmTypeLabel}
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#52504A]">
                  {summaryPayload.summary.rhythmDesc}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="np-subcard p-3">
                  <div className="text-[10.5px] text-[#6E6C66]">黄金清醒时段</div>
                  <div className="mt-1 text-[13.5px] font-bold text-[#254EDB] tabular-nums">
                    {summaryPayload.summary.peakWindowText}
                  </div>
                </div>
                <div className="np-subcard p-3">
                  <div className="text-[10.5px] text-[#6E6C66]">建议入睡 · 时长</div>
                  <div className="mt-1 text-[13.5px] font-bold text-[#161615] tabular-nums">
                    {summaryPayload.summary.suggestedBedText}
                  </div>
                  <div className="text-[10.5px] text-[#6E6C66] tabular-nums">
                    {summaryPayload.summary.sleepDurationText}
                  </div>
                </div>
              </div>

              <div className="np-subcard mt-2.5 flex items-start gap-2.5 p-3">
                <Coffee className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#161615]">提神饮品小助手</div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-[#6E6C66]">
                    {summaryPayload.summary.drinkTipText}
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => store.applyOnboardingProfile(summaryPayload)}
                  className="np-press flex w-full items-center justify-center gap-2 rounded-2xl bg-[#161615] px-4 py-3.5 text-[14px] font-semibold text-[#FAF9F6] shadow-sm hover:bg-[#2a2a28]"
                >
                  进入 NeuroPace
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleBack}
                  className="np-press w-full rounded-xl py-2 text-[12px] font-medium text-[#6E6C66] hover:bg-black/[0.04] hover:text-[#161615]"
                >
                  返回修改刚才的回答
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
