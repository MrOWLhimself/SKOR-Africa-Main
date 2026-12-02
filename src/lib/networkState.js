const listeners = new Set();
let installed = false;
let online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
let lastChangedAt = Date.now();

function emit() {
  const snapshot = getNetworkState();
  for (const listener of listeners) {
    try { listener(snapshot); } catch (error) { console.warn('[SKOR network] listener failed', error); }
  }
}

function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('online', () => {
    online = true;
    lastChangedAt = Date.now();
    emit();
  });
  window.addEventListener('offline', () => {
    online = false;
    lastChangedAt = Date.now();
    emit();
  });
}

export function getNetworkState() {
  if (typeof navigator !== 'undefined') online = navigator.onLine !== false;
  return { online, offline: !online, lastChangedAt };
}

export function isOnline() {
  return getNetworkState().online;
}

export function isOffline() {
  return !isOnline();
}

export function subscribeNetworkState(listener) {
  install();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function createOfflineError(operation = 'network request') {
  const error = new Error(`Offline: ${operation} paused until connectivity returns.`);
  error.name = 'SkorOfflineError';
  error.code = 'SKOR_OFFLINE';
  error.isOffline = true;
  return error;
}

export function isNetworkDisconnectError(error) {
  if (!error) return false;
  const text = String(error?.message || error).toLowerCase();
  return error?.code === 'SKOR_OFFLINE' || error?.isOffline === true ||
    text.includes('failed to fetch') || text.includes('networkerror') ||
    text.includes('network request failed') || text.includes('err_internet_disconnected') ||
    text.includes('load failed');
}

export function waitForOnline({ timeoutMs = 30000 } = {}) {
  install();
  if (isOnline()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      resolve(value);
    };
    const unsubscribe = subscribeNetworkState(({ online: nowOnline }) => {
      if (nowOnline) finish(true);
    });
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

install();
