import { AlertCircle, Sigma, X } from 'lucide-react';
import type { ChronotypeParams } from '../core/types';
import { MathFormula } from '../viz/MathFormula';

interface EquationsDrawerProps {
  isOpen: boolean;
  params: ChronotypeParams;
  onClose: () => void;
}

export function EquationsDrawer({ isOpen, params, onClose }: EquationsDrawerProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div className="biotech-panel h-full w-full max-w-xl overflow-y-auto border-l border-cyan-500/25 p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sigma className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-bold text-white">
              NeuroPace 统一状态空间数学核（第一性原理 5 状态 + 5 参数）
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-[11px] text-amber-200">
            <div className="mb-1 flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-3.5 w-3.5" />
              第一性原理可辨识性边界声明
            </div>
            综合 Borbély/UMP、McCauley 慢异态稳态 $L(t)$、Hannay/LSKF 圆周振幅 $(R_C,\psi)$ 与 FSRS DSR，并依据消费端传感器可观测性裁剪不可辨识自由度，构成 5 状态 + 5 参数最小完备统一状态空间。
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-cyan-300">
              1. 快/慢双时间尺度睡眠压 S(t)、L(t) 与 2D 极坐标节律 (R_C, ψ)
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`S_{\text{total}}(t) = S(t)\cdot M_{\text{caf}}(t) + 0.65\,L(t), \quad L(0) = ${params.chronicDebtL.toFixed(3)}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\frac{dL}{dt} = \begin{cases} 0.0022(1+0.12\,\text{load})(1 - L/0.55), & \text{清醒} \\ -0.0044\,q_{\text{eff}}(1 + 0.6\,L), & \text{睡眠} \end{cases}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`C(t) = R_C(t)\,\Big[0.8\cos\omega(t-\psi_{\text{eff}}-12) + 0.2\cos 2\omega(t-\psi_{\text{eff}}-14.5)\Big], \quad R_C = ${params.circadianAmplitude.toFixed(2)}`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-amber-300">
              2. 通用认知疲劳 F(t) 与多维精力调节核 Δ_mod(t)
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`F(t+\Delta t) = \min\big(0.45,\; F(t) + 0.042\,I(t)\,\kappa_{\text{drain}}\,m_{\text{stress}}\,\Delta t\big)`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\Delta_{\text{mod}} = \Delta_{\text{nap\_inertia}} + \Delta_{\text{light}} + \Delta_{\text{glycemic}} + \Delta_{\text{exercise}} + \Delta_{\text{cortisol}}`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-emerald-300">
              3. FSRS-6 遗忘曲线与算力唯象双耦合
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`R(\Delta t, S_{\text{mem}}) = \left(1 + \frac{\Delta t}{9\, S_{\text{mem}}}\right)^{-1}, \quad \eta(A) = 0.20 + \frac{0.80}{1 + e^{-8.5(A - 0.50)}}`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-purple-300">
              4. 5×5 Joseph 稳定形式 EKF + Mini-PVT 盲区判据
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`\mathbf{P}^+ = (\mathbf{I}-\mathbf{K}\mathbf{J})\mathbf{P}(\mathbf{I}-\mathbf{K}\mathbf{J})^\top + \mathbf{K} R_{\text{obs}} \mathbf{K}^\top, \quad \psi \in S^1`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\text{BlindSpot}: \text{KSS}_{\text{PVT}} - \text{KSS}_{\text{subj}} \ge 1.8, \quad R_{\text{PVT}} = 0.40^2`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\theta = [\psi=${params.phi.toFixed(2)},\; t_{1/2}=${params.halfLife.toFixed(2)},\; \tau_d=${params.tauD.toFixed(2)},\; \kappa=${params.drainRate.toFixed(2)},\; s=${params.sensitivity.toFixed(2)}]`}
              />
              <MathFormula
                displayMode
                latex={String.raw`y_{\text{corr}} = \text{clip}\big(y_{\text{KSS}} + b_{\text{subj}},\,1,\,9\big), \quad b_{\text{subj}}^+ = 0.7\,b_{\text{subj}} + 0.3(\text{KSS}_{\text{PVT}} - \text{KSS}_{\text{subj}})`}
              />
              <MathFormula
                displayMode
                latex={String.raw`g_k = \text{clip}\big(g_k + \Delta g_{\text{feel}},\,0.4,\,1.8\big), \quad g_k \in \{g_{\text{meal}},\,g_{\text{nap}},\,g_{\text{ex}},\,g_{\text{stress}},\,g_{\text{caf\_sleep}}\}`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
