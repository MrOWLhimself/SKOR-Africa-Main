export const isWalkover = match => String(match?.result_type || '').trim().toLowerCase() === 'walkover';
export const isAwardedResult = match => String(match?.result_type || '').trim().toLowerCase() === 'awarded' || !!match?.awarded_decision;
export const awardLabel = match => isWalkover(match) ? 'Awarded walkover · Match not played' : isAwardedResult(match) ? `Awarded result${match?.awarded_decision?.original_home_score!=null?` · Played ${match.awarded_decision.original_home_score}–${match.awarded_decision.original_away_score}`:''}` : '';
export const isFinishedFootballMatch = match => ['completed','ended','finished','closed','full_time','full time','full-time','ft'].includes(String(match?.status || '').toLowerCase());
export function footballGoalSummary(matches = []) {
  return matches.filter(isFinishedFootballMatch).reduce((r,m) => {
    const goals=Number(m.home_score||0)+Number(m.away_score||0);
    if(isWalkover(m)){r.awardedGoals+=goals;r.awardedMatches++;}
    else if(String(m.result_type||'').toLowerCase()==='awarded'){
      r.awardedGoals+=goals;r.awardedMatches++;r.playedMatches++;
      r.playedGoals+=Number(m.awarded_decision?.original_home_score||0)+Number(m.awarded_decision?.original_away_score||0);
    }
    else{r.playedGoals+=goals;r.playedMatches++;}
    return r;
  },{playedGoals:0,awardedGoals:0,playedMatches:0,awardedMatches:0});
}
