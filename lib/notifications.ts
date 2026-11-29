import { z } from 'zod';
export const DEVICE_KEY = 'in-between.push-device.v1',
  LOCAL_KEY = 'in-between.local-notifications.v1';
export const deviceSchema = z.object({ id: z.uuid(), token: z.string().regex(/^[a-f0-9]{64}$/i) });
export const configSchema = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false), publicKey: z.null() }),
  z.object({ enabled: z.literal(true), publicKey: z.string().regex(/^[A-Za-z0-9_-]{87}$/) }),
]);
export const queuedSchema = z.object({ queued: z.number().int().nonnegative() });
export const ownerSchema = z.object({ ownerEnabled: z.boolean() });
export function notificationPath(path: string) {
  return path.startsWith('/') &&
    !path.startsWith('//') &&
    !/[\\\u0000-\u0020\u007f]/.test(path) &&
    path.length <= 500
    ? path
    : '/observatory';
}
export function serverKey(raw: string) {
  const s = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Invalid notification key');
  return bytes;
}
export function notificationSupport() {
  return typeof window === 'undefined' ||
    !window.isSecureContext ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
    ? 'Web Push needs HTTPS and a supported browser. Current Firefox and Chrome are recommended.'
    : null;
}
export async function showLocalNotification(title: string, body: string) {
  try {
    if (
      notificationSupport() ||
      Notification.permission !== 'granted' ||
      localStorage.getItem(LOCAL_KEY) !== 'enabled'
    )
      return;
    const worker = await navigator.serviceWorker.getRegistration('/');
    await worker?.showNotification(title, {
      body,
      tag: 'in-between-focus',
      data: { url: '/observatory' },
    });
  } catch {
    /* Completion is also retained in the private local inbox. */
  }
}
