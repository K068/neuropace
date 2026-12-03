import { Coffee } from 'lucide-react';
import { StimulantPluginDrawer } from '../../components/shared/StimulantPluginDrawer';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';

interface StimulantPluginScreenProps {
  store: NeuroPaceStore;
}

export function StimulantPluginScreen({ store }: StimulantPluginScreenProps) {
  const { input, output } = store;

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="np-glass-card p-4">
        <div className="mb-1.5 flex items-center gap-2">
          <Coffee className="h-4 w-4 text-[#B45309]" />
          <h3 className="text-[14px] font-bold text-[#161615]">
            提神饮品计算（咖啡 / 浓茶 / 奶茶）
          </h3>
        </div>
        <p className="text-[12px] leading-relaxed text-[#6E6C66]">
          这个功能默认关闭。如果你平时喝咖啡、浓茶或奶茶提神，可以打开它，系统会帮你算清楚“最晚几点喝才不会晚上睡不着”。
        </p>
      </div>

      <StimulantPluginDrawer
        plugin={input.stimulantPlugin}
        cutoffHour={output.stimulantCutoffHour}
        nowHour={input.nowHour}
        onTogglePlugin={store.toggleStimulantPlugin}
        onAddDrink={store.addStimulantDrink}
        onRemoveDrink={store.removeStimulantDrink}
      />
    </div>
  );
}
