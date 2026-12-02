const finished = new Set(['completed','ended','finished','ft','full time','full_time']);
export const matchIsFinished = match => finished.has(String(match?.status || '').toLowerCase());
export function prepareHomepageMatches(home, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const upcoming = (home.upcoming_matches || []).filter(match => match.match_date && String(match.match_date).slice(0,10) >= today && !matchIsFinished(match));
  const live = (home.live_matches || []).filter(match => String(match.status).toLowerCase() === 'live');
  const completed = (home.completed_matches || []).filter(matchIsFinished);
  const hero = live[0] || upcoming[0] || completed[0] || null;
  return {upcoming,live,completed,hero,label:hero ? (String(hero.status).toLowerCase()==='live'?'LIVE NOW':matchIsFinished(hero)?'LATEST RESULT':'NEXT MATCH') : null};
}
