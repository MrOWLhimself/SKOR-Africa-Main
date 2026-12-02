// Order fixtures for "next match": dated fixtures first by date/time; undated ones after, by round then id.
// Plain string sorting put undated (blank) fixtures first, so a Round 2 match with no date showed as "next".
const roundNo = (m) => {
  const n = Number(m?.round_number ?? m?.matchday ?? String(m?.round_name || m?.round || '').match(/\d+/)?.[0]);
  return Number.isFinite(n) ? n : 9999;
};
const timeKey = (t) => {
  const [h = '99', mm = '99'] = String(t || '').split(':');
  return `${h.padStart(2, '0')}:${mm.padStart(2, '0')}`;
};
export function compareFixtures(a, b) {
  const ad = a?.match_date ? String(a.match_date).slice(0, 10) : '', bd = b?.match_date ? String(b.match_date).slice(0, 10) : '';
  if (ad && !bd) return -1;
  if (!ad && bd) return 1;
  if (ad !== bd) return ad < bd ? -1 : 1;
  const at = timeKey(a?.match_time), bt = timeKey(b?.match_time);
  if (at !== bt) return at < bt ? -1 : 1;
  const r = roundNo(a) - roundNo(b);
  if (r) return r;
  return String(a?.id || '').localeCompare(String(b?.id || ''));
}
export const sortFixtures = (list = []) => [...list].sort(compareFixtures);
