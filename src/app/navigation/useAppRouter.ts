import { useCallback, useState } from 'react';

export type PrimaryTab = 'today' | 'schedule' | 'calibrate' | 'profile';
export type NavDirection = 'push' | 'pop' | 'tab';

export type SubScreenRoute =
  | { kind: 'oscilloscope' }
  | { kind: 'task-detail'; taskId: string }
  | { kind: 'task-create' }
  | { kind: 'nap-editor'; napId?: string; initialStartHour?: number; initialDurationMin?: number }
  | { kind: 'briefing' }
  | { kind: 'stimulant-plugin' }
  | { kind: 'sleep-editor' }
  | { kind: 'ics-sync' }
  | { kind: 'backup' }
  | { kind: 'ai-tactical' }
  | { kind: 'vlm-scanner' }
  | { kind: 'pvt-lab' }
  | { kind: 'icu-rescue' }
  | { kind: 'team-resonance' };

export const PRIMARY_TABS: Array<{
  id: PrimaryTab;
  mobileLabel: string;
  desktopLabel: string;
  subtitle: string;
}> = [
  { id: 'today', mobileLabel: '今日', desktopLabel: '今日状态', subtitle: '看看现在状态与建议' },
  { id: 'schedule', mobileLabel: '日程', desktopLabel: '日程安排', subtitle: '把难事放进精力最好的时候' },
  { id: 'calibrate', mobileLabel: '反馈', desktopLabel: '状态反馈', subtitle: '记录真实感受，越用越准' },
  { id: 'profile', mobileLabel: '我的', desktopLabel: '我的', subtitle: '作息偏好、饮品与数据' },
];

export function getPrimaryTabMeta(tab: PrimaryTab) {
  return PRIMARY_TABS.find((t) => t.id === tab) ?? PRIMARY_TABS[0];
}

export function getSubScreenTitle(route: SubScreenRoute): string {
  switch (route.kind) {
    case 'oscilloscope':
      return '未来三天精力曲线';
    case 'task-detail':
      return '日程详情与调整';
    case 'task-create':
      return '新建日程';
    case 'nap-editor':
      return '自定义小睡计划';
    case 'briefing':
      return '今日精力总结';
    case 'stimulant-plugin':
      return '提神饮品设置';
    case 'sleep-editor':
      return '作息与睡眠调整';
    case 'ics-sync':
      return '日历课表导入导出';
    case 'backup':
      return '数据备份与重置';
    case 'ai-tactical':
      return 'AI 三明治战术排雷';
    case 'vlm-scanner':
      return '拍茶咖与课表识别';
    case 'pvt-lab':
      return '15 秒疲劳盲区听诊';
    case 'icu-rescue':
      return '熬夜破防 ICU 急救';
    case 'team-resonance':
      return '赛队脑力共振合盘';
  }
}

export function useAppRouter(initialTab: PrimaryTab = 'today') {
  const [activeTab, setActiveTab] = useState<PrimaryTab>(initialTab);
  const [stack, setStack] = useState<SubScreenRoute[]>([]);
  const [navDirection, setNavDirection] = useState<NavDirection>('tab');

  const switchTab = useCallback((tab: PrimaryTab) => {
    setNavDirection('tab');
    setActiveTab(tab);
    setStack([]);
  }, []);

  const push = useCallback((route: SubScreenRoute) => {
    setNavDirection('push');
    setStack((prev) => [...prev, route]);
  }, []);

  const pop = useCallback(() => {
    setNavDirection('pop');
    setStack((prev) => prev.slice(0, -1));
  }, []);

  const popToRoot = useCallback(() => {
    setNavDirection('pop');
    setStack([]);
  }, []);

  const currentSubScreen = stack.length > 0 ? stack[stack.length - 1] : null;

  return {
    activeTab,
    stack,
    navDirection,
    currentSubScreen,
    switchTab,
    push,
    pop,
    popToRoot,
  };
}

export type AppRouter = ReturnType<typeof useAppRouter>;
