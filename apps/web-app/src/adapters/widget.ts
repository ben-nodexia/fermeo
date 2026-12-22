import { Capacitor, registerPlugin } from '@capacitor/core';

export interface WidgetSnapshot {
  farmName: string;
  salesText: string;
  expensesText: string;
  netText: string;
  alertsText: string;
  syncText: string;
}

interface FermeoWidgetNative {
  update(opts: WidgetSnapshot): Promise<{ ok: boolean }>;
}

const FermeoWidget = registerPlugin<FermeoWidgetNative>('FermeoWidget');

export function isAndroidWidgetSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isDesktopWidgetSupported(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function pushAndroidHomeWidget(snapshot: WidgetSnapshot): Promise<boolean> {
  if (!isAndroidWidgetSupported()) return false;
  try {
    await FermeoWidget.update(snapshot);
    return true;
  } catch {
    return false;
  }
}

export async function setWindowsMiniWidgetMode(compact: boolean): Promise<boolean> {
  if (!isDesktopWidgetSupported()) return false;
  try {
    const tauri = (window as unknown as {
      __TAURI_INTERNALS__?: { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
    }).__TAURI_INTERNALS__;
    if (!tauri) return false;
    await tauri.invoke('set_desktop_widget_mode', { compact });
    return true;
  } catch {
    return false;
  }
}
