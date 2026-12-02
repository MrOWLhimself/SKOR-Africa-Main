// Match day: pure helpers for passes, the gate scanner, fan check-in and fan MOTM.

/** Pass code from a scanned value: a /pass/<code> URL, a bare code, or null. */
export function passCodeFrom(raw) {
  const s = String(raw || '').trim();
  const url = /\/pass\/([A-Za-z0-9]{6,16})/.exec(s);
  if (url) return url[1].toUpperCase();
  if (/^[A-Za-z0-9]{6,16}$/.test(s)) return s.toUpperCase();
  return null;
}

/** Fan check-in target from a scanned value: { matchId, key } or null. */
export function fanCheckinFrom(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    const m = /\/checkin\/([^/?#]+)/.exec(u.pathname);
    if (m && u.searchParams.get('k')) return { matchId: decodeURIComponent(m[1]), key: u.searchParams.get('k') };
  } catch { /* not a URL */ }
  return null;
}

export const passUrl = (origin, code) => `${origin}/pass/${encodeURIComponent(code)}`;
export const fanCheckinUrl = (origin, matchId, key) => `${origin}/checkin/${encodeURIComponent(matchId)}?k=${encodeURIComponent(key)}`;

export const VERDICT = {
  ok: { label: 'Cleared to play', tone: 'ok' },
  warn: { label: 'Check before entry', tone: 'warn' },
  deny: { label: 'Not allowed', tone: 'deny' },
};

/** Gate counts per side: { home: { entered, denied, total }, away: {...} }. */
export function gateCounts(players = []) {
  const out = { home: { entered: 0, denied: 0, total: 0, blocked: 0 }, away: { entered: 0, denied: 0, total: 0, blocked: 0 } };
  for (const p of players) {
    const s = out[p.side]; if (!s) continue;
    s.total += 1;
    if (p.entry?.status === 'entered') s.entered += 1;
    if (p.entry?.status === 'denied') s.denied += 1;
    if (p.eligibility?.verdict === 'deny') s.blocked += 1;
  }
  return out;
}

/** Attendance badge for a fan's total check-ins. */
export function attendanceBadge(n) {
  const tiers = [[50, 'Legend of the stands'], [25, 'Season ticket spirit'], [10, 'Regular'], [5, 'Loyal fan'], [1, 'I was there']];
  const hit = tiers.find(([min]) => n >= min);
  const next = [...tiers].reverse().find(([min]) => n < min);
  return { label: hit ? hit[1] : null, next: next ? { at: next[0], label: next[1], left: next[0] - n } : null };
}

export function motmShares(candidates = [], total = 0) {
  return candidates.map((c) => ({ ...c, share: total && c.votes != null ? Math.round((100 * c.votes) / total) : null }))
    .sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1));
}
