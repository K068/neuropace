import {
  type AppRouter,
  type SubScreenRoute,
  getPrimaryTabMeta,
  getSubScreenTitle,
} from '../../navigation/useAppRouter';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { BackupScreen } from './BackupScreen';
import { BriefingScreen } from './BriefingScreen';
import { IcsSyncScreen } from './IcsSyncScreen';
import { NapEditorScreen } from './NapEditorScreen';
import { OscilloscopeScreen } from './OscilloscopeScreen';
import { SleepEditorScreen } from './SleepEditorScreen';
import { StimulantPluginScreen } from './StimulantPluginScreen';
import { SubScreenHeader } from './SubScreenHeader';
import { TaskCreateScreen } from './TaskCreateScreen';
import { TaskDetailScreen } from './TaskDetailScreen';

interface SubScreenRendererProps {
  route: SubScreenRoute;
  store: NeuroPaceStore;
  router: AppRouter;
  variant: 'mobile' | 'desktop';
}

export function SubScreenRenderer({
  route,
  store,
  router,
  variant,
}: SubScreenRendererProps) {
  const tabMeta = getPrimaryTabMeta(router.activeTab);
  const parentLabel =
    router.stack.length > 1
      ? '上一页'
      : variant === 'mobile'
        ? tabMeta.mobileLabel
        : tabMeta.desktopLabel;
  const title = getSubScreenTitle(route);
  const animClass = router.navDirection === 'pop' ? 'screen-pop-in' : 'screen-push-in';

  return (
    <div key={JSON.stringify(route)} className={`${animClass} flex min-h-full flex-col`}>
      <SubScreenHeader title={title} parentLabel={parentLabel} onBack={router.pop} />

      <div className="flex-1 overflow-y-auto">
        <div className={variant === 'desktop' ? 'mx-auto max-w-[920px] py-2' : 'pb-6'}>
          {route.kind === 'oscilloscope' && <OscilloscopeScreen store={store} router={router} />}
          {route.kind === 'task-detail' && (
            <TaskDetailScreen taskId={route.taskId} store={store} router={router} />
          )}
          {route.kind === 'task-create' && <TaskCreateScreen store={store} router={router} />}
          {route.kind === 'nap-editor' && (
            <NapEditorScreen
              store={store}
              router={router}
              napId={route.napId}
              initialStartHour={route.initialStartHour}
              initialDurationMin={route.initialDurationMin}
            />
          )}
          {route.kind === 'briefing' && <BriefingScreen store={store} />}
          {route.kind === 'stimulant-plugin' && <StimulantPluginScreen store={store} />}
          {route.kind === 'sleep-editor' && <SleepEditorScreen store={store} />}
          {route.kind === 'ics-sync' && <IcsSyncScreen store={store} />}
          {route.kind === 'backup' && <BackupScreen store={store} />}
        </div>
      </div>
    </div>
  );
}
