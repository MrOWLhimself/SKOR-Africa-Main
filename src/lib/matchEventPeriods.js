export function matchEventHalf(event, match = {}) {
  const period = String(event.period || '').trim().toUpperCase().replace(/[ -]+/g, '_');
  const configured = Number(match.period_duration_minutes);
  const halfMinutes = Number.isFinite(configured) && configured > 0 ? configured : 45;
  // Transition markers belong to the period they start, even at the boundary.
  if (event.event_type === 'second_half_start') return 'second';
  const minute = event.minute == null || event.minute === '' ? NaN : Number(event.minute);
  // Correct legacy rows that inherited the live second-half period.
  if (Number.isFinite(minute) && minute >= 0 && minute < halfMinutes) return 'first';
  if (['FIRST_HALF', '1ST_HALF', 'HALF_TIME', 'HALFTIME'].includes(period)) {
    // A first-half label is trusted through stoppage time; well beyond it the label is stale.
    const added = Number(event.stoppage_time ?? event.metadata?.stoppage_time ?? event.metadata?.added_time);
    const allowance = Number.isFinite(added) && added > 0 ? added : Math.max(5, Math.round(halfMinutes * 0.2));
    if (Number.isFinite(minute) && minute > halfMinutes + allowance) return 'second';
    return 'first';
  }
  if (['SECOND_HALF', '2ND_HALF', 'FULL_TIME', 'PENALTIES', 'PENALTY_SHOOTOUT'].includes(period) || period.startsWith('EXTRA_TIME')) return 'second';
  return Number(event.minute) > halfMinutes ? 'second' : 'first';
}

const PERIOD_RANK = { FIRST_HALF: 1, '1ST_HALF': 1, HALF_TIME: 2, HALFTIME: 2, SECOND_HALF: 3, '2ND_HALF': 3, FULL_TIME: 4, EXTRA_TIME_FIRST_HALF: 5, EXTRA_TIME_BREAK: 6, EXTRA_TIME_SECOND_HALF: 7, PENALTY_SHOOTOUT: 9, PENALTIES: 9 };

// Order events by the period they belong to, then by minute, so a 45+3 first-half
// event stays before a 46' second-half one and a late correction for 20' sits in the first half.
export function matchEventOrder(event, match = {}) {
  const minute = Number(event?.minute);
  const m = Number.isFinite(minute) ? minute : 999;
  const period = String(event?.period || '').trim().toUpperCase().replace(/[ -]+/g, '_');
  let rank = PERIOD_RANK[period];
  const half = matchEventHalf(event || {}, match);
  if (half === 'first') rank = rank === 2 ? 2 : 1;
  else if (!rank || rank < 3) rank = 3;
  return rank * 10000 + m;
}

export const compareMatchEvents = (match = {}, dir = 1) => (a, b) =>
  dir * (matchEventOrder(a, match) - matchEventOrder(b, match)) || String(a?.created_at || '').localeCompare(String(b?.created_at || ''));
