/* global navigator, window, Notification, atob, setTimeout */
// Web push (standard Web Push + VAPID; no Firebase). Subscribes this browser/device and stores the
// subscription in push_subscriptions so the notification workers can deliver lock-screen alerts.
import { supabase } from '@/lib/supabase';

const ua = () => (typeof navigator !== 'undefined' ? navigator.userAgent : '');
export const isIos = () => /iphone|ipad|ipod/i.test(ua()) || (/macintosh/i.test(ua()) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true);
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

let keyPromise = null;
function publicKey() {
  if (!keyPromise) {
    keyPromise = supabase.functions.invoke('communications-engine?action=push-config', { method: 'GET' })
      .then(({ data, error }) => { if (error || !data?.publicKey) throw new Error('Phone alerts are not available right now. Please try again later.'); return data.publicKey; })
      .catch((e) => { keyPromise = null; throw e; });
  }
  return keyPromise;
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Phone alerts need the installed SKOR app files. Reload the page and try again.')), 8000)),
  ]);
}

/** { supported, reason?, permission, subscribed } */
export async function getPushState() {
  if (!pushSupported()) return { supported: false, reason: isIos() && !isStandalone() ? 'ios-home-screen' : 'unsupported', permission: 'default', subscribed: false };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return { supported: true, permission: Notification.permission, subscribed: !!sub };
}

// The table's platform field names the delivery app type: browser subscriptions are always 'web'.
const os = () => (isIos() ? 'iPhone/iPad' : /android/i.test(ua()) ? 'Android' : 'desktop');
const deviceName = () => {
  const a = ua();
  const browser = /edg\//i.test(a) ? 'Edge' : /chrome|crios/i.test(a) ? 'Chrome' : /firefox|fxios/i.test(a) ? 'Firefox' : /safari/i.test(a) ? 'Safari' : 'Browser';
  return `${browser} on ${os()}`;
};

export async function enablePush(userId) {
  if (!userId) throw new Error('Sign in to turn on phone alerts.');
  if (!pushSupported()) throw new Error(isIos() ? 'On iPhone, add SKOR to your Home Screen first (Share, then Add to Home Screen), open it from there and try again.' : 'This browser does not support phone alerts.');
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Alerts are blocked for SKOR. Allow notifications for skor.africa in your browser settings, then try again.');
  const reg = await registration();
  const serverKey = keyBytes(await publicKey());
  let sub = await reg.pushManager.getSubscription();
  const freshDevice = !sub;
  // A subscription made with an older server key can never receive pushes (VapidPkHashMismatch): replace it.
  if (sub && !sameKey(sub.options?.applicationServerKey, serverKey)) {
    await supabase.from('push_subscriptions').update({ is_active: false, updated_at: new Date().toISOString() }).eq('provider', 'webpush').eq('token', JSON.stringify(sub.toJSON()));
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
  const token = JSON.stringify(sub.toJSON());
  const now = new Date().toISOString();
  const { error } = await supabase.from('push_subscriptions').upsert(
    { user_id: userId, provider: 'webpush', token, platform: 'web', device_name: deviceName(), app_version: 'web', is_active: true, last_seen_at: now, updated_at: now },
    { onConflict: 'provider,token' },
  );
  if (error) throw error;
  // Make sure the account-level switch is on, so alerts are not filtered out.
  // When someone turns alerts on for a new device they want the match itself, not only the final score, so goals,
  // kick-off and half time are switched on too. They can switch live alerts off on the notifications page.
  await supabase.from('notification_preferences').upsert({ user_id: userId, web_push: true, ...(freshDevice ? { push_live: true } : {}), updated_at: now }, { onConflict: 'user_id' });
  return true;
}

function sameKey(a, b) {
  if (!a || !b) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** On app start: if this device already allowed alerts, make sure its subscription uses the current key and is stored. Silent. */
export async function healPush(userId) {
  try {
    if (!userId || !pushSupported() || Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !(await reg.pushManager.getSubscription())) return false;
    return await enablePush(userId);
  } catch { return false; }
}

export async function disablePush() {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  const token = JSON.stringify(sub.toJSON());
  await supabase.from('push_subscriptions').update({ is_active: false, updated_at: new Date().toISOString() }).eq('provider', 'webpush').eq('token', token);
  await sub.unsubscribe();
}
