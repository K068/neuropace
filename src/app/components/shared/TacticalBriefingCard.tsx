import { Check, Copy, Moon } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type RhythmMemoryStore,
  type SandboxOutputContract,
  buildDeterministicTacticalBriefing,
  formatCopyableBriefing,
} from '../../../core';
import { copyTextToClipboard } from '../../bridge/platformBridge';
import { sanitizeUiText } from '../../utils/plainCopy';
import { formatClock } from '../../utils/timeFormat';

interface TacticalBriefingCardProps {
  output: SandboxOutputContract;
  memoryStore: RhythmMemoryStore;
}

export function TacticalBriefingCard({ output, memoryStore }: TacticalBriefingCardProps) {
  const [copied, setCopied] = useState(false);

  const briefing = useMemo(
    () => sanitizeUiText(buildDeterministicTacticalBriefing(output.briefingFacts)),
    [output.briefingFacts]
  );

  const handleCopy = async () => {
    const text = sanitizeUiText(formatCopyableBriefing(output, memoryStore));
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const bed = output.tonightBedtimeDeadline;

  return (
    <div className="space-y-3">
      {/* 今晚建议入睡时间 */}
      <div className="np-glass-card border-[#FF4D00]/25 bg-[#FF4D00]/[0.05] p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[#FF4D00]">今晚建议入睡</span>
          <Moon className="h-4 w-4 text-[#FF4D00]" />
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-2">
          <span className="text-[24px] font-bold tracking-tight text-[#FF4D00] tabular-nums">
            {formatClock(bed.latestBedHour)} 前
          </span>
          <span className="text-[11.5px] font-medium text-[#161615] tabular-nums">
            睡足 {bed.recommendedSleepHours.toFixed(1)} 小时 · 明天精力约{' '}
            {bed.predictedAlertnessAtTarget.toFixed(0)}%
          </span>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#6E6C66]">
          {sanitizeUiText(bed.reason)}
        </p>
      </div>

      {/* 今日精力总结与一键复制 */}
      <div className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold text-[#161615]">今日精力总结与建议</h3>
            <p className="text-[11px] text-[#6E6C66]">可复制发给 AI 助手帮你细化日程</p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="np-press inline-flex items-center gap-1.5 rounded-full bg-[#161615] px-3 py-1.5 text-[11.5px] font-semibold text-[#FAF9F6] hover:opacity-90"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制总结' : '一键复制总结'}
          </button>
        </div>

        <p className="np-subcard p-3 text-[12.5px] leading-relaxed text-[#161615]">{briefing}</p>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#8C8980]">
          <span>关键时间参考:</span>
          {output.briefingFacts.allowedClocks.slice(0, 6).map((clk) => (
            <span
              key={clk}
              className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[#6E6C66] tabular-nums"
            >
              {clk}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
