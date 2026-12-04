import { webview } from '@kit.ArkWeb';
import { pasteboard } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const APP_ORIGIN = 'https://app.neuropace.local';
const DOMAIN = 0x0000;

interface SafeAreaPayload {
  top: number;
  bottom: number;
}

class HarmonyJsBridge {
  private readSafeArea: () => SafeAreaPayload;
  private updateBackState: (canGoBack: boolean) => void;

  constructor(
    readSafeArea: () => SafeAreaPayload,
    updateBackState: (canGoBack: boolean) => void
  ) {
    this.readSafeArea = readSafeArea;
    this.updateBackState = updateBackState;
  }

  copyText(text: string): boolean {
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
      const sysBoard = pasteboard.getSystemPasteboard();
      sysBoard.setDataSync(data);
      return true;
    } catch (err) {
      hilog.warn(DOMAIN, 'NeuroPace', 'pasteboard copyText failed: %{public}s', JSON.stringify(err));
      return false;
    }
  }

  getSafeArea(): string {
    return JSON.stringify(this.readSafeArea());
  }

  setCanGoBack(canGoBack: boolean): void {
    this.updateBackState(Boolean(canGoBack));
  }
}

function getMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return 'text/html';
  }
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
    return 'application/javascript';
  }
  if (lower.endsWith('.css')) {
    return 'text/css';
  }
  if (lower.endsWith('.json')) {
    return 'application/json';
  }
  if (lower.endsWith('.png')) {
    return 'image/png';
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (lower.endsWith('.svg')) {
    return 'image/svg+xml';
  }
  if (lower.endsWith('.woff2')) {
    return 'font/woff2';
  }
  if (lower.endsWith('.woff')) {
    return 'font/woff';
  }
  if (lower.endsWith('.ttf')) {
    return 'font/ttf';
  }
  return 'application/octet-stream';
}

@Entry
@Component
struct Index {
  private webController: webview.WebviewController = new webview.WebviewController();

  @StorageProp('npSafeTopVp') @Watch('onSafeAreaChanged') safeTopVp: number = 0;
  @StorageProp('npSafeBottomVp') @Watch('onSafeAreaChanged') safeBottomVp: number = 0;
  private canWebGoBack: boolean = false;

  private jsBridge: HarmonyJsBridge = new HarmonyJsBridge(
    (): SafeAreaPayload => {
      return {
        top: this.safeTopVp,
        bottom: this.safeBottomVp
      };
    },
    (canGoBack: boolean): void => {
      this.canWebGoBack = canGoBack;
    }
  );

  private pushSafeAreaToWeb(): void {
    const js = `document.documentElement.style.setProperty('--np-safe-top', '${this.safeTopVp}px');` +
      `document.documentElement.style.setProperty('--np-safe-bottom', '${this.safeBottomVp}px');`;
    try {
      this.webController.runJavaScript(js);
    } catch (_err) {
      // Ignore before WebView page finishes initializing
    }
  }

  onSafeAreaChanged(): void {
    this.pushSafeAreaToWeb();
  }

  onBackPress(): boolean {
    if (this.canWebGoBack) {
      try {
        this.webController.runJavaScript(
          'if (window.__NEUROPACE_HANDLE_BACK__) { window.__NEUROPACE_HANDLE_BACK__(); }'
        );
      } catch (_err) {
        // Ignore JS dispatch failure
      }
      return true;
    }
    try {
      if (this.webController.accessBackward()) {
        this.webController.backward();
        return true;
      }
    } catch (_err) {
      // Fall through to system back behavior
    }
    return false;
  }

  build() {
    Column() {
      Web({
        src: `${APP_ORIGIN}/index.html`,
        controller: this.webController
      })
        .width('100%')
        .height('100%')
        .backgroundColor('#EFEEE8')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .mixedMode(MixedMode.Compatible)
        .javaScriptProxy({
          object: this.jsBridge,
          name: '__NEUROPACE_HARMONY__',
          methodList: ['copyText', 'getSafeArea', 'setCanGoBack'],
          controller: this.webController
        })
        .onInterceptRequest((event) => {
          if (!event || !event.request) {
            return null;
          }
          const reqUrl = event.request.getRequestUrl();
          if (!reqUrl.startsWith(APP_ORIGIN)) {
            return null;
          }

          let relPath = reqUrl.slice(APP_ORIGIN.length).split('?')[0].split('#')[0];
          if (relPath === '' || relPath === '/') {
            relPath = 'index.html';
          } else if (relPath.startsWith('/')) {
            relPath = relPath.slice(1);
          }

          try {
            const rawBytes = getContext(this).resourceManager.getRawFileContentSync(`web/${relPath}`);
            const buf = rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength);
            const response = new WebResourceResponse();
            response.setResponseData(buf);
            response.setResponseEncoding('utf-8');
            response.setResponseMimeType(getMimeType(relPath));
            response.setResponseCode(200);
            response.setReasonMessage('OK');
            response.setResponseIsReady(true);
            return response;
          } catch (_err) {
            return null;
          }
        })
        .onPageEnd(() => {
          this.pushSafeAreaToWeb();
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#EFEEE8')
  }
}
