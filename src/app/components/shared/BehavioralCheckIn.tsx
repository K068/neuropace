import { CheckCircle2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BehavioralAnchorKind, RhythmMemoryStore } from '../../../core';
import {
  type DialogueEngineContext,
  type DialogueQuickAction,
  type DialogueQuickActionKind,
  respondToFeelingDialogue,
} from '../../nlu/feelingDialogueEngine';
import type { CalibrationFeedbackToast } from '../../state/useNeuroPaceStore';
import { FEEDBACK_QUESTION_BANK, type FeedbackQuestionItem } from '../../utils/feedbackNlp';

interface BehavioralCheckInProps {
  memoryStore: RhythmMemoryStore;
  lastCalibration: CalibrationFeedbackToast | null;
  dialogueContext: DialogueEngineContext;
  compact?: boolean;
  onRecordAnchor: (kind: BehavioralAnchorKind, hour?: number) => CalibrationFeedbackToast | void;
  onQuickAction?: (action: DialogueQuickActionKind) => void;
}

interface DialogueTurn {
  id: number;
  userText: string;
  understood: boolean;
  replySummary: string;
  contextualFollowUp?: string;
  details: string[];
  quickActions: DialogueQuickAction[];
}

const EXAMPLE_PROMPTS = [
  '下午三点困得眼皮打架',
  '中午眯了一会但醒来头晕',
  '现在还能喝咖啡吗？',
  '今晚最晚几点睡？',
];

const VISIBLE_COUNT = 4;

