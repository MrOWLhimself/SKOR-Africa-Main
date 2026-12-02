import { supabase } from '@/lib/supabase';
import { isOffline, isNetworkDisconnectError } from '@/lib/networkState';

const MAX_MESSAGE = 1200;
const MAX_CONTEXT_BYTES = 6000;
let reporting = false;

const safeText = (value, max = MAX_MESSAGE) => String(value ?? '').slice(0, max);

function safeContext(context = {}) {
  try {
    const sanitized = JSON.parse(JSON.stringify(context, (key, value) => {
      const lowered = String(key).toLowerCase();
      if (lowered.includes('token') || lowered.includes('password') || lowered.includes('secret') || lowered.includes('authorization')) return '[redacted]';
      return value;
    }));
    const raw = JSON.stringify(sanitized);
    return raw.length > MAX_CONTEXT_BYTES ? { truncated: true, preview: raw.slice(0, MAX_CONTEXT_BYTES) } : sanitized;
  } catch {
    return { serialization_error: true };
  }
}

export async function reportPlatformError(error, context = {}) {
  if (reporting) return;
  // Do not try to report connectivity failures over the same dead connection.
  if (isOffline() || isNetworkDisconnectError(error)) return;
  reporting = true;
  try {
    const payload = {
      source: safeText(context.source || 'frontend', 60),
      severity: safeText(context.severity || 'error', 20),
      code: safeText(context.code || error?.code || error?.name || 'UNHANDLED_ERROR', 120),
      message: safeText(error?.message || error || 'Unknown frontend error'),
      route: typeof window !== 'undefined' ? safeText(window.location.pathname + window.location.search, 500) : null,
      function_name: context.function_name ? safeText(context.function_name, 160) : null,
      status_code: Number.isFinite(Number(context.status_code)) ? Number(context.status_code) : null,
      stack: safeText(error?.stack || '', 4000),
      context: safeContext(context),
    };
    await supabase.functions.invoke('public_analytics', { body: { action: 'platform_error', ...payload } });
  } catch {
    // Monitoring must never create a second application failure.
  } finally {
    reporting = false;
  }
}

export function installGlobalObservability() {
  if (typeof window === 'undefined' || window.__skorObservabilityInstalled) return () => {};
  window.__skorObservabilityInstalled = true;

  const onError = (event) => {
    void reportPlatformError(event.error || new Error(event.message || 'Window error'), {
      source: 'frontend',
      code: 'WINDOW_ERROR',
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  };
  const onRejection = (event) => {
    const reason = event.reason instanceof Error ? event.reason : new Error(safeText(event.reason || 'Unhandled promise rejection'));
    void reportPlatformError(reason, { source: 'frontend', code: 'UNHANDLED_REJECTION' });
  };
  const onOffline = () => console.info('[SKOR network] offline mode enabled');
  const onOnline = () => console.info('[SKOR network] connectivity restored');

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('offline', onOffline);
  window.addEventListener('online', onOnline);

  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('online', onOnline);
    window.__skorObservabilityInstalled = false;
  };
}
