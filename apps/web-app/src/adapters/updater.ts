import { Capacitor } from '@capacitor/core';
import { fetchWithApiFallback } from './api-client';

export const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.3.2';
export const DIRECT_UPDATER_ENABLED = import.meta.env.VITE_ENABLE_DIRECT_UPDATER !== 'false';

export interface RemoteUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  notes: string;
  downloadUrl: string;
  sha256?: string;
  mandatory?: boolean;
  platform: 'android' | 'desktop' | 'web';
}

export function detectRuntimePlatform(): 'android' | 'desktop' | 'web' {
  if (Capacitor.isNativePlatform()) return 'android';
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) return 'desktop';
  return 'web';
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) > (pb[i] ?? 0)) return 1;
    if ((pa[i] ?? 0) < (pb[i] ?? 0)) return -1;
  }
  return 0;
}

export async function checkRemoteUpdate(): Promise<RemoteUpdateInfo | null> {
  if (!DIRECT_UPDATER_ENABLED || !navigator.onLine) return null;
  const platform = detectRuntimePlatform();
  const target = platform === 'desktop' ? 'desktop' : 'android';

  try {
    const res = await fetchWithApiFallback(`/api/updates/latest?platform=${target}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      available?: boolean;
      version?: string;
      notes?: string;
      downloadUrl?: string;
      sha256?: string;
      mandatory?: boolean;
    };
    if (!data.available || !data.version || !data.downloadUrl) return null;

    const hasUpdate = compareSemver(data.version, APP_VERSION) > 0;
    return {
      hasUpdate,
      currentVersion: APP_VERSION,
      latestVersion: data.version,
      notes: data.notes || 'Améliorations et correctifs de stabilité.',
      downloadUrl: data.downloadUrl,
      sha256: data.sha256,
      mandatory: data.mandatory,
      platform,
    };
  } catch {
    return null;
  }
}
