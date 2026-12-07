export function matchEventHalf(event, match = {}) {
  const period = String(event.period || '').trim().toUpperCase().replace(/[ -]+/g, '_');
  const configured = Number(match.period_duration_minutes);
  const halfMinutes = Number.isFinite(configured) && configured > 0 ? configured : 45;
  // Transition markers belong to the period they start, even at the boundary.
  if (event.event_type === 'second_half_start') return 'second';
  const minute = event.minute == null || event.minute === '' ? NaN : Number(event.minute);
  // Correct legacy rows that inherited the live second-half period.
  if (Number.isFinite(minute) && minute >= 0 && minute < halfMinutes) return 'first';
  if (['FIRST_HALF', '1ST_HALF', 'HALF_TIME', 'HALFTIME'].includes(period)) return 'first';
  if (['SECOND_HALF', '2ND_HALF', 'FULL_TIME', 'PENALTIES', 'PENALTY_SHOOTOUT'].includes(period) || period.startsWith('EXTRA_TIME')) return 'second';
  return Number(event.minute) > halfMinutes ? 'second' : 'first';
}
