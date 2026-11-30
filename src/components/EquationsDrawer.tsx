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
              NeuroPace 底层数学核（实时代入个体校准参数）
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
              学术边界声明（Phenomenological Coupling）
            </div>
            生理 Process S/C 与咖啡因 UMP 模块取自 Borbély (1982) 及 Ramakrishnan &amp; Reifman (2016)；记忆曲线取自 FSRS DSR 模型。认知疲劳储量 F(t)、多维精力调节与跨模块联动采用唯象耦合框架，1,000 组仿真为计算压测（in silico）。
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-cyan-300">
              1. Borbély 双过程 + 多维节律调制与认知疲劳储量 F(t)
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`S(t+\Delta t) = \begin{cases} 1 - (1 - S(t))e^{-\Delta t / \tau_{i,\text{eff}}}, & \text{清醒} \\ 0.05 + (S(t) - 0.05)e^{-\Delta t \cdot q_{\text{eff}}(t) / \tau_d}, & \text{主睡眠/小睡} \end{cases}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`F(t+\Delta t) = \begin{cases} \min(0.45,\; F(t) + 0.042\cdot I(t)\cdot \kappa_{\text{drain}}\cdot m_{\text{stress}}\Delta t), & \text{高负荷投入} \\ F(t)\,e^{-\Delta t / 2.2}, & \text{休息恢复} \end{cases}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`A(t) = \sigma\!\left(0.52 + 0.36\,C(t;\phi+\Delta\phi_{\text{light}}) - 0.85(S_{\text{eff}} - 0.4) - 0.95\,F(t) + \Delta_{\text{mod}}(t)\right)`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-amber-300">
              2. 咖啡因一室药代动力学与多维调节因子 (PK/PD + PRC)
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`C_{\text{caf}}(t) = \sum_{i:\, t > t_i} \frac{D_i}{V_d}\frac{k_a}{k_a - k_e}\left(e^{-k_e(t-t_i)} - e^{-k_a(t-t_i)}\right), \quad t_{1/2} = ${params.halfLife.toFixed(2)}\text{ h}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\Delta_{\text{mod}}(t) = \Delta_{\text{nap\_inertia}} + \Delta_{\text{light}} + \Delta_{\text{glycemic}} + \Delta_{\text{exercise}} + \Delta_{\text{cortisol}}`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
            <h3 className="mb-2 font-bold text-emerald-300">
              3. FSRS 遗忘曲线与算力唯象双耦合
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
              4. 体感自适应 4维 EKF 与长期增量漂移记忆
            </h3>
            <div className="overflow-x-auto py-1 text-slate-100">
              <MathFormula
                displayMode
                latex={String.raw`\mathbf{P}_{k|k-1} = \mathbf{P}_{k-1} + \mathbf{Q}\cdot \Delta d, \quad \mathbf{K}_k = \mathbf{P}_{k|k-1}\mathbf{J}_k^\top (\mathbf{J}_k \mathbf{P}_{k|k-1}\mathbf{J}_k^\top + R_{\text{obs}})^{-1}`}
              />
              <MathFormula
                displayMode
                latex={String.raw`\theta = [\phi,\; t_{1/2},\; \kappa_{\text{drain}},\; s_{\text{dep}}] = [${params.phi.toFixed(2)},\; ${params.halfLife.toFixed(2)},\; ${params.drainRate.toFixed(2)},\; ${params.sensitivity.toFixed(2)}]`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
