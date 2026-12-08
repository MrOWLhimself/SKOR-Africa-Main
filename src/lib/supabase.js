import { createClient } from '@supabase/supabase-js';
import { isOnline, subscribeNetworkState } from '@/lib/networkState';
import { CONTACT_SAFE_COLUMNS, HIDDEN_CONTACT_COLUMNS } from '@/lib/publicColumns';
import { compressImage, isCompressibleImage } from '@/lib/imageCompress';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://cqnvtzzenifzeojeotcx.supabase.co';
// Browser-safe SKOR publishable key. Environment configuration still takes precedence.
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';

// Reads that hang on a weak signal are stopped after 45 s so the screen can show "try again" instead of spinning.
// Writes are never cut short: a write that timed out on the phone may still have been saved.
const READ_TIMEOUT_MS = 45_000;
function fetchWithReadTimeout(input, init = {}) {
  const method = String(init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
  if ((method !== 'GET' && method !== 'HEAD') || typeof AbortController === 'undefined' || init?.signal) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal })
    .catch((error) => { if (error?.name === 'AbortError') { const e = new Error('Request timed out on a slow connection'); e.name = 'TimeoutError'; throw e; } throw error; })
    .finally(() => clearTimeout(timer));
}
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: fetchWithReadTimeout },
  auth: {
    persistSession: true,
    autoRefreshToken: isOnline(),
    detectSessionInUrl: true,
  },
});


// Player contact privacy: the database does not let the API read player emails/phones (see publicColumns.js).
// Asking for "*" on those tables would be refused, so "*" becomes the readable column list and hidden columns are dropped.
// Contacts for the club that registered a player come from the skor_player_contacts function instead.
const splitTop = (s) => { const out = []; let depth = 0, cur = '';
  for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur); return out; };
const fieldName = (tok) => tok.trim().split('::')[0].split(':').pop().trim();
function safeColumns(table, columns) {
  const raw = columns == null ? '*' : String(columns);
  const parts = splitTop(raw).map((tok) => {
    const t = tok.trim();
    const embed = t.match(/^((?:[\w]+:)?)([\w]+)((?:![\w]+)?)\((.*)\)$/s);
    if (embed) { const [, alias, name, hint, inner] = embed; return `${alias}${name}${hint}(${CONTACT_SAFE_COLUMNS[name] ? safeColumns(name, inner) : inner})`; }
    if (!CONTACT_SAFE_COLUMNS[table]) return t;
    if (t === '*') return CONTACT_SAFE_COLUMNS[table];
    return (HIDDEN_CONTACT_COLUMNS[table] || []).includes(fieldName(t)) ? null : t;
  }).filter(Boolean);
  return parts.length ? parts.join(',') : 'id';
}
export { safeColumns };
const rawFrom = supabase.from.bind(supabase);
const guardSelect = (builder, table) => {
  if (builder && typeof builder.select === 'function') { const sel = builder.select.bind(builder); builder.select = (cols, ...rest) => sel(safeColumns(table, cols), ...rest); }
  return builder;
};
supabase.from = (table) => {
  const qb = rawFrom(table);
  guardSelect(qb, table);
  for (const m of ['insert', 'upsert', 'update', 'delete']) {
    if (typeof qb[m] === 'function') { const f = qb[m].bind(qb); qb[m] = (...args) => guardSelect(f(...args), table); }
  }
  return qb;
};

// Upload size: photos over 350 KB sent to photo buckets are shrunk first (max 2000 px, WebP, about 1.2 MB at most).
// Document buckets (PDFs, result sheets, official documents) are untouched so they stay legible.
const PHOTO_BUCKETS = new Set(['uploads', 'gatig-athlete-photos', 'institution-public']);
async function shrinkForUpload(file) {
  if (typeof window === 'undefined' || !isCompressibleImage(file) || (file.size || 0) <= 350 * 1024) return null;
  try {
    const { blob, type } = await compressImage(file, { maxEdge: 2000, quality: 0.82, maxBytes: 1200 * 1024 });
    return blob && blob.size < file.size ? { blob, type } : null;
  } catch (error) { console.warn('[SKOR upload] compression skipped', error); return null; }
}
if (supabase.storage && typeof supabase.storage.from === 'function') {
  const rawStorageFrom = supabase.storage.from.bind(supabase.storage);
  supabase.storage.from = (bucket) => {
    const api = rawStorageFrom(bucket);
    if (!PHOTO_BUCKETS.has(bucket)) return api;
    for (const m of ['upload', 'update']) {
      const orig = api[m]?.bind(api);
      if (!orig) continue;
      api[m] = async (path, body, options = {}) => {
        const small = await shrinkForUpload(body);
        return small ? orig(path, small.blob, { ...options, contentType: small.type }) : orig(path, body, options);
      };
    }
    return api;
  };
}

// Supabase auth otherwise continues scheduled refresh attempts while the browser is
// physically offline. Pause them and resume once on reconnect.
if (typeof window !== 'undefined') {
  subscribeNetworkState(({ online }) => {
    try {
      if (online) supabase.auth.startAutoRefresh?.();
      else supabase.auth.stopAutoRefresh?.();
    } catch (error) {
      console.warn('[SKOR auth] failed to update refresh state', error);
    }
  });
}
