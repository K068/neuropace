import { Clipboard } from '@capacitor/clipboard';
import { StatusBar, Style } from '@capacitor/status-bar';

export type PlatformRuntime = 'web' | 'tauri' | 'capacitor';

export function getPlatformRuntime(): PlatformRuntime {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as Record<string, unknown>;
  if ('__TAURI_INTERNALS__' in win || '__TAURI__' in win) return 'tauri';
  if ('Capacitor' in win) return 'capacitor';
  return 'web';
}

export async function initNativeShell(): Promise<void> {
  if (getPlatformRuntime() !== 'capacitor') return;
  try {
    await StatusBar.setStyle({ style: Style.Light });
  } catch {
    // Ignore on unsupported WebViews or preview browsers
  }
  try {
    await StatusBar.setBackgroundColor({ color: '#FAF9F6' });
  } catch {
    // Android-only background color call safely ignored on iOS
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (getPlatformRuntime() === 'capacitor') {
    try {
      await Clipboard.write({ string: text });
      return true;
    } catch {
      // Fallback to Web Clipboard API below
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
