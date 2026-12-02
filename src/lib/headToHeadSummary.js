const value = number => Number.isFinite(Number(number)) ? Number(number) : 0;
export function summarizeHeadToHead(matches = [], {competitionId = '', seasonId = ''} = {}) {
  const unique = [...new Map(matches.map(match => [match.match_id || match.id, match])).values()];
  const rows = unique.filter(match => (!competitionId || match.competition_id === competitionId) && (!seasonId || (match.season_id || match.tournament_id) === seasonId));
  const result = {meetings:rows.length,played:0,walkovers:0,aWins:0,bWins:0,draws:0,aGoals:0,bGoals:0,aAwarded:0,bAwarded:0,aShootouts:0,bShootouts:0,matches:rows};
  for (const match of rows) {
    const a=value(match.a_score),b=value(match.b_score),award=match.walkover || String(match.result_type).toLowerCase()==='walkover';
    if(a>b)result.aWins++;else if(b>a)result.bWins++;else result.draws++;
    if(award){result.walkovers++;result.aAwarded+=a;result.bAwarded+=b;}
    else{result.played++;result.aGoals+=a;result.bGoals+=b;}
    if(match.a_pens!=null&&match.b_pens!=null){if(value(match.a_pens)>value(match.b_pens))result.aShootouts++;else if(value(match.b_pens)>value(match.a_pens))result.bShootouts++;}
  }
  return result;
}
