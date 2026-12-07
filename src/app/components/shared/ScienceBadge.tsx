import { BookOpen, X } from 'lucide-react';
import { useState } from 'react';

export type ScienceRefKey =
  | 'borbely'
  | 'mccauley'
  | 'cyp1a2'
  | 'vandongen'
  | 'fsrs5'
  | 'ekf_s1';

export interface ScienceRefItem {
  key: ScienceRefKey;
  shortTag: string;
  title: string;
  citation: string;
  equation: string;
  role: string;
}

export const SCIENCE_REFS: Record<ScienceRefKey, ScienceRefItem> = {
  borbely: {
    key: 'borbely',
    shortTag: "Borbély '82",
    title: '双过程睡眠调控模型 (Two-Process Model)',
    citation: 'Borbély A. A. (1982). Human Neurobiology; Achermann & Borbély (1994).',
    equation: 'dS/dt = (1−S)/τ_i | −S/τ_d;  C(t) = 0.8cos(ω(t−ψ−12)) + 0.2cos(2ω(t−ψ−14.5))',
    role: '描述腺苷睡眠压力 S(t) 与内源昼夜节律振荡 C(t) 的耦合拮抗，杜绝纯大模型拍脑袋推演精力。',
  },
  mccauley: {
    key: 'mccauley',
    shortTag: "McCauley '13",
    title: '慢稳态慢性睡眠债动力学 + Hannay 振幅调制',
    citation: 'McCauley P. et al. (2013). PNAS / Sleep; Hannay K. M. et al. (2019).',
    equation: 'dL/dt = (S − 0.52)/τ_L;  s_total(t) = S(t)·M_caf(t) + 0.65·L(t)',
    role: '解释连续多日熬夜累积的慢性睡眠债 L(t) 与节律振幅 R_C 衰减：即使单晚补觉也无法瞬间清零慢性欠债。',
  },
  cyp1a2: {
    key: 'cyp1a2',
    shortTag: 'CYP1A2 PK/PD',
    title: '一室口服药代动力学与腺苷受体竞争拮抗',
    citation: 'Nehlig A. (2018) Pharmacol Rev; Drake C. et al. (2013) J Clin Sleep Med.',
    equation: 'C_p(t) = (D/V_d)·[k_a/(k_a−k_e)]·(e^{−k_e·Δt} − e^{−k_a·Δt}),  k_e = ln(2)/t_{1/2}',
    role: '按个体 CYP1A2 半衰期（3.5h–7.0h）计算血药残留及对深睡质量 q_eff 的侵蚀，精确划出个人禁咖红线。',
  },
  vandongen: {
    key: 'vandongen',
    shortTag: "Van Dongen '03",
    title: '慢性睡眠剥夺下的主观困倦钝化效应（隐性盲区）',
    citation: 'Van Dongen H. P. A. et al. (2003). Sleep, 26(2), 117–126.',
    equation: 'BlindSpot = (KSS_PVT_eq − KSS_subj) ≥ 1.8  (Lapses: RT > 500ms)',
    role: '连续缺觉者常“以为自己还清醒”，但 15s 微版 PVT 反应时已显著退化；本系统用客观 RT 抓包盲区并修正 L(0)。',
  },
  fsrs5: {
    key: 'fsrs5',
    shortTag: 'FSRS-5 + Sleep',
    title: '幂函数遗忘曲线与睡眠期记忆稳定性巩固方程',
    citation: 'Ye J. et al. (2023–2024) FSRS-5 Open Spaced Repetition; Stickgold (2005).',
    equation: 'R(t, S) = (1 + t/(9·S))^{−1};  dS_mem/dt ∝ q_eff(caf) · η(Alertness)',
    role: '将大脑觉醒度耦合进编码效率 η，并将晚间深睡恢复率耦合进记忆稳定性增长率，定量评估“考场记忆留存”。',
  },
  ekf_s1: {
    key: 'ekf_s1',
    shortTag: 'S¹ Joseph EKF',
    title: '圆周流形 5×5 Joseph 稳定形式扩展卡尔曼滤波',
    citation: 'Julier & Uhlmann (1997); Bar-Shalom (2001) Joseph Covariance Update.',
    equation: 'P_{k|k} = (I−KH)P(I−KH)^T + KRK^T;  Δψ = wrap_{±12}(ψ_obs − ψ̂)',
    role: '在 S¹ 相位流形上对 [ψ, t_{1/2}, τ_d, κ_drain, s_dep] 进行在线贝叶斯更新，持续收窄预测不确定性误差带。',
  },
};

export function ScienceBadge({
  refKey,
  compact = false,
}: {
  refKey: ScienceRefKey;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const item = SCIENCE_REFS[refKey];

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`np-press inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/75 font-mono text-[9.5px] font-medium text-[#585650] hover:border-[#254EDB]/40 hover:text-[#254EDB] ${
          compact ? 'px-1.5 py-0.5' : 'px-2 py-0.5'
        }`}
      >
        <BookOpen className="h-2.5 w-2.5 shrink-0" />
        <span>{item.shortTag}</span>
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-3 backdrop-blur-sm sm:items-center"
        >
          <div className="modal-panel-in np-glass-card w-full max-w-[380px] bg-[#FAF9F6]/95 p-4 text-left shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-black/[0.08] pb-2">
              <div>
                <div className="font-mono text-[10px] font-semibold text-[#254EDB]">
                  SCI.REF · {item.shortTag}
                </div>
                <div className="text-[13px] font-bold text-[#161615]">{item.title}</div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="np-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6C66]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="np-subcard mt-2.5 p-2.5 font-mono text-[10px] leading-relaxed text-[#161615]">
              {item.equation}
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-[#4F4E49]">{item.role}</p>
            <div className="mt-2 text-[10px] text-[#8C8980]">{item.citation}</div>
          </div>
        </div>
      )}
    </span>
  );
}
