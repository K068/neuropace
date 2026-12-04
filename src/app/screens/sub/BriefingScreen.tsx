import { Check, Copy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatCopyableBriefing } from '../../../core';
import { copyTextToClipboard } from '../../bridge/platformBridge';
import { TacticalBriefingCard } from '../../components/shared/TacticalBriefingCard';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';

interface BriefingScreenProps {
  store: NeuroPaceStore;
}

export function BriefingScreen({ store }: BriefingScreenProps) {
  const { input, output } = store;
  const [copiedFull, setCopiedFull] = useState(false);

  const fullText = useMemo(
    () => sanitizeUiText(formatCopyableBriefing(output, input.memoryStore)),
    [output, input.memoryStore]
  );

  const handleCopyFull = async () => {
    const ok = await copyTextToClipboard(fullText);
    if (ok) {
      setCopiedFull(true);
      setTimeout(() => setCopiedFull(false), 2000);
    }
  };

  return (
    <div className="space-y-3.5 p-3.5">
      <TacticalBriefingCard output={output} memoryStore={input.memoryStore} />

      <section className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold text-[#161615]">完整精力简报</h3>
            <p className="text-[11px] text-[#6E6C66]">
              复制这段话发给豆包、DeepSeek 或 ChatGPT，它就能按你的作息帮你安排任务
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyFull}
            className="np-press inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#254EDB] px-3 py-1.5 text-[11.5px] font-semibold text-[#FAF9F6]"
          >
            {copiedFull ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedFull ? '已复制' : '复制全文'}
          </button>
        </div>
        <pre className="np-subcard np-selectable whitespace-pre-wrap p-3 font-sans text-[12px] leading-relaxed text-[#161615]">
          {fullText}
        </pre>
      </section>
    </div>
  );
}
