export function predictionKickoff(match) {
  if (!match?.match_date || !match?.match_time) return null;
  const time=String(match.match_time).slice(0,8);
  const value=Date.parse(`${match.match_date}T${time.length===5?`${time}:00`:time}+01:00`);
  return Number.isFinite(value)?value:null;
}
export function canPredictMatch(match,now=Date.now()) {
  if (!match?.id || !['scheduled','upcoming'].includes(String(match.status||'').toLowerCase())) return false;
  const kickoff=predictionKickoff(match);
  return kickoff!==null && kickoff>now;
}
