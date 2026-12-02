export const scrabbleCompleted = row => ['completed','finished','ended','ft'].includes(String(row.status||'').toLowerCase());
export const scrabbleCancelled = row => ['cancelled','canceled'].includes(String(row.status||'').toLowerCase());
export const scrabbleSpread = row => scrabbleCompleted(row)&&row.home_score!=null&&row.away_score!=null?Number(row.home_score)-Number(row.away_score):null;
export const scrabbleRound = row => Number(row.round_number)||null;
export function scrabbleRounds(matches,players=[]) {
 return [...new Set([...matches.filter(row=>!scrabbleCancelled(row)).map(scrabbleRound),...players.flatMap(p=>(p.standings?.byes||[]).map(b=>Number(b.round)))].filter(Boolean))].sort((a,b)=>a-b);
}
export function scrabbleDefaultRound(matches,players=[]) {
 const rounds=scrabbleRounds(matches,players);
 const open=matches.filter(row=>!scrabbleCancelled(row)&&!scrabbleCompleted(row)).map(scrabbleRound).filter(Boolean);
 return open.length?Math.min(...open):rounds.at(-1)||null;
}
export function scrabbleResultLabel(row) {
 const value=String(row.games_result_status||row.verification_status||'').toLowerCase();
 if(value==='official'&&(row.games_result_published_at||row.published_at))return 'Official';
 if(value==='verified')return 'Verified';
 if(['under_review','corrected'].includes(value))return value==='under_review'?'Under review':'Corrected';
 return scrabbleCompleted(row)?'Provisional':String(row.status||'Scheduled');
}
