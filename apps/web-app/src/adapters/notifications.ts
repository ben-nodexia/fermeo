import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type NotifPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

const ANDROID_CHANNEL_ID = 'fermeo_alerts';
let androidChannelReady = false;
let nextAndroidNotifId = Math.floor(Date.now() % 1000000);

function isDesktopTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

export async function registerWebServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNativeAndroid() || isDesktopTauri()) return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (!isNativeAndroid() || androidChannelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: ANDROID_CHANNEL_ID,
      name: 'Alertes & Activité Ferméo',
      description: 'Notifications temps réel des ventes, stocks, soins et alertes urgentes de votre ferme.',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    androidChannelReady = true;
  } catch {
    // Ignore si déjà créé
  }
}

export async function getSystemNotificationPermission(): Promise<NotifPermissionState> {
  if (isNativeAndroid()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'unsupported';
    }
  }
  if (isDesktopTauri()) return 'granted';
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'prompt';
}

export async function requestSystemNotificationPermission(): Promise<NotifPermissionState> {
  if (isNativeAndroid()) {
    try {
      await ensureAndroidChannel();
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'unsupported';
    }
  }
  if (isDesktopTauri()) return 'granted';
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    await registerWebServiceWorker();
    const res = await Notification.requestPermission();
    if (res === 'granted') return 'granted';
    if (res === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function sendSystemNotification(title: string, body: string, tag?: string): Promise<boolean> {
  const pref = localStorage.getItem('fermeo_notifications_enabled');
  if (pref === 'false') return false;

  if (isNativeAndroid()) {
    try {
      await ensureAndroidChannel();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      nextAndroidNotifId = (nextAndroidNotifId + 1) % 2000000000;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nextAndroidNotifId,
            title,
            body,
            channelId: ANDROID_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 200) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (isDesktopTauri()) {
    try {
      const tauri = (window as unknown as {
        __TAURI_INTERNALS__?: { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
      }).__TAURI_INTERNALS__;
      if (tauri) {
        await tauri.invoke('send_desktop_notification', { title, body });
        return true;
      }
    } catch {
      // Fallback WebView2
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            tag: tag || `fermeo-${Date.now()}`,
          });
          return true;
        }
      }
      new Notification(title, { body, icon: '/icon-192.png', tag });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
