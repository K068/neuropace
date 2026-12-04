import { AbilityConstant, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { display, window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0000;

export default class EntryAbility extends UIAbility {
  private syncAvoidAreas(win: window.Window): void {
    try {
      const sysArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const navArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      let density = 3;
      try {
        density = display.getDefaultDisplaySync().densityPixels || 3;
      } catch (_densityErr) {
        density = 3;
      }
      const topVp = Math.max(0, Math.round(sysArea.topRect.height / density));
      const bottomVp = Math.max(0, Math.round(navArea.bottomRect.height / density));
      AppStorage.setOrCreate('npSafeTopVp', topVp);
      AppStorage.setOrCreate('npSafeBottomVp', bottomVp);
    } catch (err) {
      hilog.warn(DOMAIN, 'NeuroPace', 'Failed to read avoid area: %{public}s', JSON.stringify(err));
    }
  }

  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    try {
      this.context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT);
    } catch (err) {
      hilog.warn(DOMAIN, 'NeuroPace', 'Failed to set light color mode: %{public}s', JSON.stringify(err));
    }
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.getMainWindow((err, win) => {
      if (err && err.code) {
        hilog.error(DOMAIN, 'NeuroPace', 'Failed to get main window: %{public}s', JSON.stringify(err));
        return;
      }

      win.setWindowLayoutFullScreen(true).catch((e: BusinessError) => {
        hilog.warn(DOMAIN, 'NeuroPace', 'setWindowLayoutFullScreen error: %{public}s', e.message);
      });

      win.setWindowSystemBarProperties({
        statusBarColor: '#00000000',
        statusBarContentColor: '#161615',
        navigationBarColor: '#00000000',
        navigationBarContentColor: '#161615'
      }).catch((e: BusinessError) => {
        hilog.warn(DOMAIN, 'NeuroPace', 'setWindowSystemBarProperties error: %{public}s', e.message);
      });

      this.syncAvoidAreas(win);
      win.on('avoidAreaChange', () => {
        this.syncAvoidAreas(win);
      });
    });

    windowStage.loadContent('pages/Index', (err) => {
      if (err && err.code) {
        hilog.error(DOMAIN, 'NeuroPace', 'Failed to load Index: %{public}s', JSON.stringify(err));
      }
    });
  }
}
