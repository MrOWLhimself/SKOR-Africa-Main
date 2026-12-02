const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const proper=v=>{const s=String(v||'').trim();if(!s)return s;if(s===s.toUpperCase()&&/[A-Z]/.test(s))return s.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());return s.split(/\s+/).map(w=>w===w.toLowerCase()?w.charAt(0).toUpperCase()+w.slice(1):w).join(' ');};
const poss=n=>/s$/i.test(n)?`${n}'`:`${n}'s`;
const groupLabel=g=>/group|pool|league|table/i.test(g)?g:`the ${g} group`;
const ordinal=n=>`${n}${n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th')}`;
const join=items=>items.length<3?items.join(' and '):`${items.slice(0,-1).join(', ')} and ${items.at(-1)}`;
const date=v=>v?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Lagos'}).format(new Date(`${v}T12:00:00Z`)):'';
const accepted=e=>!e.status||['approved','confirmed','verified','published'].includes(String(e.status).toLowerCase());
const scoringTeam=(e,m)=>e.event_type==='own_goal'?(e.team_id===m.home_team_id?m.away_team_id:m.home_team_id):e.team_id;
export function competitionReportLogo(competition={},tournament={}){
 return [competition.logo_url,tournament.logo_url].find(url=>typeof url==='string'&&/^https:\/\//i.test(url.trim()))?.trim()||null;
}
const done=x=>['completed','finished','full time','full-time','ft','ended'].includes(String(x?.status||'').toLowerCase());
const stamp=x=>`${x.match_date||''}T${String(x.match_time||'00:00').slice(0,5)}`;
const resultFor=(x,id)=>{const mine=x.home_team_id===id?num(x.home_score):num(x.away_score),theirs=x.home_team_id===id?num(x.away_score):num(x.home_score);return mine>theirs?'W':mine<theirs?'L':'D';};
const count=(n,one,many=`${one}s`)=>`${n} ${n===1?one:many}`;
// Context built only from SKOR records: table position, competition form, previous meetings, scorer tallies.
export function buildContext({match:m,standings=[],tournamentMatches=[],seasonGoals={},edition='the competition'}){
 const home=m.home_team_name||'Home team',away=m.away_team_name||'Away team',out=[];const p=t=>{if(t)out.push(`<p>${esc(t)}</p>`);};
 const sections=[];
 const rows=new Map();for(const r of standings){const prev=rows.get(r.team_id);if(!prev||(r.stage_id&&!prev.stage_id)||String(r.updated_at||'')>String(prev.updated_at||''))rows.set(r.team_id,r);}
 const hr=rows.get(m.home_team_id),ar=rows.get(m.away_team_id);
 if(hr&&ar&&/group|league/i.test(`${m.stage_type||''} ${m.stage||''} ${m.group_name||''}`)){
  const rank=r=>{if(num(r.rank_position)>0)return num(r.rank_position);const peers=[...rows.values()].filter(x=>(x.group_name||'')===(r.group_name||'')).sort((a,b)=>num(b.points)-num(a.points)||num(b.goal_difference)-num(a.goal_difference));return peers.findIndex(x=>x.team_id===r.team_id)+1;};
  const where=r=>`${ordinal(rank(r))}${r.group_name?` in ${groupLabel(r.group_name)}`:' in the table'} with ${count(num(r.points),'point')} from ${count(num(r.played),'match','matches')}`;
  const gd=r=>num(r.goal_difference);
  sections.push(`<h2>Where it leaves them</h2><p>${esc(`After this result, ${home} sit ${where(hr)} (goal difference ${gd(hr)>0?'+':''}${gd(hr)}). ${away} are ${where(ar)} (goal difference ${gd(ar)>0?'+':''}${gd(ar)}).`)}</p><p>${esc(`${home} have a record of ${count(num(hr.won),'win')}, ${count(num(hr.drawn),'draw')} and ${count(num(hr.lost),'defeat')} so far, while ${away} have ${count(num(ar.won),'win')}, ${count(num(ar.drawn),'draw')} and ${count(num(ar.lost),'defeat')}.`)}</p>`);
 }
 const played=tournamentMatches.filter(x=>done(x)&&String(x.result_type||'').toLowerCase()!=='walkover'&&stamp(x)<=stamp(m)).sort((a,b)=>stamp(b).localeCompare(stamp(a)));
 const formOf=id=>played.filter(x=>[x.home_team_id,x.away_team_id].includes(id));
 const fh=formOf(m.home_team_id),fa=formOf(m.away_team_id);
 const form=[];
 const describe=(name,id,list)=>{if(list.length<2)return'';const letters=list.slice(0,5).map(x=>resultFor(x,id));const gf=list.reduce((t,x)=>t+(x.home_team_id===id?num(x.home_score):num(x.away_score)),0),ga=list.reduce((t,x)=>t+(x.home_team_id===id?num(x.away_score):num(x.home_score)),0);return `${poss(name)} last ${letters.length} results in ${edition} read ${letters.join('-')} (most recent first). Across ${count(list.length,'completed match','completed matches')} they have scored ${gf} and conceded ${ga}.`;};
 const a1=describe(home,m.home_team_id,fh),a2=describe(away,m.away_team_id,fa);if(a1)form.push(a1);if(a2)form.push(a2);
 const meetings=played.filter(x=>x.id!==m.id&&[x.home_team_id,x.away_team_id].includes(m.home_team_id)&&[x.home_team_id,x.away_team_id].includes(m.away_team_id));
 let h2h;
 if(!meetings.length)h2h=`This was the first meeting between ${home} and ${away} recorded in ${edition} on SKOR Africa.`;
 else{const w=meetings.filter(x=>resultFor(x,m.home_team_id)==='W').length,l=meetings.filter(x=>resultFor(x,m.home_team_id)==='L').length,d=meetings.length-w-l;h2h=`The sides had met ${count(meetings.length,'time')} before in ${edition}: ${home} won ${w}, ${away} won ${l} and ${count(d,'match','matches')} ended level.`;}
 sections.push(`<h2>Form and head-to-head</h2>${form.map(t=>`<p>${esc(t)}</p>`).join('')}<p>${esc(h2h)}</p>`);
 const tallies=Object.entries(seasonGoals).filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,3);
 if(tallies.length)sections.push(`<h2>Scoring charts</h2><p>${esc(tallies.map(([name,n])=>`${proper(name)} now has ${n} goals in ${edition}`).join('; ')+'.')}</p>`);
 return out.join('')+sections.join('');
}
export function buildMatchNews({match:m,tournament:t={},competition:c={},events:input=[],nextFixtures=[],context=''}){
 const home=m.home_team_name||'Home team',away=m.away_team_name||'Away team',hs=num(m.home_score),as=num(m.away_score),winner=hs>as?home:as>hs?away:null,winnerId=hs>as?m.home_team_id:m.away_team_id,loser=hs>as?away:home,winScore=`${Math.max(hs,as)}-${Math.min(hs,as)}`,score=`${hs}-${as}`,edition=t.name||c.name||'the competition',walkover=String(m.result_type).toLowerCase()==='walkover';
 const events=input.filter(accepted),goals=events.filter(e=>['goal','penalty_goal','own_goal'].includes(e.event_type)&&!['PENALTIES','PENALTY_SHOOTOUT'].includes(String(e.period).toUpperCase())),cards=events.filter(e=>['yellow_card','red_card','second_yellow_red','second_yellow'].includes(e.event_type)),subs=events.filter(e=>e.event_type==='substitution');
 const paragraphs=[];const p=text=>{if(text)paragraphs.push(`<p>${esc(text)}</p>`);};
 const players=new Map();for(const e of goals.filter(e=>e.event_type!=='own_goal'&&e.team_id===winnerId)){const name=proper(e.player_name);if(name&&!/^unknown/i.test(name))players.set(name,(players.get(name)||0)+1);}
 const hero=[...players].sort((a,b)=>b[1]-a[1])[0];
 let title=walkover?`${winner||home} awarded ${winScore} walkover against ${loser}`:winner?(hero?.[1]>=2?`${hero[0]} ${hero[1]===2?'double':hero[1]===3?'hat-trick':`${hero[1]}-goal haul`} helps ${winner} beat ${loser} ${winScore}`:`${winner} beat ${loser} ${winScore} in ${edition}`):`${home} and ${away} ${hs===0?'finish goalless':`share the points in ${score} draw`}`;
 // Points language is reserved for a group or league fixture.
 const group=/group|league/i.test(`${m.stage_type||''} ${m.stage||''}`);
 if(!group&&!winner)title=`${home} and ${away} finish level at ${score}`;
 const when=m.match_date?` on ${date(m.match_date)}`:'',where=m.venue?` at ${m.venue}`:'';
 const lead=walkover?`${winner||home} have been awarded a ${winScore} walkover against ${loser} in ${edition}${when}. The result was an administrative award, so the fixture does not count as a played match.`:winner?`${winner} defeated ${loser} ${winScore} in ${edition}${when}${where}. ${m.round_name?`The result came in ${m.round_name}${m.group_name?`, ${m.group_name}`:''}.`:`The published final score was ${home} ${score} ${away}.`}`:`${home} and ${away} finished ${score} in ${edition}${when}${where}. ${hs===0?'Neither side scored in the completed fixture.':`Both teams scored ${hs} goal${hs===1?'':'s'} as the match ended level.`}`;
 p(lead);
 const cap=num(m.period_duration_minutes||t.period_duration_minutes||45)*num(m.regulation_periods||t.regulation_periods||2);
 const trustworthyTime=e=>e.minute!=null&&num(e.minute)<=cap+10&&!e.metadata?.time_requires_review&&e.metadata?.time_source!=='organizer_assigned_minute';
 const fullGoals=goals.filter(e=>scoringTeam(e,m)===m.home_team_id).length===hs&&goals.filter(e=>scoringTeam(e,m)===m.away_team_id).length===as;
 if(!walkover&&goals.length){
  if(fullGoals&&goals.every(trustworthyTime)){
   let h=0,a=0;const sentences=[];
   for(const e of [...goals].sort((x,y)=>num(x.minute)-num(y.minute)||num(x.event_second)-num(y.event_second))){const side=scoringTeam(e,m),team=side===m.home_team_id?home:away,oldH=h,oldA=a;if(side===m.home_team_id)h++;else a++;const scorer=proper(e.player_name)||'an unnamed scorer',kind=e.event_type==='penalty_goal'?' from the penalty spot':'';let line=e.event_type==='own_goal'?`An own goal by ${scorer} added to ${team}'s score`:`${scorer} scored for ${team}${kind}`;line+=` in the ${ordinal(num(e.minute))} minute`;if(h===a)line+=` to bring the score level at ${h}-${a}`;else if(oldH===oldA)line+=` to put ${team} ahead`;else line+=`, making the score ${h}-${a}`;if(e.event_type!=='own_goal'&&e.related_player_name)line+=`, with ${proper(e.related_player_name)} credited with the assist`;sentences.push(line+'.');}
   for(let i=0;i<sentences.length;i+=3)p(sentences.slice(i,i+3).join(' '));
  }else{
   const scorers=new Map();for(const e of goals){const team=scoringTeam(e,m)===m.home_team_id?home:away,key=`${e.player_name||'Scorer not recorded'}|${e.event_type==='own_goal'?'own':team}`;const row=scorers.get(key)||{name:proper(e.player_name)||'An unnamed player',team,own:e.event_type==='own_goal',count:0};row.count++;scorers.set(key,row);}
   p([...scorers.values()].map(r=>r.own?`The goal record also includes an own goal by ${r.name}, credited to ${r.team}.`:`${r.name} is credited with ${r.count===2?'two goals':r.count===3?'three goals':`${r.count} goal${r.count===1?'':'s'}`} for ${r.team}.`).join(' '));
   if(!fullGoals)p('The scorer details currently recorded do not account for every goal in the published result. Further confirmed details can be added to the match record.');
  }
 }else if(!walkover&&hs+as>0)p('Scorer details have not yet been confirmed in the published match record. The final result remains available in the Match Centre.');
 if(!walkover&&group){const win=num(t.victory_points??3),draw=num(t.draw_points??1);p(winner?`${winner} take ${win} point${win===1?'':'s'} from the fixture${m.group_name?` in ${m.group_name}`:''}. ${loser} receive ${num(t.defeat_points)} point${num(t.defeat_points)===1?'':'s'} under the competition's points system.`:`Both teams take ${draw} point${draw===1?'':'s'} from the fixture${m.group_name?` in ${m.group_name}`:''}. The ${score} result is recorded as a draw in the group-stage standings.`);}
 if(!walkover&&subs.length){const changes=subs.map(e=>`${proper(e.player_name)||'an unnamed substitute'} replace ${proper(e.related_player_name)||'an unnamed player'}${String(e.period).toUpperCase()==='HALF_TIME'?' at half-time':trustworthyTime(e)?` in the ${ordinal(num(e.minute))} minute`:''}`);p(`The recorded substitutions saw ${join(changes)}. ${subs.some(e=>!trustworthyTime(e)&&String(e.period).toUpperCase()!=='HALF_TIME')?'Some substitution timings remain subject to confirmation.':'The changes are listed in the match timeline alongside the scoring and disciplinary events.'}`);}
 if(cards.length){const yellow=cards.filter(e=>['yellow_card','second_yellow_red','second_yellow'].includes(e.event_type)).length,red=cards.filter(e=>['red_card','second_yellow_red','second_yellow'].includes(e.event_type)).length;p(`The disciplinary record lists ${yellow} caution${yellow===1?'':'s'}${red?` and ${red} dismissal${red===1?'':'s'}`:''}. ${join(cards.map(e=>`${proper(e.player_name)||'an unidentified player'} (${e.event_type==='red_card'?'straight red':e.event_type==='yellow_card'?'yellow card':'second yellow and red'})`))} appear in the confirmed event list.`);}
 if(walkover)p('The awarded score counts towards the competition standings. It does not create player goals, appearances, minutes played, clean sheets or performance awards.');
 if(!walkover&&m.man_of_match_name)p(`${proper(m.man_of_match_name)} is listed as the Player of the Match. The award is attached to the completed fixture in the official match record.`);
 const next=nextFixtures.filter(n=>n.id!==m.id&&n.match_date&&n.match_date>=m.match_date&&[n.home_team_id,n.away_team_id].some(id=>[m.home_team_id,m.away_team_id].includes(id))).slice(0,2);
 if(next.length)p(next.map(n=>`The upcoming programme lists ${n.home_team_name} against ${n.away_team_name} on ${date(n.match_date)}${n.match_time?` at ${String(n.match_time).slice(0,5)}`:''}.`).join(' '));
 const timing=e=>e.minute==null?'Time not recorded':`${num(e.minute)}′${e.metadata?.time_source==='organizer_assigned_minute'?' (organizer-assigned)':e.metadata?.time_requires_review||num(e.minute)>cap+10?' (reported, awaiting confirmation)':''}`;
 let facts=`<h2>Match details</h2><p>${esc(`${home} ${score} ${away}${walkover?' (awarded walkover)':''}. ${edition}${m.match_date?`, ${date(m.match_date)}`:''}${m.venue?`, ${m.venue}`:''}.`)}</p>`;
 if(!walkover&&goals.length)facts+=`<h3>Goals</h3><ul>${goals.map(e=>`<li>${esc(timing(e))}: ${esc(proper(e.player_name)||'Scorer not recorded')}${e.event_type==='own_goal'?' (own goal)':e.event_type==='penalty_goal'?' (penalty)':''}${e.related_player_name&&e.event_type!=='own_goal'?`; assist: ${esc(proper(e.related_player_name))}`:''}</li>`).join('')}</ul>`;
 if(cards.length)facts+=`<h3>Cards</h3><ul>${cards.map(e=>`<li>${esc(timing(e))}: ${esc(proper(e.player_name)||'Unknown player')}, ${esc(e.event_type.replaceAll('_',' '))}</li>`).join('')}</ul>`;
 if(!walkover&&subs.length)facts+=`<h3>Substitutions</h3><ul>${subs.map(e=>`<li>${esc(String(e.period).toUpperCase()==='HALF_TIME'?'Half-time':timing(e))}: ${esc(proper(e.player_name))} on for ${esc(proper(e.related_player_name))}</li>`).join('')}</ul>`;
 const url=`https://skor.africa/matches/${encodeURIComponent(m.id)}`;
 const content=paragraphs.join('')+(walkover?'':context)+facts+`<p><a href="${url}">View the full match timeline, lineups and result on SKOR Africa.</a></p>`;
 return {title,subtitle:lead,excerpt:lead.slice(0,330),content,cover_image:competitionReportLogo(c,t),cover_image_url:competitionReportLogo(c,t),seo_title:title,seo_description:lead.slice(0,160),seo_keywords:[edition,home,away,'match report','SKOR Africa'].join(', '),reading_time:Math.max(1,Math.ceil(content.replace(/<[^>]*>/g,' ').split(/\s+/).length/220)),source_type:'verified_match_news',source_url:url};
}
