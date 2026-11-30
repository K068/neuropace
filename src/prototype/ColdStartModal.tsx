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
      ? '早起晨型（上午状态最好）'
      : estimatedPhi > 5.2
        ? '晚睡夜猫型（下午到傍晚更清醒）'
        : '均衡作息型（上午与午后都稳）';

  const safeCoffeeText =
    coffeeEffect === 'fast'
      ? '下午 5 点前喝一般不影响睡眠'
      : coffeeEffect === 'slow'
        ? '下午 2 点后尽量别喝咖啡'
        : '下午 4 点前喝最稳妥';

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="modal-panel-in w-full max-w-[520px] rounded-[28px] border border-white/[0.1] bg-[#141416] p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[22px] font-semibold tracking-tight text-[#F5F5F7]">
              30 秒测测你的作息类型
            </h3>
            <p className="mt-1.5 text-[14px] text-[#A1A1A6]">
              回答 3 个生活小问题，帮你算出更贴合自己的精力曲线。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-[#A1A1A6] transition-colors hover:bg-white/[0.14] hover:text-white active:scale-[0.95]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-7 space-y-6">
          {/* Question 1 */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-2.5 flex items-center justify-between text-[13.5px]">
                <span className="text-[#D2D2D7]">放假一般几点睡</span>
                <span className="font-semibold text-white tabular-nums">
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
                className="apple-slider"
              />
            </div>

            <div>
              <div className="mb-2.5 flex items-center justify-between text-[13.5px]">
                <span className="text-[#D2D2D7]">放假自然醒几点</span>
                <span className="font-semibold text-white tabular-nums">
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
                className="apple-slider"
              />
            </div>
          </div>

          {/* Question 2 */}
          <div>
            <div className="mb-2.5 text-[13.5px] text-[#D2D2D7]">
              一天里什么时候觉得脑子最灵光？
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'early', label: '大清早' },
                  { id: 'normal', label: '上午到中午' },
                  { id: 'late', label: '傍晚或晚上' },
                ] as const
              ).map((opt) => {
                const active = peakTime === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeakTime(opt.id)}
                    className={`cursor-pointer rounded-full py-2.5 text-[13px] font-medium transition-all active:scale-[0.97] ${
                      active
                        ? 'bg-[#F5F5F7] text-black'
                        : 'bg-[#1D1D1F] text-[#A1A1A6] hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question 3 */}
          <div>
            <div className="mb-2.5 text-[13.5px] text-[#D2D2D7]">
              下午 4 点喝一杯美式，晚上会睡不着吗？
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'fast', label: '照样秒睡' },
                  { id: 'medium', label: '会晚睡一会' },
                  { id: 'slow', label: '容易失眠' },
                ] as const
              ).map((opt) => {
                const active = coffeeEffect === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCoffeeEffect(opt.id)}
                    className={`cursor-pointer rounded-full py-2.5 text-[13px] font-medium transition-all active:scale-[0.97] ${
                      active
                        ? 'bg-[#F5F5F7] text-black'
                        : 'bg-[#1D1D1F] text-[#A1A1A6] hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Plain-Language Result */}
          <div className="rounded-2xl bg-[#1D1D1F] px-5 py-4">
            <div className="text-[14px] font-medium text-[#F5F5F7]">
              初步判断：{chronotypeLabel}
            </div>
            <div className="mt-1 text-[13px] text-[#A1A1A6]">
              {safeCoffeeText}
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="btn-glass px-5 py-2.5 text-[14px]"
          >
            先取消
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
            className="btn-primary px-6 py-2.5 text-[14px]"
          >
            生成我的专属曲线
          </button>
        </div>
      </div>
    </div>
  );
}
