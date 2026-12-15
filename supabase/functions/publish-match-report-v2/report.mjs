// SKOR News match report generator. Every sentence is built from the official match record:
// verified events, standings, completed fixtures and the published result. Nothing is invented.
// Rules: natural phrasing ("in the final", never "came in Final"), display names in title case,
// headline "<Winner> <score> <Loser>: <decisive fact>", insight-led headings, 5+ phrasings per
// sentence type (picked deterministically per match so rebuilds stay stable), and no "undefined",
// "null" or raw IDs in reader-facing text.
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const UUID=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const clean=v=>{const s=String(v??'').replace(/\s+/g,' ').trim();if(!s||/^(undefined|null|nan|none|n\/a)$/i.test(s)||UUID.test(s))return'';return s;};
// Player names: an all-caps or all-lowercase name is put in normal case; "Unknown"/"Player 7" placeholders count as missing.
const proper=v=>{const s=clean(v);if(!s||/^(unknown|unnamed|tbc|tba)\b|^player\s*\d*$/i.test(s))return'';if(s===s.toUpperCase()&&/[A-Z]/.test(s))return s.toLowerCase().replace(/(^|[\s'-])\w/g,c=>c.toUpperCase());return s.split(' ').map(w=>w===w.toLowerCase()?w.charAt(0).toUpperCase()+w.slice(1):w).join(' ');};
// Team and competition names: all-caps names become title case, short acronyms (OAU, COSIT, FC) stay as they are.
const COMMON=new Set('cup the of and for in on league games open super inter youth women men boys girls city state campus season final finals stars star young rock soccer talent sports sport academy united rangers kings queens eagles lions tigers strikers angels warriors royal golden great real athletic science sciences arts law human social health computer library information accounting department faculty hall house team club school college black white green blue gold best new old top football freshers champions'.split(' '));
export const displayName=v=>{const s=clean(v);if(!s||s!==s.toUpperCase()||!/[A-Z]/.test(s))return s;return s.split(' ').map((w,i)=>{const l=w.replace(/[^A-Za-z]/g,'');if(i>0&&/^(and|of|the|in|for|on|at)$/i.test(l))return w.toLowerCase();if(COMMON.has(l.toLowerCase()))return w.charAt(0)+w.slice(1).toLowerCase();if(/\d/.test(w)||l.length<=5)return w;return w.charAt(0)+w.slice(1).toLowerCase();}).join(' ');};
const poss=n=>/s$/i.test(n)?`${n}'`:`${n}'s`;
const ordinal=n=>`${n}${n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th')}`;
const join=items=>items.length<3?items.join(' and '):`${items.slice(0,-1).join(', ')} and ${items.at(-1)}`;
const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;
const words=n=>['no','one','two','three','four','five','six','seven','eight','nine','ten'][n]??String(n);
const count=(n,one,many=`${one}s`)=>`${n} ${n===1?one:many}`;
const date=v=>{if(!v)return'';const d=new Date(`${String(v).slice(0,10)}T12:00:00Z`);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Lagos'}).format(d);};
const accepted=e=>!e.status||['approved','confirmed','verified','published'].includes(String(e.status).toLowerCase());
const scoringTeam=(e,m)=>e.event_type==='own_goal'?(e.team_id===m.home_team_id?m.away_team_id:m.home_team_id):e.team_id;
// Deterministic variant choice: same match and sentence slot always read the same, different matches vary.
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
const pick=(seed,key,list)=>{const l=list.filter(Boolean);return l.length?l[hash(`${seed}|${key}`)%l.length]:'';};
// Venue labels that are really formats ("7 aside", "5-a-side") or placeholders are left out.
export const venueOf=v=>{const s=clean(v);if(!s)return'';if(/^\d+\s*-?\s*a?\s*-?\s*side$/i.test(s)||/\b\d+\s*-?\s*a?-?side\b/i.test(s)&&s.length<16||/^(tbc|tba|venue|home|away|neutral|pitch|field)$/i.test(s))return'';return s;};
// "Final" -> "the final", "Semi Final" -> "the semi-final", "Group A" -> "Group A", "round 2" -> "Round 2".
export const roundPhrase=r=>{let s=clean(r);if(!s)return'';s=s.replace(/semi\s*-?\s*final/i,'semi-final').replace(/quarter\s*-?\s*final/i,'quarter-final');if(/final/i.test(s)&&!/round|group|pool|matchday|week/i.test(s))return `the ${s.toLowerCase().replace(/^the\s+/,'')}`;if(/^(round|matchday|match day|week|gameweek|group|pool|stage|leg)\b/i.test(s))return cap(s);if(/^\d+$/.test(s))return `Round ${s}`;return s;};
const isFinal=m=>/^(the\s+)?(grand\s+)?final$/i.test(clean(m.round_name))||/^final$/i.test(clean(m.stage_type))||/^final$/i.test(clean(m.stage));
const GENERIC=new Set('fc sc fa sa the of and a b c 1 2 academy united club team sports sport department faculty sciences science school college hall boys girls stars'.split(' '));
const tokens=n=>new Set(clean(n).toLowerCase().split(/[^a-z0-9]+/).filter(t=>t.length>=3&&!GENERIC.has(t)));
export const isDerby=(m)=>{if(m.is_derby===true)return true;const a=tokens(m.home_team_name),b=tokens(m.away_team_name);for(const t of a)if(b.has(t))return true;return false;};
export function competitionReportLogo(competition={},tournament={}){
 return [competition.logo_url,tournament.logo_url].find(url=>typeof url==='string'&&/^https:\/\//i.test(url.trim()))?.trim()||null;
}
const done=x=>['completed','finished','full time','full-time','ft','ended'].includes(String(x?.status||'').toLowerCase());
const stamp=x=>`${x.match_date||''}T${String(x.match_time||'00:00').slice(0,5)}`;
const resultFor=(x,id)=>{const mine=x.home_team_id===id?num(x.home_score):num(x.away_score),theirs=x.home_team_id===id?num(x.away_score):num(x.home_score);return mine>theirs?'W':mine<theirs?'L':'D';};
// Reader-facing text never carries placeholders or raw IDs.
const scrubText=s=>String(s??'').replace(UUID,'').replace(/\b(undefined|null|NaN)\b/g,'').replace(/\s+([,.;:])/g,'$1').replace(/\s{2,}/g,' ').trim();
const P=t=>{const s=scrubText(t);return s?`<p>${esc(s)}</p>`:'';};
const H2=t=>{const s=scrubText(t);return s?`<h2>${esc(s)}</h2>`:'';};
const code=(name,attrs)=>`<p>[${name}${Object.entries(attrs).filter(([,v])=>clean(v)||UUID.test(String(v||''))).map(([k,v])=>` ${k}=${String(v).replace(/[\s\]"]/g,'')}`).join('')}]</p>`;

// Context built only from SKOR records: table position, competition form, previous meetings, scorer tallies.
// Returns structured sections so the report can order them; the headings say what the section shows.
export function buildContext({match:m,standings=[],tournamentMatches=[],seasonGoals={},edition='the competition'}){
 const home=displayName(m.home_team_name)||'the home side',away=displayName(m.away_team_name)||'the visitors',seed=m.id||`${home}-${away}`;
 const out={table:null,form:null,scorers:null,leaders:[]};
 const rows=new Map();for(const r of standings){const prev=rows.get(r.team_id);if(!prev||(r.stage_id&&!prev.stage_id)||String(r.updated_at||'')>String(prev.updated_at||''))rows.set(r.team_id,r);}
 const rank=r=>{if(num(r.rank_position)>0)return num(r.rank_position);const peers=[...rows.values()].filter(x=>(x.group_name||'')===(r.group_name||'')).sort((a,b)=>num(b.points)-num(a.points)||num(b.goal_difference)-num(a.goal_difference));return peers.findIndex(x=>x.team_id===r.team_id)+1;};
 out.leaders=[...rows.values()].filter(r=>rank(r)===1).map(r=>r.team_id);
 const hr=rows.get(m.home_team_id),ar=rows.get(m.away_team_id);
 if(hr&&ar&&/group|league|pool/i.test(`${m.stage_type||''} ${m.stage||''} ${m.group_name||''}`)){
  const grp=clean(hr.group_name);const inGroup=grp?(/group|pool|league|table/i.test(grp)?` in ${grp}`:` in Group ${grp}`):' in the table';
  const gd=r=>{const g=num(r.goal_difference);return `${g>0?'+':''}${g}`;};
  const line=(name,r)=>pick(seed,`table-${name}`,[
   `${name} are ${ordinal(rank(r))}${inGroup} with ${count(num(r.points),'point')} from ${count(num(r.played),'match','matches')} (goal difference ${gd(r)}).`,
   `${name} sit ${ordinal(rank(r))}${inGroup} on ${count(num(r.points),'point')} after ${count(num(r.played),'game')}, with a goal difference of ${gd(r)}.`,
   `That leaves ${name} ${ordinal(rank(r))}${inGroup}: ${count(num(r.points),'point')} from ${count(num(r.played),'outing')}, goal difference ${gd(r)}.`,
   `${name} have ${count(num(r.points),'point')} from ${count(num(r.played),'match','matches')} and are ${ordinal(rank(r))}${inGroup} (goal difference ${gd(r)}).`,
   `On ${count(num(r.points),'point')} from ${count(num(r.played),'fixture')}, ${name} are ${ordinal(rank(r))}${inGroup} with a goal difference of ${gd(r)}.`]);
  const record=(name,r)=>`${name}: ${count(num(r.won),'win')}, ${count(num(r.drawn),'draw')}, ${count(num(r.lost),'defeat')}`;
  const top=[[home,hr],[away,ar]].sort((a,b)=>rank(a[1])-rank(b[1]))[0];
  out.table={heading:rank(top[1])===1?`${top[0]} top${inGroup.replace(' in the table',' the table')}`:`${top[0]} ${ordinal(rank(top[1]))}${inGroup}, ${count(num(top[1].points),'point')} from ${num(top[1].played)}`,
   text:[line(home,hr),line(away,ar),`${record(home,hr)}. ${record(away,ar)}.`]};
 }
 const played=tournamentMatches.filter(x=>done(x)&&String(x.result_type||'').toLowerCase()!=='walkover'&&stamp(x)<=stamp(m)).sort((a,b)=>stamp(b).localeCompare(stamp(a)));
 const formOf=id=>played.filter(x=>[x.home_team_id,x.away_team_id].includes(id));
 const describe=(name,id,list)=>{if(list.length<2)return null;const letters=list.slice(0,5).map(x=>resultFor(x,id));const w=letters.filter(l=>l==='W').length;const gf=list.reduce((t,x)=>t+(x.home_team_id===id?num(x.home_score):num(x.away_score)),0),ga=list.reduce((t,x)=>t+(x.home_team_id===id?num(x.away_score):num(x.home_score)),0);
  return {name,w,n:letters.length,text:pick(seed,`form-${name}`,[
   `${poss(name)} last ${letters.length} results in ${edition} read ${letters.join('-')}, most recent first. They have scored ${gf} and conceded ${ga} across ${count(list.length,'completed match','completed matches')}.`,
   `${name} have won ${w===letters.length?`their last ${words(w)}`:`${words(w)} of their last ${words(letters.length)}`} in ${edition} (${letters.join('-')}, latest first), with ${gf} scored and ${ga} conceded overall.`,
   `Form guide for ${name}: ${letters.join('-')} (latest first). Their ${count(list.length,'completed match','completed matches')} in ${edition} have produced ${gf} goals for and ${ga} against.`,
   `${name} go into their next game with a ${letters.join('-')} run in ${edition}, latest result first. Goals: ${gf} for, ${ga} against in ${count(list.length,'game')}.`,
   `Across ${count(list.length,'completed match','completed matches')} in ${edition}, ${name} have scored ${gf} and let in ${ga}; their recent sequence is ${letters.join('-')}, newest first.`])};};
 const fh=describe(home,m.home_team_id,formOf(m.home_team_id)),fa=describe(away,m.away_team_id,formOf(m.away_team_id));
 const meetings=played.filter(x=>x.id!==m.id&&[x.home_team_id,x.away_team_id].includes(m.home_team_id)&&[x.home_team_id,x.away_team_id].includes(m.away_team_id));
 let h2h,h2hHead;
 if(!meetings.length){h2h=pick(seed,'h2h-first',[
  `This was the first meeting between ${home} and ${away} recorded in ${edition} on SKOR.`,
  `SKOR has no earlier meeting between ${home} and ${away} in ${edition}, so this was their first recorded contest.`,
  `${home} and ${away} had not met in ${edition} before this match, according to the SKOR record.`,
  `The SKOR record shows no previous ${edition} fixture between ${home} and ${away}.`,
  `It was a first ${edition} meeting on record between ${home} and ${away}.`]);h2hHead=`A first recorded meeting for ${home} and ${away}`;}
 else{const w=meetings.filter(x=>resultFor(x,m.home_team_id)==='W').length,l=meetings.filter(x=>resultFor(x,m.home_team_id)==='L').length,d=meetings.length-w-l;
  h2h=pick(seed,'h2h-record',[
   `The sides had met ${count(meetings.length,'time')} before in ${edition}: ${home} won ${w}, ${away} won ${l} and ${count(d,'match','matches')} ended level.`,
   `Before this game, ${home} and ${away} had played ${count(meetings.length,'time')} in ${edition}, with ${w} ${w===1?'win':'wins'} for ${home}, ${l} for ${away} and ${count(d,'draw')}.`,
   `Previous ${edition} meetings: ${meetings.length}. ${home} ${w}, ${away} ${l}, drawn ${d}.`,
   `${home} had won ${w} and ${away} ${l} of their ${count(meetings.length,'earlier meeting')} in ${edition}; ${d} finished level.`,
   `In ${count(meetings.length,'previous meeting')} in ${edition}, the record stood at ${w} ${w===1?'win':'wins'} for ${home}, ${l} for ${away} and ${count(d,'draw')}.`]);
  h2hHead=w===l?`${home} and ${away} level on past meetings`:`${w>l?home:away} lead the head-to-head ${Math.max(w,l)}-${Math.min(w,l)}`;}
 const best=[fh,fa].filter(Boolean).sort((a,b)=>b.w/b.n-a.w/a.n)[0];
 out.form={heading:best&&best.w>=2?(best.w===best.n?`${best.name} have won their last ${words(best.n)}`:`${best.name} have won ${words(best.w)} of their last ${words(best.n)}`):h2hHead,text:[fh?.text,fa?.text,h2h].filter(Boolean)};
 const tallies=Object.entries(seasonGoals).map(([n,g])=>[proper(n),g]).filter(([n,g])=>n&&g>=2).sort((a,b)=>b[1]-a[1]).slice(0,3);
 if(tallies.length)out.scorers={heading:`${tallies[0][0]} moves to ${count(tallies[0][1],'goal')} in ${edition}`,text:[tallies.length===1?`The goal takes ${tallies[0][0]} to ${count(tallies[0][1],'goal')} in ${edition}.`:`Tallies in ${edition} for today's scorers: ${join(tallies.map(([n,g])=>`${n} ${g}`))}.`]};
 return out;
}

// Rolling-substitution formats (small-sided football): swaps are routine, so reports carry no sub-time sentences.
const ROLLING_FORMATS=new Set(['3s','4s','5s','6s','7s','8s','futsal']);
export function rollingSubs(t={}){const o=t.format_overrides||{};if(o.legacy)return false;return o.sub_mode?o.sub_mode==='rolling':ROLLING_FORMATS.has(t.football_format_code);}
export function buildMatchNews({match:m,tournament:t={},competition:c={},events:input=[],nextFixtures=[],context=null,matchSlug=null,lineupCount=0,editionName=null}){
 const seed=m.id||`${m.home_team_name}-${m.away_team_name}-${m.match_date}`;
 const home=displayName(m.home_team_name)||'Home team',away=displayName(m.away_team_name)||'Away team';
 const hs=num(m.home_score),as=num(m.away_score),homeWon=hs>as,winner=hs>as?home:as>hs?away:null,winnerId=hs>as?m.home_team_id:m.away_team_id,loser=hs>as?away:home;
 const hi=Math.max(hs,as),lo=Math.min(hs,as),ws=`${hi}-${lo}`,score=`${hs}-${as}`,margin=hi-lo;
 const C=displayName(editionName||c.display_name||t.name||c.name)||'the competition';
 const walkover=String(m.result_type||'').toLowerCase()==='walkover';
 const rp=roundPhrase(m.round_name),final=isFinal(m),group=/group|league|pool/i.test(`${m.stage_type||''} ${m.stage||''}`);
 const cp=rp?`${rp} of ${C}`:C;
 const when=m.match_date&&date(m.match_date)?` on ${date(m.match_date)}`:'',venue=venueOf(m.venue),where=venue?` at ${venue}`:'';
 const events=input.filter(accepted),goals=events.filter(e=>['goal','penalty_goal','own_goal'].includes(e.event_type)&&!['PENALTIES','PENALTY_SHOOTOUT'].includes(String(e.period).toUpperCase())),cards=events.filter(e=>['yellow_card','red_card','second_yellow_red','second_yellow'].includes(e.event_type)),subs=rollingSubs(t)?[]:events.filter(e=>e.event_type==='substitution');
 const capMin=num(m.period_duration_minutes||t.period_duration_minutes||45)*num(m.regulation_periods||t.regulation_periods||2)||90;
 const trustworthyTime=e=>e.minute!=null&&num(e.minute)>0&&num(e.minute)<=capMin+10&&!e.metadata?.time_requires_review&&e.metadata?.time_source!=='organizer_assigned_minute';
 const fullGoals=goals.filter(e=>scoringTeam(e,m)===m.home_team_id).length===hs&&goals.filter(e=>scoringTeam(e,m)===m.away_team_id).length===as;
 const timed=!walkover&&goals.length>0&&fullGoals&&goals.every(trustworthyTime);
 const ordered=[...goals].sort((x,y)=>num(x.minute)-num(y.minute)||num(x.event_second)-num(y.event_second));
 // Who scored for the winner, who scored the decisive goal, and whether the winner came from behind.
 const tally=new Map();for(const e of goals.filter(e=>e.event_type!=='own_goal'&&e.team_id===winnerId)){const n=proper(e.player_name);if(n)tally.set(n,(tally.get(n)||0)+1);}
 const hero=[...tally].sort((a,b)=>b[1]-a[1])[0]||null;
 let decisive=null,trailed=false,lateWinner=false,lastEq=null;
 if(timed){let h=0,a=0;for(const e of ordered){const side=scoringTeam(e,m);if(side===m.home_team_id)h++;else a++;const wl=homeWon?h-a:a-h;if(winner&&wl<0)trailed=true;if(winner&&wl===1&&side===winnerId)decisive=e;if(!winner&&h===a)lastEq=e;}
  if(decisive&&num(decisive.minute)>=Math.round(capMin*0.85))lateWinner=true;}
 const decisiveName=decisive&&decisive.event_type!=='own_goal'?proper(decisive.player_name):'';
 // Headline: <Winner> <score> <Loser>: <decisive fact>.
 let fact;
 if(walkover)fact=null;
 else if(winner){
  if(final)fact=hero&&hero[1]>=2?pick(seed,'hf',[`${hero[0]} ${hero[1]===2?'double':'hat-trick'} wins the final`,`${hero[0]} ${hero[1]===2?'scores twice':'hits a hat-trick'} as ${winner} take the title`,`${winner} crowned champions behind ${poss(hero[0])} ${hero[1]===2?'double':'hat-trick'}`])
   :decisiveName?pick(seed,'hf',[`${decisiveName} goal wins the final`,`${decisiveName} strikes as ${winner} take the title`,`${winner} crowned champions after ${decisiveName} winner`])
   :pick(seed,'hf',[`${winner} win the final`,`${winner} take the ${C} title`,`${winner} crowned ${C} champions`]);
  else if(hero&&hero[1]>=3)fact=pick(seed,'hf',[`${hero[0]} hat-trick sinks ${loser}`,`${hero[0]} scores three in ${rp||C}`,`${hero[0]} hat-trick does the damage`,`${hero[0]} hits three as ${winner} win`,`treble for ${hero[0]}`]);
  else if(trailed&&decisiveName)fact=pick(seed,'hf',[`${decisiveName} completes the comeback`,`${winner} come from behind, ${decisiveName} with the winner`,`${decisiveName} winner caps a comeback`,`comeback finished by ${decisiveName}`,`${winner} fight back as ${decisiveName} decides it`]);
  else if(lateWinner&&decisiveName)fact=pick(seed,'hf',[`${decisiveName} strikes late to win it`,`late ${decisiveName} goal decides it`,`${decisiveName} settles it in the ${ordinal(num(decisive.minute))} minute`,`${decisiveName} with a late winner`,`${decisiveName} leaves it late`]);
  else if(hero&&hero[1]===2)fact=pick(seed,'hf',[`${hero[0]} double settles it`,`${hero[0]} scores twice`,`two goals from ${hero[0]}`,`${hero[0]} brace does the job`,`${hero[0]} double sees ${winner} through`]);
  else if(margin===1&&decisiveName)fact=pick(seed,'hf',[`${decisiveName} goal the difference`,`${decisiveName} scores the winner`,`${decisiveName} decides a tight game`,`${decisiveName} winner in ${rp||C}`,`one goal enough for ${winner}, from ${decisiveName}`]);
  else if(margin>=3)fact=pick(seed,'hf',[`${winner} win by ${words(margin)} in ${rp||C}`,`comfortable afternoon for ${winner}`,tally.size>=2?`${words(tally.size)} different scorers for ${winner}`:`${winner} score ${words(hi)}`,`${winner} pull clear of ${loser}`,`${winner} ease through ${rp||'the fixture'}`]);
  else if(decisiveName||hero)fact=`${decisiveName||hero[0]} on target as ${winner} win`;
  else fact=pick(seed,'hf',[`${winner} win in ${rp||C}`,`${winner} take the win in ${rp||C}`,group?`three points for ${winner}`:`victory for ${winner}`]);
 }else if(hs===0)fact=pick(seed,'hf',[`no way through in ${rp||C}`,`goalless in ${rp||C}`,`stalemate in ${rp||C}`,`honours even, no goals`,`clean sheets at both ends`]);
 else{const eqName=lastEq&&lastEq.event_type!=='own_goal'?proper(lastEq.player_name):'';const late=lastEq&&num(lastEq.minute)>=Math.round(capMin*0.85);
  fact=eqName?(late?pick(seed,'hf',[`late ${eqName} equaliser`,`${eqName} levels it late`,`${eqName} rescues a draw late on`]):pick(seed,'hf',[`${eqName} equaliser earns a share`,`${eqName} levels it`,`${eqName} on target in a draw`])):pick(seed,'hf',[`honours even in ${rp||C}`,`level after ${capMin} minutes`,`spoils shared in ${rp||C}`]);}
 const title=scrubText(walkover?`${winner||home} awarded ${ws} walkover against ${loser}`:winner?`${winner} ${ws} ${loser}: ${cap(fact)}`:`${home} ${score} ${away}: ${cap(fact)}`);
 // Lead paragraph.
 const heroLine=walkover?'':winner?(hero?hero[1]>=2?pick(seed,'hero',[`${hero[0]} scored ${words(hero[1])} of the goals.`,`${hero[0]} led the way with ${count(hero[1],'goal')}.`,`${hero[0]} was the difference with ${count(hero[1],'goal')}.`,`${count(hero[1],'goal')} came from ${hero[0]}.`,`${hero[0]} finished with ${count(hero[1],'goal')}.`]):decisiveName?pick(seed,'hero',[`${decisiveName} scored the decisive goal${timed?` in the ${ordinal(num(decisive.minute))} minute`:''}.`,`The winning goal came from ${decisiveName}${timed?` in the ${ordinal(num(decisive.minute))} minute`:''}.`,`${decisiveName} got the goal that settled it${timed?`, in the ${ordinal(num(decisive.minute))} minute`:''}.`,`${decisiveName} struck the winner${timed?` on ${num(decisive.minute)} minutes`:''}.`,`It was ${decisiveName} who made the difference${timed?` in the ${ordinal(num(decisive.minute))} minute`:''}.`]):'':''):'';
 let lead;
 if(walkover)lead=`${winner||home} have been awarded a ${ws} walkover against ${loser} in ${cp}${when}. The result was an administrative award, so the fixture does not count as a played match.`;
 else if(winner){const verb=margin>=3?pick(seed,'verb',['comfortably beat','eased past','beat','saw off','ran past']):pick(seed,'verb',['beat','defeated','edged','overcame','got the better of']);
  lead=pick(seed,'lead',[`${winner} ${verb} ${loser} ${ws} in ${cp}${when}${where}.`,
   when?`${cap(when.trim())}${where}, ${winner} ${verb} ${loser} ${ws} in ${cp}.`:`${winner} ${verb} ${loser} ${ws} in ${cp}${where}.`,
   `${winner} ran out ${ws} winners against ${loser} in ${cp}${when}${where}.`,
   `${winner} took a ${ws} win over ${loser} in ${cp}${when}${where}.`,
   `${loser} were beaten ${ws} by ${winner} in ${cp}${when}${where}.`]);
  if(heroLine)lead+=` ${heroLine}`;}
 else if(hs===0)lead=pick(seed,'lead',[`${home} and ${away} played out a goalless draw in ${cp}${when}${where}.`,`Neither ${home} nor ${away} could find a goal in ${cp}${when}${where}.`,`${home} and ${away} finished 0-0 in ${cp}${when}${where}.`,`There were no goals between ${home} and ${away} in ${cp}${when}${where}.`,`${home} and ${away} shared a 0-0 draw in ${cp}${when}${where}.`]);
 else lead=pick(seed,'lead',[`${home} and ${away} drew ${score} in ${cp}${when}${where}.`,`${home} and ${away} finished level at ${score} in ${cp}${when}${where}.`,`It ended ${score} between ${home} and ${away} in ${cp}${when}${where}.`,`${home} and ${away} shared a ${score} draw in ${cp}${when}${where}.`,`Neither side could be separated as ${home} and ${away} drew ${score} in ${cp}${when}${where}.`]);
 lead=scrubText(lead);
 const parts=[P(lead)];
 if(m.id&&!walkover)parts.push(code('match-card',{id:m.id}));
 // Goal narrative, under a heading that says what happened.
 const story=[];
 if(!walkover&&goals.length){
  if(timed){let h=0,a=0;let i=0;
   for(const e of ordered){const side=scoringTeam(e,m),team=side===m.home_team_id?home:away,opp=side===m.home_team_id?away:home;const before=side===m.home_team_id?h-a:a-h;if(side===m.home_team_id)h++;else a++;const after=side===m.home_team_id?h-a:a-h;const big=Math.max(h,a),small=Math.min(h,a);
    const s=proper(e.player_name)||'an unnamed scorer',min=ordinal(num(e.minute)),n=num(e.minute),k=`goal${i++}`;
    const kind=e.event_type==='penalty_goal'?pick(seed,`${k}-pen`,[' from the penalty spot',' from twelve yards',' with a penalty',' from the spot',' with a spot kick']):'';
    let line;
    if(e.event_type==='own_goal')line=pick(seed,k,[`An own goal by ${s} added to ${poss(team)} total in the ${min} minute`,`${opp} conceded an own goal in the ${min} minute, ${s} the player credited, adding to ${poss(team)} tally`,`The ${min} minute brought an own goal by ${s}, counted for ${team}`,`${team} were helped by an own goal from ${s} in the ${min} minute`,`${s} was credited with an own goal in the ${min} minute, adding to ${poss(team)} score`]);
    else if(before===0&&h+a===1)line=pick(seed,k,[`${s} opened the scoring for ${team}${kind} in the ${min} minute`,`${s} broke the deadlock${kind} after ${n} minutes for ${team}`,`${team} went ahead in the ${min} minute through ${s}${kind}`,`The breakthrough came in the ${min} minute, ${s} scoring${kind} for ${team}`,`${s} put ${team} in front${kind} after ${n} minutes`]);
    else if(after===0)line=pick(seed,k,[`${s} levelled for ${team}${kind} in the ${min} minute to make it ${h}-${a}`,`${team} were back on terms in the ${min} minute when ${s} scored${kind}`,`${s} pulled ${team} level at ${h}-${a}${kind} in the ${min} minute`,`The equaliser came in the ${min} minute, ${s} scoring${kind} for ${team}`,`${s} brought ${team} level${kind} on ${n} minutes`]);
    else if(before===0)line=pick(seed,k,[`${s} edged ${team} ahead at ${big}-${small}${kind} in the ${min} minute`,`${team} went in front in the ${min} minute, ${s} scoring${kind}`,`${s} struck${kind} in the ${min} minute to make it ${big}-${small} to ${team}`,`${team} took the lead through ${s}${kind} in the ${min} minute`,`${s} put ${team} ${big}-${small} up${kind} in the ${min} minute`]);
    else if(after>0)line=pick(seed,k,[`${s} extended ${poss(team)} lead to ${big}-${small}${kind} in the ${min} minute`,`${s} made it ${big}-${small} to ${team}${kind} in the ${min} minute`,`${team} added another in the ${min} minute through ${s}${kind}`,`The margin grew to ${big}-${small} when ${s} scored${kind} for ${team} in the ${min} minute`,`${s} stretched the lead to ${big}-${small}${kind} after ${n} minutes`]);
    else line=pick(seed,k,[`${s} pulled one back for ${team}${kind} in the ${min} minute`,`${team} reduced the gap through ${s}${kind} in the ${min} minute`,`${s} cut the deficit to ${big}-${small}${kind} in the ${min} minute`,`${s} gave ${team} hope with a ${min}-minute goal${kind}`,`A ${min}-minute goal from ${s}${kind} brought ${team} back within ${words(big-small)}`]);
    const as_=e.event_type!=='own_goal'?proper(e.related_player_name):'';
    if(as_)line+=pick(seed,`${k}-ast`,[`, set up by ${as_}`,`, with ${as_} providing the assist`,`, from ${poss(as_)} pass`,`, after the assist from ${as_}`,`, ${as_} supplying the final ball`]);
    story.push(line+'.');}
  }else{
   const scorers=new Map();for(const e of goals){const team=scoringTeam(e,m)===m.home_team_id?home:away,key=`${proper(e.player_name)||'?'}|${e.event_type==='own_goal'?'own':team}`;const row=scorers.get(key)||{name:proper(e.player_name)||'an unnamed player',team,own:e.event_type==='own_goal',count:0};row.count++;scorers.set(key,row);}
   story.push([...scorers.values()].map((r,i)=>r.own?`The goal record also includes an own goal by ${r.name}, credited to ${r.team}.`:pick(seed,`sc${i}`,[`${cap(r.name)} scored ${r.count===1?'once':words(r.count)+' times'} for ${r.team}.`,`${cap(r.name)} is credited with ${count(r.count,'goal')} for ${r.team}.`,`${r.team} got ${r.count===1?'a goal':words(r.count)+' goals'} from ${r.name}.`,`${cap(r.name)} found the net ${r.count===1?'once':words(r.count)+' times'} for ${r.team}.`,`For ${r.team}, ${r.name} scored ${count(r.count,'goal')}.`])).join(' '));
   if(!fullGoals)story.push('The scorer details currently recorded do not account for every goal in the published result. Further confirmed details can be added to the match record.');
  }
 }else if(!walkover&&hs+as>0)story.push('Scorer details have not yet been confirmed in the official match record. The final result stands in the Match Centre.');
 if(story.length){
  const opener=timed?ordered[0]:null,openerName=opener&&opener.event_type!=='own_goal'?proper(opener.player_name):'';
  const heading=trailed&&winner?`${winner} came from behind`:winner&&margin>=3?`${winner} scored ${words(hi)}${lo?`, conceded ${words(lo)}`:' without reply'}`:openerName?`${openerName} struck first after ${num(opener.minute)} minutes`:goals.length?`${count(goals.length,'goal')} on the record`:`A ${score} finish`;
  parts.push(H2(heading));
  for(let i=0;i<story.length;i+=2)parts.push(P(story.slice(i,i+2).join(' ')));
 }
 if(m.id&&!walkover)parts.push(code('team-stats',{id:m.id}));
 // Discipline and changes.
 if(!walkover&&(cards.length||subs.length)){
  const yellow=cards.filter(e=>['yellow_card','second_yellow_red','second_yellow'].includes(e.event_type)).length,reds=cards.filter(e=>['red_card','second_yellow_red','second_yellow'].includes(e.event_type));
  const firstRed=reds.map(e=>proper(e.player_name)).find(Boolean);
  parts.push(H2(reds.length?(firstRed?`${firstRed} sent off`:`${count(reds.length,'red card')} shown`):cards.length?`${count(yellow,'booking')}${subs.length?` and ${count(subs.length,'change')}`:''}`:`${count(subs.length,'substitution')} made`));
  const summary=join([yellow?count(yellow,'yellow card'):'',reds.length?count(reds.length,'red card'):''].filter(Boolean));
  if(cards.length)parts.push(P(`${pick(seed,'cards',[`The referee showed ${summary}.`,`The disciplinary record lists ${summary}.`,`The match produced ${summary}.`,`Cards shown: ${summary}.`,`There ${cards.length===1?'was':'were'} ${summary} in all.`])} ${pick(seed,'cardlist',['Booked or sent off:','Carded:','On the card list:','Players carded:','Shown cards:'])} ${join(cards.map(e=>`${proper(e.player_name)||'an unidentified player'} (${e.event_type==='red_card'?'straight red':e.event_type==='yellow_card'?'yellow card':'second yellow and red'})`))}.`));
  if(subs.length){const changes=subs.map(e=>{const on=proper(e.player_name),off=proper(e.related_player_name);const t=String(e.period).toUpperCase()==='HALF_TIME'?' at half-time':trustworthyTime(e)?` in the ${ordinal(num(e.minute))} minute`:'';return on&&off?`${on} replace ${off}${t}`:on?`${on} come on${t}`:off?`${off} make way${t}`:'';}).filter(Boolean);
   if(changes.length)parts.push(P(`${pick(seed,'subs',['The recorded substitutions saw','Changes during the match saw','The match sheet shows','Substitutions saw','The changes saw'])} ${join(changes)}. ${subs.some(e=>!trustworthyTime(e)&&String(e.period).toUpperCase()!=='HALF_TIME')?'Some substitution timings remain subject to confirmation.':''}`));}
 }
 // Context sections: table, form and scorers, each with an insight heading.
 const ctx=context&&typeof context==='object'?context:{};
 if(!walkover&&ctx.form){parts.push(H2(ctx.form.heading));for(const t of ctx.form.text)parts.push(P(t));if(m.id)parts.push(code('form-guide',{id:m.id}));}
 if(!walkover&&ctx.scorers){parts.push(H2(ctx.scorers.heading));for(const t of ctx.scorers.text)parts.push(P(t));}
 if(!walkover&&lineupCount>0&&m.id){parts.push(H2(pick(seed,'lu',[`Who started for ${home} and ${away}`,`How ${home} and ${away} lined up`,`The starting XIs: ${home} and ${away}`.replace('XIs',num(t.players_on_field)&&num(t.players_on_field)!==11?'line-ups':'XIs'),`${home} and ${away}: who played`,`The players ${home} and ${away} sent out`])));parts.push(code('lineups',{id:m.id}));}
 // What it means: points, table and what comes next.
 const means=[];
 if(walkover)means.push('The awarded score counts towards the competition standings. It does not create player goals, appearances, minutes played, clean sheets or performance awards.');
 else if(final&&winner)means.push(pick(seed,'mean-final',[`${winner} are ${C} champions.`,`The title goes to ${winner}.`,`${winner} finish the competition as champions.`,`${winner} take the ${C} trophy.`,`${winner} end ${C} as winners.`]));
 else if(group){const win=num(t.victory_points??3),draw=num(t.draw_points??1),lose=num(t.defeat_points??0);
  means.push(winner?pick(seed,'mean-pts',[`${winner} take ${count(win,'point')} from the game; ${loser} ${lose?`get ${count(lose,'point')}`:'leave with nothing'}.`,`The win is worth ${count(win,'point')} to ${winner}.`,`${winner} collect ${count(win,'point')}, while ${loser} ${lose?`receive ${count(lose,'point')}`:'stay where they were'}.`,`${count(win,'point')} for ${winner}${lose?`, ${count(lose,'point')} for ${loser}`:''}.`,`${winner} add ${count(win,'point')} to their total.`]):pick(seed,'mean-pts',[`Both sides take ${count(draw,'point')}.`,`The draw gives ${home} and ${away} ${count(draw,'point')} each.`,`${count(draw,'point')} apiece.`,`Each team adds ${count(draw,'point')} to its total.`,`${home} and ${away} both move on ${count(draw,'point')} better off.`]));}
 else if(winner&&rp)means.push(pick(seed,'mean-ko',[`${winner} progress from ${rp}; ${poss(loser)} run ends here.`,`${winner} go through, and ${loser} are out.`,`${loser} exit ${C}, while ${winner} advance.`,`The result sends ${winner} into the next round.`,`${winner} are through to the next stage of ${C}.`]));
 if(!walkover&&ctx.table)means.push(...ctx.table.text);
 const next=nextFixtures.filter(n=>n.id!==m.id&&n.match_date&&n.match_date>=m.match_date&&[n.home_team_id,n.away_team_id].some(id=>[m.home_team_id,m.away_team_id].includes(id))).slice(0,2);
 for(const [i,n] of next.entries()){const tm=String(n.match_time||'').slice(0,5);const at=tm&&!/^00:00/.test(tm)?` at ${tm}`:'';const nh=displayName(n.home_team_name),na=displayName(n.away_team_name);if(nh&&na)means.push(pick(seed,`next${i}`,[`Next up: ${nh} v ${na} on ${date(n.match_date)}${at}.`,`${nh} play ${na} next, on ${date(n.match_date)}${at}.`,`The fixture list has ${nh} against ${na} on ${date(n.match_date)}${at}.`,`${nh} and ${na} meet on ${date(n.match_date)}${at}.`,`Coming up on ${date(n.match_date)}${at}: ${nh} v ${na}.`]));}
 if(means.length){parts.push(H2('What it means'));for(const t of means)parts.push(P(t));}
 // Player of the match.
 const potm=walkover?'':proper(m.man_of_match_name);
 if(potm){parts.push(H2(`Player of the match: ${potm}`));parts.push(P(pick(seed,'potm',[`${potm} was named Player of the Match.`,`The Player of the Match award went to ${potm}.`,`${potm} took the Player of the Match award.`,`Officials named ${potm} Player of the Match.`,`${potm} was picked as the standout player.`])));}
 if(m.id&&!walkover)parts.push(code('potm',{id:m.id}));
 // Minute-by-minute record (kept as text so search engines and readers without the widget still have it).
 const timing=e=>e.minute==null?'Time not recorded':`${num(e.minute)}′${e.metadata?.time_source==='organizer_assigned_minute'?' (organizer-assigned)':e.metadata?.time_requires_review||num(e.minute)>capMin+10?' (reported, awaiting confirmation)':''}`;
 let facts='';
 if(!walkover&&goals.length)facts+=`<h3>Goals</h3><ul>${goals.map(e=>`<li>${esc(timing(e))}: ${esc(proper(e.player_name)||'Scorer not recorded')}${e.event_type==='own_goal'?' (own goal)':e.event_type==='penalty_goal'?' (penalty)':''}${proper(e.related_player_name)&&e.event_type!=='own_goal'?`; assist: ${esc(proper(e.related_player_name))}`:''}</li>`).join('')}</ul>`;
 if(cards.length)facts+=`<h3>Cards</h3><ul>${cards.map(e=>`<li>${esc(timing(e))}: ${esc(proper(e.player_name)||'Player not recorded')}, ${esc(e.event_type.replaceAll('_',' '))}</li>`).join('')}</ul>`;
 if(!walkover&&subs.length)facts+=`<h3>Substitutions</h3><ul>${subs.map(e=>`<li>${esc(String(e.period).toUpperCase()==='HALF_TIME'?'Half-time':timing(e))}: ${esc(proper(e.player_name)||'Player not recorded')} on for ${esc(proper(e.related_player_name)||'player not recorded')}</li>`).join('')}</ul>`;
 if(facts)parts.push(H2(`${home} ${score} ${away}, minute by minute`)+facts);
 const url=`https://skor.africa/matches/${encodeURIComponent(matchSlug||m.id)}`;
 parts.push(`<p><a href="${esc(url)}">${esc(pick(seed,'cta',['See the full timeline, line-ups and ratings on SKOR','Open the match centre on SKOR for the timeline, line-ups and ratings','Follow the full match record on SKOR','View the timeline, line-ups and player ratings on SKOR','See every event from this match on SKOR']))} →</a></p>`);
 const content=parts.filter(Boolean).join('');
 const standfirst=scrubText(walkover?lead:heroLine||(fact?`${cap(fact)}.`:'')||lead);
 const clip=(s,n)=>{if(s.length<=n)return s;const cut=s.slice(0,n-1);return `${cut.slice(0,Math.max(cut.lastIndexOf(' '),n-20)).replace(/[\s,;:.-]+$/,'')}…`;};
 const short=walkover?title:winner?`${winner} ${ws} ${loser}`:`${home} ${score} ${away}`;
 const seoTitle=clip(`${short} | ${C}`.length<=60?`${short} | ${C}`:short,60);
 const review_flag=walkover?null:final?'final':isDerby(m)?'derby':(group&&!nextFixtures.length&&(ctx.leaders||[]).some(id=>[m.home_team_id,m.away_team_id].includes(id))?'title_decider':null);
 const words_=content.replace(/\[[^\]]*\]/g,' ').replace(/<[^>]*>/g,' ').split(/\s+/).filter(Boolean).length;
 return {title,subtitle:standfirst,excerpt:clip(lead,330),content,cover_image:competitionReportLogo(c,t),cover_image_url:competitionReportLogo(c,t),seo_title:seoTitle,seo_description:clip(lead,155),seo_keywords:[C,home,away,'match report','SKOR News'].join(', '),reading_time:Math.max(1,Math.ceil(words_/220)),source_type:'verified_match_news',source_url:url,review_flag,priority:final||review_flag==='title_decider'?'high':'normal'};
}
