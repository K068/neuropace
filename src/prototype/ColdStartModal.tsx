import { X } from 'lucide-react';
import { useState } from 'react';
import { formatHourClock } from './mockData';

export interface ColdStartResultMock {
  phi: number;
  halfLife: number;
  chronotypeLabel: string;
}

interface ColdStartModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (result: ColdStartResultMock) => void;
}

export function ColdStartModal({ open, onClose, onApply }: ColdStartModalProps) {
  const [freeBedHour, setFreeBedHour] = useState<number>(24.5);
  const [freeWakeHour, setFreeWakeHour] = useState<number>(8.5);
  const [peakTime, setPeakTime] = useState<'early' | 'normal' | 'late'>('normal');
  const [coffeeEffect, setCoffeeEffect] = useState<'fast' | 'medium' | 'slow'>('medium');

  if (!open) return null;

  const sleepMid = (freeBedHour + (freeWakeHour + 24 - freeBedHour) / 2) % 24;
  const shift = peakTime === 'early' ? -0.6 : peakTime === 'late' ? 0.7 : 0;
  const estimatedPhi = Math.max(2.5, Math.min(7.0, sleepMid + 0.3 + shift));
  const estimatedHalfLife =
    coffeeEffect === 'fast' ? 4.2 : coffeeEffect === 'slow' ? 7.6 : 5.6;

  const chronotypeLabel =
    estimatedPhi < 3.9
      ? '早起晨型'
      : estimatedPhi > 5.2
        ? '晚睡夜猫型'
        : '均衡作息型';

  const cutoffPreview = Math.max(
    15,
    Math.min(
      18.5,
      ((Math.max(6.5, Math.min(9.5, estimatedPhi + 3.2)) - 7.5 + 24) % 24) -
        Math.min(8.5, estimatedHalfLife * 1.15) +
        24
    )
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161615]/45 p-4 backdrop-blur-[4px]"
      onClick={onClose}
    >
      <div
        className="modal-panel-in w-full max-w-[520px] rounded-[8px] border border-[#D5D2C8] bg-[#FAF9F6] p-5.5 shadow-[0_24px_60px_rgba(22,22,21,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E0D8] pb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#161615]">30 秒作息测评</h2>
            <p className="mt-1 text-[12px] text-[#6E6C66]">
              回答 4 个日常习惯，立刻生成你的专属精力节律和咖啡安全截止时间。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] bg-[#EFEEE8] text-[#6E6C66] hover:bg-[#E2E0D8] hover:text-[#161615]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-medium text-[#6E6C66]">休息日入睡</span>
                <span className="font-semibold text-[#161615] tabular-nums">
                  {formatHourClock(freeBedHour)}
                </span>
              </div>
              <input
                type="range"
                min={22}
                max={27.5}
                step={0.5}
                value={freeBedHour}
                onChange={(e) => setFreeBedHour(parseFloat(e.target.value))}
                className="modal-range"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-medium text-[#6E6C66]">休息日自然醒</span>
                <span className="font-semibold text-[#161615] tabular-nums">
                  {formatHourClock(freeWakeHour)}
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={12}
                step={0.5}
                value={freeWakeHour}
                onChange={(e) => setFreeWakeHour(parseFloat(e.target.value))}
                className="modal-range"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-[11.5px] font-medium text-[#6E6C66]">一天中最清醒时段</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'early', label: '清晨偏早' },
                  { id: 'normal', label: '上午到中午' },
                  { id: 'late', label: '傍晚或深夜' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeakTime(opt.id)}
                  className={`h-8 cursor-pointer rounded-[4px] border text-[11.5px] font-medium transition ${
                    peakTime === opt.id
                      ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                      : 'border-[#DCD9CF] bg-[#F0EFE9] text-[#4F4E49] hover:bg-[#E8E6DE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-[11.5px] font-medium text-[#6E6C66]">下午喝咖啡对入睡的影响</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'fast', label: '不影响' },
                  { id: 'medium', label: '略微晚睡' },
                  { id: 'slow', label: '容易失眠' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCoffeeEffect(opt.id)}
                  className={`h-8 cursor-pointer rounded-[4px] border text-[11.5px] font-medium transition ${
                    coffeeEffect === opt.id
                      ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                      : 'border-[#DCD9CF] bg-[#F0EFE9] text-[#4F4E49] hover:bg-[#E8E6DE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E2E0D8] bg-[#F2F1EC] px-3.5 py-3">
            <div>
              <div className="mono-tag">你的作息画像</div>
              <div className="mt-0.5 text-[13.5px] font-semibold text-[#161615]">
                {chronotypeLabel}
              </div>
            </div>
            <div className="text-right text-[12px] text-[#6E6C66] tabular-nums">
              <div>
                咖啡安全线 <strong className="text-[#FF4D00]">{formatHourClock(cutoffPreview)}</strong>
              </div>
              <div className="mt-0.5">
                咖啡代谢约 <strong className="text-[#254EDB]">{estimatedHalfLife.toFixed(1)}h</strong> 减半
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 cursor-pointer rounded-[5px] px-3 text-[12px] font-medium text-[#4F4E49] hover:bg-[#F0EFE9]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({
                phi: estimatedPhi,
                halfLife: estimatedHalfLife,
                chronotypeLabel,
              });
              onClose();
            }}
            className="h-8 cursor-pointer rounded-[5px] border border-[#DF4300] bg-[#FF4D00] px-4 text-[12px] font-semibold text-white hover:bg-[#E84600]"
          >
            应用到我的曲线
          </button>
        </div>
      </div>
    </div>
  );
}
