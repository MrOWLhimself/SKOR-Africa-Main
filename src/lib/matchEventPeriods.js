export function matchEventHalf(event, match = {}) {
  const period = String(event.period || '').trim().toUpperCase().replace(/[ -]+/g, '_');
  const configured = Number(match.period_duration_minutes);
  const halfMinutes = Number.isFinite(configured) && configured > 0 ? configured : 45;
  const addedTime = Number(event.stoppage_time || event.added_time || event.metadata?.stoppage_time || 0);
  if (Number(event.minute) > halfMinutes && addedTime === 0 && ['FIRST_HALF', '1ST_HALF', ''].includes(period)) return 'second';
  if (['FIRST_HALF', '1ST_HALF', 'HALF_TIME', 'HALFTIME'].includes(period)) return 'first';
  if (['SECOND_HALF', '2ND_HALF', 'FULL_TIME', 'PENALTIES', 'PENALTY_SHOOTOUT'].includes(period) || period.startsWith('EXTRA_TIME')) return 'second';
  if (event.event_type === 'second_half_start') return 'second';
  return Number(event.minute) > halfMinutes ? 'second' : 'first';
}
