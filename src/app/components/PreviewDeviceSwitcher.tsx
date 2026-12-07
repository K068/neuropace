import { Monitor, Smartphone } from 'lucide-react';

export type PreviewViewportMode = 'auto' | 'desktop' | 'mobile';

interface PreviewDeviceSwitcherProps {
  mode: PreviewViewportMode;
  resolvedDevice: 'desktop' | 'mobile';
  onChangeMode: (next: PreviewViewportMode) => void;
}

export function PreviewDeviceSwitcher({
  mode,
  resolvedDevice,
  onChangeMode,
}: PreviewDeviceSwitcherProps) {
  return (
    <div
      className="np-glass-bar fixed right-4 bottom-4 z-50 flex items-center gap-1 rounded-full border p-1 shadow-lg"
      role="group"
      aria-label="双端视图切换"
    >
      <button
        type="button"
        onClick={() => onChangeMode('desktop')}
        className={`np-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ${
          resolvedDevice === 'desktop' && mode !== 'mobile'
            ? 'bg-[#161615] text-[#FAF9F6] shadow-xs'
            : 'text-[#6E6C66] hover:bg-black/[0.05]'
        }`}
      >
        <Monitor className="h-3.5 w-3.5" />
        桌面版
      </button>
      <button
        type="button"
        onClick={() => onChangeMode('mobile')}
        className={`np-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ${
          resolvedDevice === 'mobile'
            ? 'bg-[#254EDB] text-[#FAF9F6] shadow-xs'
            : 'text-[#6E6C66] hover:bg-black/[0.05]'
        }`}
      >
        <Smartphone className="h-3.5 w-3.5" />
        手机版
      </button>
    </div>
  );
}
