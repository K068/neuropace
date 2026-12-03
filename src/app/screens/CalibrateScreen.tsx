import { Activity, ChevronRight } from 'lucide-react';
import { BehavioralCheckIn } from '../components/shared/BehavioralCheckIn';
import type { AppRouter } from '../navigation/useAppRouter';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { formatClock } from '../utils/timeFormat';

interface CalibrateScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function CalibrateScreen({ store, router }: CalibrateScreenProps) {
  const { input, lastCalibration } = store;
  const params = input.memoryStore.params;
  const maturity = Math.max(0, Math.min(100, input.memoryStore.maturityScore));
  const debtPct = params.chronicDebtL * 100;

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 个人作息画像卡片 */}
      <section className="np-glass-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-[#254EDB]" />
            <h2 className="text-[14px] font-bold text-[#161615]">当前对你的了解</h2>
          </div>
          <button
            type="button"
            onClick={() => router.push({ kind: 'oscilloscope' })}
            className="np-press inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#254EDB]"
          >
            查看三天精力曲线
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
            <span className="text-[#6E6C66]">作息习惯贴合度</span>
            <span className="font-bold text-[#161615] tabular-nums">{maturity.toFixed(0)}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.07]">
            <div
              className="h-full rounded-full bg-[#254EDB] transition-all duration-300"
              style={{ width: `${maturity}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">最熟睡时刻</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {formatClock(params.phi)}
            </div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">近期缺觉情况</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {debtPct <= 3 ? '睡眠充足' : debtPct <= 15 ? '略微缺觉' : '缺觉较明显'}
            </div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10.5px] text-[#6E6C66]">咖啡代谢速度</div>
            <div className="mt-0.5 text-[14px] font-bold text-[#161615]">
              {params.halfLife <= 4.5 ? '较快' : params.halfLife >= 6.5 ? '偏慢' : '中等'}
            </div>
          </div>
        </div>
      </section>

      <BehavioralCheckIn
        memoryStore={input.memoryStore}
        lastCalibration={lastCalibration}
        nowHour={input.nowHour}
        onRecordAnchor={(kind, hour) => store.recordBehavioralAnchor(kind, hour)}
      />
    </div>
  );
}
