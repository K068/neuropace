import type { BehavioralAnchorKind, ChronotypeParams } from '../../core';
import { formatClock } from './timeFormat';

export function formatFriendlyCalibrationCopy(
  kind: BehavioralAnchorKind,
  nextParams: ChronotypeParams,
  usedCaffeineBranch: boolean
): { summary: string; explanation: string } {
  const sleepPeakClock = formatClock(nextParams.phi);
  const wakeWindowClock = formatClock(nextParams.phi + 4.8);

  switch (kind) {
    case 'sleep_onset_over_30m':
      if (usedCaffeineBranch) {
        return {
          summary: '已调慢晚间提神饮品代谢估算',
          explanation:
            '系统判断昨晚睡不着与提神饮品残留有关：之后会提前提醒你的咖啡/茶饮截止时间，帮你在睡前顺利放松。',
        };
      }
      return {
        summary: '已将作息节律微调得更贴近你的习惯',
        explanation: `没喝提神饮品也翻来覆去睡不着，说明你的自然困意比平时来得晚一些：系统已重新对齐你的入睡节奏（最熟睡约在 ${sleepPeakClock}），之后会按新的节律给建议。`,
      };

    case 'afternoon_focus_crash':
      return {
        summary: '已记住你下午容易犯困',
        explanation:
          '已为你记下下午精力掉得比较快：接下来排程时，系统会自动把最费脑子的事移出下午犯困时段，并优先给你预留 20 分钟午间小睡来回血。',
      };

    case 'nap_groggy_over_20m':
      return {
        summary: '已调整午睡时长建议（控制在 20 分钟内）',
        explanation:
          '醒来头昏沉通常是睡进了深睡眠：之后系统只会建议你小睡 15 到 20 分钟，让你既能提神又不会越睡越晕。',
      };

    case 'nap_refreshed':
      return {
        summary: '已记住短睡对你很管用',
        explanation:
          '20 分钟短睡能帮你快速恢复状态：以后遇上日程空档或下午略疲惫时，系统会更积极地提醒你安排一次短休。',
      };

    case 'woke_before_alarm':
      return {
        summary: `已对齐自然醒节律（最佳起床后高峰约 ${wakeWindowClock}）`,
        explanation:
          '闹钟响前自然醒说明你的作息和身体节奏配合得很好：系统已记住这个习惯，并相应减轻了近期的缺觉估算。',
      };

    case 'midnight_second_wind':
      return {
        summary: '已适配你的夜间清醒习惯',
        explanation: `半夜反而精神说明你偏晚睡型作息：系统已把你的作息节奏顺延对齐（最熟睡约在 ${sleepPeakClock}），并同步微调明天的精力高峰时段。`,
      };
  }
}

export function sanitizeUiText(text: string): string {
  return text
    .replace(/【NeuroPace 个人生理状态简报\s*·\s*([^】]+)】/g, '【今日作息与精力总结 · $1】')
    .replace(/NeuroPace 个人生理状态简报/g, '今日作息与精力总结')
    .replace(/个人认知算力/g, '当前精力')
    .replace(/脑力算力/g, '精力')
    .replace(/认知算力/g, '精力')
    .replace(/均算力/g, '平均精力')
    .replace(/算力/g, '精力')
    .replace(/预测误差带\s*±(\d+(?:\.\d+)?)%/g, '上下浮动约 $1%')
    .replace(/（±(\d+(?:\.\d+)?)%）/g, '（上下浮动约 $1%）')
    .replace(/±(\d+(?:\.\d+)?)%/g, '上下浮动约 $1%')
    .replace(/个人记忆成熟度/g, '了解程度')
    .replace(/个体半衰期/g, '咖啡代谢速度')
    .replace(/半衰期/g, '代谢速度')
    .replace(/慢性睡眠债基线\s*L\(0\)/g, '近期缺觉程度')
    .replace(/慢性睡眠债\s*L\(0\)/g, '近期缺觉程度')
    .replace(/慢性睡眠债/g, '近期缺觉程度')
    .replace(/L\(0\)/g, '近期缺觉程度')
    .replace(/耗能斜率\s*κ_drain/g, '精力消耗速度')
    .replace(/κ_drain/g, '精力消耗速度')
    .replace(/昼夜节律最低谷/g, '最容易犯困的深夜时段')
    .replace(/内源相位\s*ψ/g, '个人作息节奏')
    .replace(/相位偏移/g, '作息节奏变化')
    .replace(/节律相位/g, '作息节奏')
    .replace(/相位\s*ψ/g, '作息节奏')
    .replace(/ψ\s*=/g, '最熟睡约 ')
    .replace(/相位/g, '作息节奏')
    .replace(/\bWMZ\b/g, '睡前清醒段')
    .replace(/（WMZ）/g, '')
    .replace(/个人咖啡代谢速度\s*t₁\/₂=([\d.]+)h/g, '你的咖啡代谢约 $1 小时')
    .replace(/t₁\/₂=([\d.]+)h/g, '约 $1 小时')
    .replace(/t₁\/₂/g, '代谢时间')
    .replace(/t½/g, '代谢时间')
    .replace(/R_C/g, '作息起伏')
    .replace(/σ_ψ/g, '预测浮动范围')
    .replace(/is_fixed/g, '固定日程')
    .replace(/锁定日程缝隙/g, '日程空档')
    .replace(/锁定日程/g, '固定日程')
    .replace(/不可移动锚点|课程锚点|锁锚点|锁定锚点|行为锚点|锚点/g, '固定日程')
    .replace(/清醒峰区/g, '精力高峰期')
    .replace(/睡眠驱动力/g, '夜间困意')
    .replace(/睡眠惰性断崖|睡眠惰性|惰性/g, '醒后发懵')
    .replace(/最晚入睡红线/g, '建议最晚入睡时间')
    .replace(/安全截止线|截断红线/g, '建议最晚饮用时间')
    .replace(/时间红线/g, '时间建议')
    .replace(/红线/g, '时间线')
    .replace(/待办错配排雷/g, '疲劳时段提醒')
    .replace(/错配预警|错配风险/g, '时段不太合适')
    .replace(/缝隙小睡补丁/g, '午间短睡建议')
    .replace(/（不要更改已锁定时间和红线数字）/g, '（请保留固定日程时间和建议入睡时间）')
    .replace(/NeuroPace 确定性生理数据与时间建议为硬约束/g, '以上作息状态与入睡建议为前提')
    .replace(/NeuroPace 确定性生理数据与时间红线为硬约束/g, '以上作息状态与入睡建议为前提')
    .replace(/FSRS-5|FSRS/g, '复习记忆')
    .replace(/CYP1A2\s*/g, '')
    .replace(/PK\/PD\s*/g, '')
    .replace(/Van Dongen\s*/g, '')
    .replace(/Borbély\s*/g, '')
    .replace(/McCauley\s*/g, '')
    .replace(/\bKSS\s*([\d.]+)/g, '困意 $1 级')
    .replace(/\bEKF\b/g, '个人预测模型')
    .replace(/\bPVT\b/g, '反应力测试')
    .replace(/沙盒/g, '作息助手')
    .replace(/置信收敛|误差带/g, '预测准确度')
    .replace(/(\d+)\s*m(?![a-zA-Z])/g, '$1 分钟')
    .replace(/(\d+(?:\.\d+)?)\s*h(?![a-zA-Z])/g, '$1 小时');
}
