export function canonicalMatchPeriod(value) {
  const key = String(value || '').trim().toUpperCase().replace(/[ -]+/g, '_');
  return ({
    '1ST_HALF': 'FIRST_HALF',
    '2ND_HALF': 'SECOND_HALF',
    HALFTIME: 'HALF_TIME',
    FULLTIME: 'FULL_TIME',
    PENALTIES: 'PENALTY_SHOOTOUT',
    EXTRA_TIME: 'EXTRA_TIME_FIRST_HALF',
  })[key] || key;
}
