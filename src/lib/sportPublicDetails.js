export function scoreUnits(match,detail={}) {
 const state=String(detail.result_status||match.games_result_status||'').toLowerCase();
 const live=['live','ongoing','in_progress','in progress'].includes(String(match.status||'').toLowerCase());
 if(['draft','corrected','under_review','under review','rejected'].includes(state)&&!live)return [];
 const units=Array.isArray(detail.units)?detail.units:Array.isArray(match.games_score_units)?match.games_score_units:[];
 return units.filter(u=>u&&typeof u==='object').map((u,i)=>({number:u.unit_number??u.number??i+1,type:u.unit_type||u.type||'',home:u.home_score??u.home??null,away:u.away_score??u.away??null})).sort((a,b)=>Number(a.number)-Number(b.number));
}
export function unitLabel(sport,unit) {
 const type=String(unit.type||'').toLowerCase(), name=String(sport||'').trim().toLowerCase();
 if(type==='ot'||type.includes('overtime'))return `Overtime ${unit.number}`;
 if(type.includes('inning'))return `Innings ${unit.number}`;
 if(type.includes('over'))return `Over ${unit.number}`;
 if(type.includes('heat'))return `Heat ${unit.number}`;
 if(type.includes('round')||['chess','scrabble','boxing','judo','karate','taekwondo','wrestling'].includes(name))return `Round ${unit.number}`;
 if(name==='basketball'||type.includes('quarter'))return `Q${unit.number}`;
 if(name==='squash'||type==='game')return `Game ${unit.number}`;
 if(['volleyball','tennis','table tennis','badminton'].includes(name)||type==='set')return `Set ${unit.number}`;
 return `${type?type.charAt(0).toUpperCase()+type.slice(1):'Period'} ${unit.number}`;
}
export function resultLabel(match,detail={}) {
 const state=String(detail.result_status||match.games_result_status||'').toLowerCase();
 if(state==='official')return match.games_result_published_at?'Official':'Verified';
 if(state==='verified')return 'Verified';
 if(state==='submitted')return 'Provisional';
 if(['under_review','under review','corrected'].includes(state))return 'Under review';
 return '';
}
export function drawRounds(matches,details=[]) {
 const map=new Map(details.map(d=>[String(d.match_id),d])),groups=new Map();
 for(const match of matches){
  if(['cancelled','canceled'].includes(String(match.status||'').toLowerCase()))continue;
  const d=map.get(String(match.id))||{};
  const category=[d.gender,d.category].filter(Boolean).join(' · ')||match.gender||'Open category';
  const round=d.stage||match.round_name||match.stage||(d.round_number||match.round_number?`Round ${d.round_number||match.round_number}`:'Round to be confirmed');
  const key=category+'|'+round;
  if(!groups.has(key))groups.set(key,{key,category,round,number:d.round_number??match.round_number??null,matches:[]});
  groups.get(key).matches.push({...match,sport_detail:d});
 }
 return [...groups.values()].sort((a,b)=>a.category.localeCompare(b.category)||(a.number!=null&&b.number!=null?Number(a.number)-Number(b.number):0)).map(g=>({...g,matches:g.matches.sort((a,b)=>Number(a.sport_detail.bracket_order||0)-Number(b.sport_detail.bracket_order||0))}));
}
