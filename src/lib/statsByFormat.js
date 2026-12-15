// Stats by football format (pure, tested). Rates are never mixed across formats: a goal in a
// 2x10 4-a-side match is not comparable with one in a 90-minute 11-a-side match.

const n = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v));

export const FORMAT_NAMES = { '3s': '3-a-side', '4s': '4-a-side', '5s': '5-a-side', '6s': '6-a-side', '7s': '7-a-side', '8s': '8-a-side', '9s': '9-a-side', '11s': '11-a-side', futsal: 'Futsal', custom: 'Custom' };
export const formatName = (code) => FORMAT_NAMES[code] || 'Other';

/** Rolling formats use goals per 20 minutes; others per game (and per 90 in the stats table). */
export function rateFor(row) {
  if (!row) return null;
  if (row.rolling) {
    const mins = n(row.mins);
    return mins > 0 ? { value: (n(row.g) * 20) / mins, label: 'per 20 min' } : null;
  }
  return n(row.apps) > 0 ? { value: n(row.g) / n(row.apps), label: 'per game' } : null;
}

/** "4-a-side · 6 apps · 9 goals" */
export function formatLine(row) {
  const apps = n(row.apps), g = n(row.g);
  return `${row.name || formatName(row.code)} · ${apps} app${apps === 1 ? '' : 's'} · ${g} goal${g === 1 ? '' : 's'}`;
}

/** Distinct formats in a list of matches (rows carry `format`). */
export function formatsIn(matches = []) {
  return [...new Set(matches.map((m) => m.format || null))];
}

/** Minutes for a match row: exact seconds (rolling subs) when recorded, else match-sheet minutes. */
export const matchMinutes = (m) => (m?.secs != null ? n(m.secs) / 60 : n(m?.mins));
