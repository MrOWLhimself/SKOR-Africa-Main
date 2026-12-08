// Turn raw network and server errors into plain sentences people can act on.
// Anything that is already a readable app message is returned unchanged.
const RULES = [
  [/failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|err_connection|net::|connection (reset|refused|closed)|socket hang up/i,
    'Connection problem. Check your network and try again.'],
  [/timed? ?out|timeout|aborterror|the user aborted|signal is aborted|took too long/i,
    'The network is slow and this took too long. Please try again.'],
  [/\b(502|503|504|520|522|523|524)\b|bad gateway|service unavailable|gateway time/i,
    'SKOR is busy right now. Please try again in a moment.'],
  [/jwt expired|invalid jwt|refresh token|session (has )?expired|auth session missing/i,
    'Your session expired. Please sign in again.'],
  [/failed to fetch dynamically imported module|importing a module script failed|chunkloaderror|loading chunk/i,
    'This page needs a quick refresh to load the latest version.'],
  [/too many requests|\b429\b|rate limit/i,
    'Too many attempts in a short time. Please wait a minute and try again.'],
];

export function isNetworkError(error) {
  const msg = typeof error === 'string' ? error : `${error?.name || ''} ${error?.message || ''}`;
  return RULES[0][0].test(msg) || RULES[1][0].test(msg) || error?.code === 'SKOR_OFFLINE';
}

export function friendlyErrorMessage(error, { offline } = {}) {
  const raw = typeof error === 'string' ? error : (error?.message || error?.error_description || error?.error || '');
  const msg = String(raw || '').trim();
  const isOff = offline ?? (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (isOff && (!msg || isNetworkError(msg) || /offline/i.test(msg))) return "You're offline. We'll keep what we can and you can try again when you're back online.";
  if (!msg) return 'Something went wrong. Please try again.';
  for (const [re, text] of RULES) if (re.test(msg)) return text;
  // Raw "TypeError: ..." style programmer messages are not useful to people.
  if (/^(TypeError|ReferenceError|SyntaxError|RangeError):/.test(msg) || /undefined is not|cannot read propert/i.test(msg)) return 'Something went wrong. Please try again.';
  return msg;
}

/** Make every toast.error readable without touching the many call sites. */
export function installFriendlyToasts(toast) {
  if (!toast || toast.__skorFriendly) return;
  const original = toast.error.bind(toast);
  toast.error = (message, options) => {
    if (message instanceof Error || typeof message === 'string') return original(friendlyErrorMessage(message), options);
    return original(message, options);
  };
  toast.__skorFriendly = true;
}
