import {
  CalendarSync,
  Camera,
  ChevronRight,
  Coffee,
  Cpu,
  Database,
  FileText,
  Moon,
  Siren,
  Sparkles,
  User,
  Users,
  Zap,
} from 'lucide-react';
import type { AppRouter } from '../navigation/useAppRouter';
import type { NeuroPaceStore } from '../state/useNeuroPaceStore';
import { formatClock, formatLocalDateWithWeekday } from '../utils/timeFormat';

interface ProfileScreenProps {
  store: NeuroPaceStore;
  router: AppRouter;
}

export function ProfileScreen({ store, router }: ProfileScreenProps) {
  const { input, output } = store;
  const firstSleep = input.sleepBlocks[0];
  const sleepDur = firstSleep ? firstSleep.end - firstSleep.start : 7.5;

  const menuRows = [
    {
      key: 'pvt-lab',
      icon: Zap,
      iconColor: '#FF4D00',
      title: '15 秒微版 PVT 疲劳盲区听诊',
      sub: '毫秒级反应时实测 + 可选端侧眼部感知 + EKF 误差带收敛',
      badge: '展位王牌',
      onClick: () => router.push({ kind: 'pvt-lab' }),
    },
    {
      key: 'icu-rescue',
      icon: Siren,
      iconColor: '#FF4D00',
      title: '凌晨熬夜破防 ICU 急救',
      sub: '平行宇宙双线对比：盲目硬扛 vs 晨光/分次咖啡/20m泄压',
      badge: '熬夜止损',
      onClick: () => router.push({ kind: 'icu-rescue' }),
    },
    {
      key: 'team-resonance',
      icon: Users,
      iconColor: '#1F7A5C',
      title: '赛队 / 寝室脑力共振合盘',
      sub: '零隐私 NP1 短码寻优，找全员无课且算力≥70%黄金窗口',
      badge: '团队合盘',
      onClick: () => router.push({ kind: 'team-resonance' }),
    },
    {
      key: 'vlm-scanner',
      icon: Camera,
      iconColor: '#254EDB',
      title: '拍茶咖识隐形咖啡因 / 拍课表',
      sub: '霸王茶姬/瑞幸/教务课表截图结构化识别',
      badge: '多模态',
      onClick: () => router.push({ kind: 'vlm-scanner' }),
    },
    {
      key: 'ai-tactical',
      icon: Cpu,
      iconColor: '#161615',
      title: 'AI 三明治战术指令舱',
      sub: '5步透明思考链 + 零幻觉红线校验',
      badge: '三明治',
      onClick: () => router.push({ kind: 'ai-tactical' }),
    },
    {
      key: 're-onboard',
      icon: Sparkles,
      iconColor: '#1F7A5C',
      title: '重新做一次作息小调查',
      sub: '约 1 分钟动态问卷，重新校准你的日常精力节奏',
      badge: '重新测试',
      onClick: () => store.reopenOnboarding(),
    },
    {
      key: 'sleep-editor',
      icon: Moon,
      iconColor: '#254EDB',
      title: '作息与睡眠调整',
      sub: '修改最近三晚计划几点睡、睡多久',
      badge: `${formatClock(output.tonightBedtimeDeadline.latestBedHour)} 前睡`,
      onClick: () => router.push({ kind: 'sleep-editor' }),
    },
    {
      key: 'stimulant-plugin',
      icon: Coffee,
      iconColor: '#B45309',
      title: '提神饮品设置（咖啡/茶/奶茶）',
      sub: '默认关闭，开启后提醒你几点前喝完不失眠',
      badge: input.stimulantPlugin.enabled
        ? `已开启 · ${input.stimulantPlugin.drinks.length} 杯`
        : '未开启',
      onClick: () => router.push({ kind: 'stimulant-plugin' }),
    },
    {
      key: 'briefing',
      icon: FileText,
      iconColor: '#1F7A5C',
      title: '今日精力总结与复制',
      sub: '生成今日状态建议，一键复制给 AI 助手',
      badge: '查看总结',
      onClick: () => router.push({ kind: 'briefing' }),
    },
    {
      key: 'ics-sync',
      icon: CalendarSync,
      iconColor: '#254EDB',
      title: '日历课表导入导出',
      sub: '导入课表作为固定日程，或导出到系统日历',
      badge: `${input.tasks.filter((t) => t.is_fixed).length} 项固定`,
      onClick: () => router.push({ kind: 'ics-sync' }),
    },
    {
      key: 'backup',
      icon: Database,
      iconColor: '#161615',
      title: '数据备份与重置',
      sub: '导出或恢复你的作息习惯记录，或重新开始',
      badge: '备份',
      onClick: () => router.push({ kind: 'backup' }),
    },
  ];

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 个人作息名片 */}
      <section className="np-glass-card p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#161615] text-[#FAF9F6] shadow-xs">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-bold text-[#161615]">我的作息名片</h2>
              <span className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[10.5px] font-medium text-[#6E6C66] tabular-nums">
                {formatLocalDateWithWeekday(store.systemClock)}
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-[#6E6C66] tabular-nums">
              最熟睡约 {formatClock(input.memoryStore.params.phi)} · 平时睡{' '}
              {sleepDur.toFixed(1)} 小时 · 了解度 {input.memoryStore.maturityScore.toFixed(0)}%
            </p>
          </div>
        </div>
      </section>

      {/* 分组功能菜单 */}
      <section className="np-glass-card overflow-hidden divide-y divide-black/[0.06]">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.key}
              type="button"
              onClick={row.onClick}
              className="np-press group flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-black/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.045]">
                  <Icon className="h-4 w-4" style={{ color: row.iconColor }} />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#161615]">{row.title}</div>
                  <div className="truncate text-[11px] text-[#6E6C66]">{row.sub}</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[10.5px] font-medium text-[#6E6C66] tabular-nums">
                  {row.badge}
                </span>
                <ChevronRight className="h-4 w-4 text-[#8C8980] transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}