export function BehavioralCheckIn({
  memoryStore,
  lastCalibration,
  dialogueContext,
  compact = false,
  onRecordAnchor,
  onQuickAction,
}: BehavioralCheckInProps) {
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [spinning, setSpinning] = useState(false);

  const [visibleIds, setVisibleIds] = useState<string[]>(() =>
    FEEDBACK_QUESTION_BANK.slice(0, VISIBLE_COUNT).map((q) => q.id)
  );
  const [nextCursor, setNextCursor] = useState<number>(VISIBLE_COUNT);
  const [exitingIds, setExitingIds] = useState<Record<string, boolean>>({});
  const [enteringIds, setEnteringIds] = useState<Record<string, boolean>>({});

  const visibleQuestions = useMemo(() => {
    const byId = new Map(FEEDBACK_QUESTION_BANK.map((q) => [q.id, q]));
    return visibleIds
      .map((id) => byId.get(id))
      .filter((q): q is FeedbackQuestionItem => Boolean(q));
  }, [visibleIds]);

  const handleRefreshBatch = () => {
    setSpinning(true);
    setTimeout(() => setSpinning(false), 380);

    const nextBatch: string[] = [];
    let cursor = nextCursor;
    for (let i = 0; i < VISIBLE_COUNT; i++) {
      const q = FEEDBACK_QUESTION_BANK[cursor % FEEDBACK_QUESTION_BANK.length];
      nextBatch.push(q.id);
      cursor += 1;
    }
    const enterFlags: Record<string, boolean> = {};
    for (const id of nextBatch) enterFlags[id] = true;
    setVisibleIds(nextBatch);
    setNextCursor(cursor % FEEDBACK_QUESTION_BANK.length);
    setExitingIds({});
    setEnteringIds(enterFlags);
  };

  const handleAnswerQuestion = (q: FeedbackQuestionItem, slotIdx: number) => {
    if (exitingIds[q.id]) return;

    onRecordAnchor(q.kind, q.defaultHour);
    setExitingIds((prev) => ({ ...prev, [q.id]: true }));

    window.setTimeout(() => {
      let candidateIdx = nextCursor;
      let chosen = FEEDBACK_QUESTION_BANK[candidateIdx % FEEDBACK_QUESTION_BANK.length];
      for (let step = 0; step < FEEDBACK_QUESTION_BANK.length; step++) {
        const probe =
          FEEDBACK_QUESTION_BANK[(nextCursor + step) % FEEDBACK_QUESTION_BANK.length];
        if (!visibleIds.includes(probe.id)) {
          chosen = probe;
          candidateIdx = (nextCursor + step + 1) % FEEDBACK_QUESTION_BANK.length;
          break;
        }
      }

      setVisibleIds((prev) => {
        const copy = [...prev];
        copy[slotIdx] = chosen.id;
        return copy;
      });
      setNextCursor(candidateIdx);
      setExitingIds((prev) => {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });
      setEnteringIds((prev) => ({ ...prev, [chosen.id]: true }));
    }, 260);
  };

  const submitFeeling = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const res = respondToFeelingDialogue(trimmed, dialogueContext);

    const details: string[] = [];
    if (res.matchedAnchors.length > 0) {
      for (const anchor of res.matchedAnchors) {
        const toast = onRecordAnchor(anchor.kind, anchor.hour);
        if (toast && toast.explanation) {
          details.push(toast.explanation);
        }
      }
    }
    if (res.understood) {
      setText('');
    }

    setTurns((prev) =>
      [
        ...prev,
        {
          id: Date.now(),
          userText: trimmed,
          understood: res.understood,
          replySummary: res.replySummary,
          contextualFollowUp: res.contextualFollowUp,
          details,
          quickActions: res.quickActions,
        },
      ].slice(-4)
    );
  };

  return (
    <div className="space-y-3.5">
      {/* 1. 上下文感知本地智能对话助手 */}
      <section className="np-glass-card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#254EDB]" />
            <h3 className="text-[14px] font-bold text-[#161615]">说说现在的状态或问我问题</h3>
          </div>
          <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#161615] tabular-nums">
            了解程度 {memoryStore.maturityScore.toFixed(0)}%
          </span>
        </div>

        <p className="mb-3 text-[12px] leading-relaxed text-[#6E6C66]">
          可以告诉我你的真实体感（支持“没怎么困”“小睡了但头晕”等复杂句式），也可以直接问我现在能不能喝咖啡、今晚几点睡：
        </p>

        {/* 多轮对话记录 */}
        {turns.length > 0 && (
          <div className="mb-3 space-y-2.5">
            <div className="flex items-center justify-between text-[10.5px] text-[#8C8980]">
              <span>最近对话（离线实时推理）</span>
              <button
                type="button"
                onClick={() => setTurns([])}
                className="font-medium hover:text-[#161615]"
              >
                清空记录
              </button>
            </div>
            {turns.map((turn) => (
              <div key={turn.id} className="np-pop-in space-y-1.5">
                {/* 用户气泡 */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#161615] px-3 py-1.5 text-[12px] text-[#FAF9F6] shadow-xs">
                    {turn.userText}
                  </div>
                </div>
                {/* 助手气泡 */}
                <div
                  className={`rounded-2xl rounded-tl-sm border p-3 text-[12px] leading-relaxed ${
                    turn.understood
                      ? 'border-[#1F7A5C]/25 bg-white/85'
                      : 'border-[#D97706]/30 bg-[#FEF3C7]/70'
                  }`}
                >
                  <div className="font-medium text-[#161615]">{turn.replySummary}</div>
                  {turn.contextualFollowUp && (
                    <div className="mt-1 text-[11.5px] text-[#52504A]">
                      {turn.contextualFollowUp}
                    </div>
                  )}
                  {turn.details.length > 0 && (
                    <div className="mt-1.5 space-y-0.5 border-t border-black/[0.06] pt-1.5 text-[11px] text-[#1F7A5C]">
                      {turn.details.map((d, i) => (
                        <div key={i}>✓ {d}</div>
                      ))}
                    </div>
                  )}
                  {turn.quickActions.length > 0 && onQuickAction && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {turn.quickActions.map((qa) => (
                        <button
                          key={qa.label}
                          type="button"
                          onClick={() => onQuickAction(qa.action)}
                          className="np-press rounded-full bg-[#254EDB]/12 px-2.5 py-1 text-[11px] font-semibold text-[#254EDB]"
                        >
                          {qa.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitFeeling(text);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="例如：中午睡了20分钟但醒来有点懵 / 现在还能喝咖啡吗"
            className="flex-1 rounded-xl border border-black/[0.08] bg-white/85 px-3 py-2 text-[12.5px] text-[#161615] placeholder:text-[#8C8980] focus:border-[#254EDB] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="np-press inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#254EDB] px-3.5 py-2 text-[12px] font-semibold text-[#FAF9F6] disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            发送
          </button>
        </form>

        {/* 快捷示例提问/反馈 */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {EXAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => submitFeeling(sample)}
              className="np-press rounded-full border border-black/[0.06] bg-white/70 px-2.5 py-1 text-[11px] text-[#6E6C66] hover:border-[#254EDB]/40 hover:text-[#254EDB]"
            >
              “{sample}”
            </button>
          ))}
        </div>
      </section>

      {/* 2. 动态换题快捷打卡卡片 */}
      <section className="np-glass-card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold text-[#161615]">或者点选符合你今天的情况</h3>
            <p className="text-[11px] text-[#6E6C66]">点完一条会自动淡出并换入新题</p>
          </div>
          <button
            type="button"
            onClick={handleRefreshBatch}
            className="np-press inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/80 px-3 py-1.5 text-[11.5px] font-semibold text-[#161615] hover:bg-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#254EDB] transition-transform duration-300 ${
                spinning ? 'rotate-180' : ''
              }`}
            />
            换一批
          </button>
        </div>

        <div className={`mt-3 grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {visibleQuestions.map((q, idx) => {
            const isExiting = Boolean(exitingIds[q.id]);
            const isEntering = Boolean(enteringIds[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                disabled={isExiting}
                onClick={() => handleAnswerQuestion(q, idx)}
                className={`np-card-interactive np-subcard group flex flex-col items-start px-3.5 py-2.5 text-left hover:border-[#254EDB]/40 hover:bg-[#EEF2FF]/70 ${
                  isExiting ? 'np-fade-out-card pointer-events-none border-[#1F7A5C]/40 bg-[#1F7A5C]/10' : ''
                } ${!isExiting && isEntering ? 'np-pop-in' : ''}`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[#161615] group-hover:text-[#254EDB]">
                    {q.title}
                  </span>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#8C8980] opacity-55 transition-opacity group-hover:text-[#254EDB] group-hover:opacity-100" />
                </div>
                <span className="mt-1 text-[11px] leading-snug text-[#6E6C66]">{q.hint}</span>
              </button>
            );
          })}
        </div>

        {lastCalibration && (
          <div className="np-pop-in mt-3 rounded-xl border border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.08] p-3 text-[12px]">
            <div className="font-semibold text-[#1F7A5C]">✓ {lastCalibration.deltaSummary}</div>
            <div className="mt-0.5 leading-relaxed text-[#161615]">
              {lastCalibration.explanation}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
