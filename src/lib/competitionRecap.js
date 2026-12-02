const normal=v=>String(v||'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
export const isFinishedSeason=value=>['ended','completed','finished','archived'].includes(normal(value));
export const isFinishedMatch=m=>['ended','completed','finished','full time','ft'].includes(normal(m?.status));
export function matchWinner(m){
 if(!m)return null;const h=Number(m.home_score),a=Number(m.away_score);if(m.home_score!=null&&m.away_score!=null&&h!==a)return h>a?m.home_team_name:m.away_team_name;
 const hp=m.home_score_pens??m.home_penalty_score??m.home_score_penalties,ap=m.away_score_pens??m.away_penalty_score??m.away_score_penalties;
 if(hp!=null&&ap!=null&&Number(hp)!==Number(ap))return Number(hp)>Number(ap)?m.home_team_name:m.away_team_name;
 return null;
}
const textAward=(text,label)=>String(text||'').match(new RegExp(label+':\\s*([^.(]+?)(?:\\s*\\(|,|\\.|$)','i'))?.[1]?.trim()||null;
export function buildCompetitionRecap({tournament={},season={},matches=[],teams=[],players=[],hall=[],history=[],sport=''}){
 const id=tournament.id||season.tournament_id;const scoped=matches.filter(m=>!id||!m.tournament_id||String(m.tournament_id)===String(id));const done=scoped.filter(isFinishedMatch);
 const finals=done.filter(m=>normal(m.round_name).match(/^finals?(?: \d+)?$/));const final=finals.length===1?finals[0]:null;
 const playoff=done.find(m=>/third place|third position|3rd place/.test(normal(m.round_name)));
 const honours=hall.filter(h=>h.verified!==false&&!h.is_all_time&&(id?String(h.tournament_id||'')===String(id):season.id&&String(h.season_id||'')===String(season.id)));
 const archive=history.find(h=>id&&String(h.tournament_id||'')===String(id));
 const championHonour=honours.find(h=>normal(h.record_type)==='season champion');
 const aggregate=['athletics','swimming','taekwondo','judo'].includes(normal(sport||tournament.sport));
 const finalWinner=!aggregate?matchWinner(final):null;
 const champion=tournament.champion_team_name||tournament.winner_team_name||season.champion_team_name||championHonour?.team_name||championHonour?.club_name||championHonour?.player_name||archive?.champion_team||finalWinner||null;
 const runner=tournament.runner_up_team_name||archive?.runner_up_team||(finalWinner?(finalWinner===final.home_team_name?final.away_team_name:final.home_team_name):null);
 const third=tournament.third_place_team_name||archive?.third_place_team||matchWinner(playoff);
 const awardTypes=[['top_scorer','Highest Goal Scorer','Golden Boot'],['best_goalkeeper','Best Goalkeeper','Golden Glove'],['best_player','Player of the Tournament','Player of the Tournament'],['most_assists','Most Assists','Most Assists']];
 const awards=awardTypes.map(([type,label,alias])=>{const h=honours.find(h=>normal(h.record_type)===normal(type));const name=h?.player_name||textAward(tournament.awards,alias);const value=h?.value!=null?Number(h.value):null;return name?{key:type,label:h?.title||label,name,value}:null;}).filter(Boolean);
 const football=normal(sport||tournament.sport)==='football';const scored=done.filter(m=>m.home_score!=null&&m.away_score!=null);const goals=football&&scored.length?scored.reduce((n,m)=>n+Number(m.home_score)+Number(m.away_score),0):null;
 const lastDate=done.map(m=>m.match_date).filter(Boolean).sort().at(-1);const end=lastDate&&(!tournament.end_date||lastDate>tournament.end_date)?lastDate:tournament.end_date||season.end_date;
 return {champion,runner,third,final,awards,matches:done,played:done.length,participants:teams.length||players.length||archive?.num_teams||0,goals,goalsPerMatch:goals!=null?(goals/scored.length).toFixed(2):null,scoredCount:scored.length,start:tournament.start_date||season.start_date,end,seasonName:season.name||tournament.name||'Season archive',aggregate};
}
