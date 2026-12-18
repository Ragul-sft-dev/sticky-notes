import { supabase } from './supabase';

export interface PushDiagnostics {
  supported: boolean;
  isStandalonePwa: boolean;
  isIos: boolean;
  permission: NotificationPermission | 'unsupported';
  hasVapidKey: boolean;
  isSubscribedLocally: boolean;
  currentEndpoint: string | null;
  maxNotificationActions: number;
}

export function getVapidPublicKey(): string {
  return (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() || '';
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function detectDeviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone PWA';
  if (/iPad/i.test(ua)) return 'iPad PWA';
  if (/Android/i.test(ua)) return 'Android Browser';
  if (/Edg\//i.test(ua)) return 'Desktop Edge';
  if (/Chrome\//i.test(ua)) return 'Desktop Chrome';
  if (/Firefox\//i.test(ua)) return 'Desktop Firefox';
  if (/Safari\//i.test(ua)) return 'Desktop Safari';
  return 'Web Browser';
}

export function isIosDevice(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isRunningAsStandalonePwa(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

export async function getPushDiagnostics(): Promise<PushDiagnostics> {
  const isIos = isIosDevice();
  const isStandalonePwa = isRunningAsStandalonePwa();
  const hasSw = 'serviceWorker' in navigator;
  const hasPush = 'PushManager' in window;
  const hasNotif = 'Notification' in window;
  const supported = hasSw && hasPush && hasNotif;
  const permission: NotificationPermission | 'unsupported' = hasNotif
    ? Notification.permission
    : 'unsupported';

  let isSubscribedLocally = false;
  let currentEndpoint: string | null = null;

  if (supported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          isSubscribedLocally = true;
          currentEndpoint = sub.endpoint;
        }
      }
    } catch {
      // ignore read errors
    }
  }

  const maxNotificationActions =
    hasNotif && 'maxActions' in Notification && typeof (Notification as { maxActions?: number }).maxActions === 'number'
      ? (Notification as { maxActions: number }).maxActions
      : 0;

  return {
    supported,
    isStandalonePwa,
    isIos,
    permission,
    hasVapidKey: Boolean(getVapidPublicKey()),
    isSubscribedLocally,
    currentEndpoint,
    maxNotificationActions,
  };
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported in this browser.');
  }
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function subscribeCurrentDeviceToPush(userId: string): Promise<string> {
  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey) {
    throw new Error('Missing VITE_VAPID_PUBLIC_KEY in environment configuration.');
  }

  if (isIosDevice() && !isRunningAsStandalonePwa()) {
    throw new Error(
      'On iPhone/iPad, open Share -> "Add to Home Screen" first, then open Sticknotes from the Home Screen icon to enable push.',
    );
  }

  if (!('Notification' in window) || !('PushManager' in window)) {
    throw new Error('Web Push notifications are not supported by this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission is blocked. Enable notifications for this site in your browser/device settings.'
        : 'Notification permission was dismissed.',
    );
  }

  const registration = await registerServiceWorker();
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const subJson = subscription.toJSON();
  const p256dh = subJson.keys?.p256dh;
  const auth = subJson.keys?.auth;

  if (!subJson.endpoint || !p256dh || !auth) {
    throw new Error('Browser returned an incomplete push subscription.');
  }

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: subJson.endpoint,
      p256dh,
      auth,
      device_label: detectDeviceLabel(),
      user_agent: navigator.userAgent.slice(0, 300),
    },
    { onConflict: 'endpoint' },
  );

  if (error) {
    throw new Error(`Failed to save subscription: ${error.message}`);
  }

  return subJson.endpoint;
}

export async function unsubscribeCurrentDevice(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;

  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
}
