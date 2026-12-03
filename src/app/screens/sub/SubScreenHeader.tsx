import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

interface SubScreenHeaderProps {
  title: string;
  parentLabel: string;
  onBack: () => void;
  rightSlot?: ReactNode;
}

export function SubScreenHeader({
  title,
  parentLabel,
  onBack,
  rightSlot,
}: SubScreenHeaderProps) {
  return (
    <header className="np-glass-bar sticky top-0 z-20 flex items-center justify-between gap-2 border-b px-4 pt-[calc(0.75rem+var(--np-safe-top,env(safe-area-inset-top,0px)))] pb-3">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="np-press inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-3 py-1.5 text-[11.5px] font-semibold text-[#161615] shadow-xs hover:bg-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回 {parentLabel}
        </button>
        <h2 className="truncate text-[14.5px] font-bold text-[#161615]">{title}</h2>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </header>
  );
}
