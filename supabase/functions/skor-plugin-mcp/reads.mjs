// Public-field allowlists. All reads retain the caller's Supabase session and RLS.
export const fields = {
  matches: 'id,tournament_id,season_id,competition_id,sport,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue,round_name,group_name,home_score_pens,away_score_pens,match_period,match_minute,publication_status,result_under_review,updated_at',
  standings: 'id,tournament_id,season_id,team_id,team_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points,points_scored,points_allowed,points_difference,rank_position,points_adjustment,group_name,stage_id,zone_name,division_name,updated_at',
  players: 'id,tournament_id,season_id,team_id,club_id,profile_id,sport_person_id,display_name,jersey_number,position,photo_url',
  clubs: 'id,tournament_id,season_id,club_id,name,logo_url',
  stats: 'tournament_id,season_id,competition_id,profile_id,tournament_player_id,team_id,display_name,goals,assists,yellow_cards,red_cards,appearances,minutes_played,clean_sheets,motm_awards,statistics_source,source_url,checked_at',
  events: 'id,match_id,team_id,profile_id,player_id,player_name,event_type,minute,event_second,period,event_outcome,event_value,status,official_visibility',
};
export const finished = ['completed', 'finished', 'ended', 'full_time', 'full time', 'ft'];
export function aggregatePlayers(rows) {
  const players=new Map();
  for(const row of rows) {
    if(!row.profile_id)continue;
    const player=players.get(row.profile_id)||{profile_id:row.profile_id,display_name:row.display_name,team_ids:[],tournament_ids:[],sources:[],goals:0,assists:0,yellow_cards:0,red_cards:0};
    for(const key of ['goals','assists','yellow_cards','red_cards'])player[key]+=Number(row[key]||0);
    if(!player.team_ids.includes(row.team_id))player.team_ids.push(row.team_id);
    if(!player.tournament_ids.includes(row.tournament_id))player.tournament_ids.push(row.tournament_id);
    player.sources.push({tournament_id:row.tournament_id,statistics_source:row.statistics_source,source_url:row.source_url,checked_at:row.checked_at});
    players.set(row.profile_id,player);
  }
  return [...players.values()];
}
export function dedupeStandings(rows) {
  return [...new Map([...rows].sort((a,b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')))
    .map(r => [[r.tournament_id,r.season_id,r.stage_id,r.group_name,r.team_id].join(':'),r])).values()];
}
const check = response => { if (response.error) throw new Error(response.error.message); return response.data || []; };
async function allRows(makeQuery) {
  const rows = [];
  for (let offset=0; offset<100000; offset+=1000) {
    const page = check(await makeQuery().range(offset,offset+999));
    rows.push(...page);
    if (page.length<1000) return rows;
  }
  throw new Error('This scope is too large. Select a tournament or a narrower season.');
}
export async function resolveScope(db,args) {
  let q = db.from('competitions').select('id,name,slug,sport,is_public,status,current_season_id');
  q = args.competition_id ? q.eq('id',args.competition_id) : q.eq('slug',args.competition_slug);
  const competition = check(await q.limit(1))[0];
  if (!competition) throw new Error('Competition not found.');
  const access = await db.rpc('plugin_competition_access',{p_competition_id:competition.id});
  if (access.error) throw new Error(access.error.message);
  const assigned = Boolean(access.data);
  if (!assigned && (!competition.is_public || ['draft','cancelled'].includes(String(competition.status||'').toLowerCase()))) throw new Error('Competition not found or access denied.');
  const season = args.season_id || (args.tournament_id ? null : competition.current_season_id);
  let tq = db.from('tournaments').select('id,name,slug,season_id,sport,is_public,status').eq('competition_id',competition.id);
  if (season) tq=tq.eq('season_id',season);
  if (args.tournament_id) tq=tq.eq('id',args.tournament_id);
  if (!assigned) tq=tq.eq('is_public',true).not('status','in','(draft,cancelled)');
  const tournaments=check(await tq.order('id').limit(101)).filter(t=>assigned || !['draft','cancelled'].includes(String(t.status||'').toLowerCase()));
  if (tournaments.length>100) throw new Error('Select a season or tournament to narrow this competition.');
  if (!season && !args.tournament_id && new Set(tournaments.map(t=>t.season_id)).size>1)
    throw new Error('No current season is configured. Specify season_id to avoid mixing editions.');
  return {competition:{id:competition.id,name:competition.name,slug:competition.slug,sport:competition.sport},
    season_id:season || tournaments[0]?.season_id || null,tournaments:tournaments.map(t=>({...t,url:`https://skor.africa/tournament/${encodeURIComponent(t.slug||t.id)}`})),assigned,
    competition_url:`https://skor.africa/competition/${encodeURIComponent(competition.slug || competition.id)}`};
}
export async function readCompetition(db,kind,args) {
  const scope=await resolveScope(db,args);
  const ids=scope.tournaments.map(t=>t.id);
  const limit=args.limit || 30, offset=args.offset || 0;
  const envelope={competition:scope.competition,season_id:scope.season_id,tournaments:scope.tournaments,
    competition_url:scope.competition_url,queried_at:new Date().toISOString(),limit,offset};
  if (!ids.length) return {...envelope,items:[],has_more:false};
  const base=(table,columns)=>db.from(table).select(columns).in('tournament_id',ids);
  const stats=()=>{let q=base('player_season_statistics_unified',fields.stats); if(args.team_id)q=q.eq('team_id',args.team_id);return q;};
  let query;
  if(kind==='basketball') {
    if(String(scope.competition.sport||'').toLowerCase()!=='basketball')throw new Error('Select a basketball competition.');
    query=base('gatig_basketball_leaderboard_v2','tournament_id,player_id,player_name,team_id,team_name,points,rebounds,assists,steals,blocks,turnovers,fgm,fga,three_pm,three_pa,ftm,fta,matches_played').order('points',{ascending:false}).order('tournament_id').order('player_id');
    if(args.team_id)query=query.eq('team_id',args.team_id);
    const page=check(await query.range(offset,offset+limit));
    const registrations=await allRows(()=>base('tournament_players','id,profile_id,sport_person_id').order('id'));
    const identities=new Map(registrations.map(r=>[r.id,r]));
    return {...envelope,source:'basketball_player_stats via gatig_basketball_leaderboard_v2 (all tournaments)',has_more:page.length>limit,items:page.slice(0,limit).map(r=>({...r,profile_id:identities.get(r.player_id)?.profile_id||null,sport_person_id:identities.get(r.player_id)?.sport_person_id||null})),limitations:['Basketball event recording must populate basketball_player_stats. No missing measurements are invented.']};
  }
  if(kind==='games') {
    const links=await allRows(()=>db.from('game_sport_competition_links').select('id,game_sport_id,gender,tournament_id').eq('competition_id',scope.competition.id).eq('status','active').in('tournament_id',ids).order('id'));
    const sportIds=[...new Set(links.map(r=>r.game_sport_id))];
    if(!sportIds.length)return {...envelope,source:'game_sport_competition_links',items:[],has_more:false,coverage_note:'No Games sport link exists for this season/tournament.'};
    const sports=check(await db.from('game_sports').select('id,game_id,slug,name').in('id',sportIds).order('id'));
    let gameQuery=db.from('multi_sport_games').select('id,name,slug,is_public,status').in('id',[...new Set(sports.map(s=>s.game_id))]).order('id');
    if(!scope.assigned)gameQuery=gameQuery.eq('is_public',true).not('status','in','(draft,cancelled)');
    const games=check(await gameQuery);
    const gameIds=games.filter(g=>scope.assigned || !['draft','cancelled'].includes(String(g.status||'').toLowerCase())).map(g=>g.id);
    const allowedSports=sports.filter(s=>gameIds.includes(s.game_id));
    const allowedSportIds=allowedSports.map(s=>s.id);
    if(!allowedSportIds.length)return {...envelope,items:[],has_more:false};
    const gender=value=>({male:'men',men:'men',m:'men',female:'women',women:'women',f:'women'}[String(value||'').toLowerCase()]||String(value||'').toLowerCase());
    const genders=new Set(links.filter(l=>allowedSportIds.includes(l.game_sport_id)).map(l=>gender(l.gender)).filter(Boolean));
    if(args.games_kind==='athletes') {
      const entries=await allRows(()=>db.from('game_athlete_sport_entries').select('id,game_id,athlete_id,institution_id,sport_id,event_category,position_role,status,bib_number').in('sport_id',allowedSportIds).order('id'));
      const athletes=await allRows(()=>db.from('game_athletes').select('id,game_id,institution_id,profile_id,sport_person_id,full_name,gender,photo_url').in('game_id',gameIds).order('id'));
      const athleteMap=new Map(athletes.filter(a=>!genders.size || genders.has(gender(a.gender))).map(a=>[a.id,a]));
      const rows=entries.filter(e=>athleteMap.has(e.athlete_id) && (scope.assigned ? !['rejected','cancelled'].includes(String(e.status||'').toLowerCase()) : ['registered','approved','verified','active','accepted'].includes(String(e.status||'').toLowerCase()))).map(e=>({...e,athlete:athleteMap.get(e.athlete_id)}));
      return {...envelope,games,sports:allowedSports,source:'game_athlete_sport_entries + game_athletes',total:rows.length,items:rows.slice(offset,offset+limit),has_more:rows.length>offset+limit};
    }
    let events=await allRows(()=>db.from('game_events').select('id,game_id,sport_id,event_date,start_time,title,stage,category,gender,status,home_institution_id,away_institution_id,home_athlete_id,away_athlete_id,home_name,away_name,home_score,away_score,result_text,verification_status,result_method,source_tournament_id,source_match_id,sport_engine_event_id').in('game_id',gameIds).in('sport_id',allowedSportIds).order('id'));
    events=events.filter(e=>(e.source_tournament_id?ids.includes(e.source_tournament_id):!genders.size || genders.has(gender(e.gender))) && finished.includes(String(e.status||'').toLowerCase())===(args.games_kind==='results'));
    if(!scope.assigned)events=events.filter(e=>!['draft','cancelled'].includes(String(e.status||'').toLowerCase()) && (args.games_kind==='fixtures' || ['verified','approved','confirmed','published'].includes(String(e.verification_status||'').toLowerCase())));
    events.sort((a,b)=>String(a.event_date||'').localeCompare(String(b.event_date||'')) || String(a.id).localeCompare(String(b.id)));
    const page=events.slice(offset,offset+limit),eventIds=page.map(e=>e.id);
    const [units,sets]=eventIds.length?await Promise.all([
      allRows(()=>db.from('game_event_units').select('id,event_id,unit_number,unit_type,home_score,away_score,winner_institution_id,winner_athlete_id,status').in('event_id',eventIds).order('id')),
      allRows(()=>db.from('game_event_sets').select('id,event_id,set_number,home_score,away_score,winner_institution_id').in('event_id',eventIds).order('id')),
    ]):[[],[]];
    return {...envelope,games,sports:allowedSports,source:'game_events + game_event_units + game_event_sets',total:events.length,has_more:events.length>offset+limit,items:page.map(e=>({...e,units:units.filter(u=>u.event_id===e.id),legacy_sets:sets.filter(u=>u.event_id===e.id)})),limitations:['Units and legacy_sets are alternate recorded representations; do not add their scores together.','source_match_id identifies a mirrored match; do not count it again when combining Games and Match Center results.']};
  }
  if (kind==='fixtures' || kind==='results') {
    query=base('matches',fields.matches);
    // Normalise legacy mixed-case status values in memory; never classify live games as results.
    let rows=await allRows(()=>query.order('id'));
    rows=rows.filter(r=>finished.includes(String(r.status || '').toLowerCase())===(kind==='results'));
    if (!scope.assigned) rows=rows.filter(r=>!['draft','cancelled'].includes(String(r.status || '').toLowerCase()) && !['draft','hidden','private'].includes(String(r.publication_status || '').toLowerCase()));
    if(args.team_id)rows=rows.filter(r=>r.home_team_id===args.team_id || r.away_team_id===args.team_id);
    if(args.date_from)rows=rows.filter(r=>r.match_date>=args.date_from);
    if(args.date_to)rows=rows.filter(r=>r.match_date<=args.date_to);
    rows.sort((a,b)=>(`${a.match_date || ''} ${a.match_time || ''} ${a.id}`).localeCompare(`${b.match_date || ''} ${b.match_time || ''} ${b.id}`)*(kind==='results'?-1:1));
    return {...envelope,source:'matches',total:rows.length,items:rows.slice(offset,offset+limit).map(r=>({...r,url:`https://skor.africa/matches/${encodeURIComponent(r.id)}`})),has_more:rows.length>offset+limit};
  }
  if(kind==='standings') {
    let rows=dedupeStandings(await allRows(()=>base('standings',fields.standings).order('id')));
    if(args.group_name)rows=rows.filter(r=>r.group_name===args.group_name);
    if(args.stage_id)rows=rows.filter(r=>r.stage_id===args.stage_id);
    rows.sort((a,b)=>String(a.group_name||'').localeCompare(String(b.group_name||'')) || (a.rank_position || 999)-(b.rank_position || 999) || b.points-a.points || b.goal_difference-a.goal_difference || String(a.team_id).localeCompare(String(b.team_id)));
    return {...envelope,source:'standings',total:rows.length,items:rows.slice(offset,offset+limit),has_more:rows.length>offset+limit};
  }
  if(kind==='statistics') {
    const [rows,recordedMatches]=await Promise.all([allRows(()=>stats().order('tournament_id').order('profile_id')),allRows(()=>base('matches','id,status,publication_status').order('id'))]);
    const matches=scope.assigned?recordedMatches:recordedMatches.filter(r=>!['draft','cancelled'].includes(String(r.status||'').toLowerCase()) && !['draft','hidden','private'].includes(String(r.publication_status||'').toLowerCase()));
    const totals={players_with_statistics:new Set(rows.map(r=>r.profile_id)).size,matches:matches.length,completed_matches:matches.filter(r=>finished.includes(String(r.status).toLowerCase())).length};
    for(const key of ['goals','assists','yellow_cards','red_cards','appearances','minutes_played','clean_sheets','motm_awards'])totals[key]=rows.reduce((sum,r)=>sum+Number(r[key]||0),0);
    return {...envelope,source:'player_season_statistics_unified + matches',totals,statistics_sources:[...new Set(rows.map(r=>r.statistics_source))],limitations:['Player appearance totals are not match counts.','Missing recorded statistics are not evidence of zero performance.','Sport-specific engine metrics beyond these shared fields are not exposed in this version.']};
  }
  if(kind==='sport_results') {
    const bindings=check(await db.from('sport_engine_bindings').select('id,tournament_id,platform_sport_id,engine_id').in('tournament_id',ids).order('id').limit(101));
    if(bindings.length>100)throw new Error('Select one tournament to narrow engine results.');
    if(!bindings.length)return {...envelope,source:'sport_engine_events',items:[],has_more:false};
    const bindingIds=bindings.map(b=>b.id);
    let events=await allRows(()=>db.from('sport_engine_events').select('id,binding_id,match_id,title,stage,category,gender,event_date,start_time,home_participant_id,away_participant_id,home_name,away_name,home_score,away_score,status,verification_status,result_method,winner_participant_id,scoring_mode,best_of').in('binding_id',bindingIds).order('id'));
    events=events.filter(e=>finished.includes(String(e.status||'').toLowerCase())===(args.event_status!=='fixtures'));
    if(!scope.assigned)events=events.filter(e=>!['draft','cancelled'].includes(String(e.status||'').toLowerCase()) && (args.event_status==='fixtures' || ['verified','approved','confirmed','published'].includes(String(e.verification_status||'').toLowerCase())));
    events.sort((a,b)=>String(a.event_date||'').localeCompare(String(b.event_date||'')) || String(a.id).localeCompare(String(b.id)));
    const page=events.slice(offset,offset+limit);
    const eventIds=page.map(e=>e.id);
    const [units,performances,leaderboard]=eventIds.length?await Promise.all([
      allRows(()=>db.from('sport_engine_event_units').select('id,event_id,unit_number,unit_type,home_score,away_score,winner_participant_id').in('binding_id',bindingIds).in('event_id',eventIds).order('id')),
      allRows(()=>db.from('sport_engine_performances').select('id,event_id,participant_id,participant_name,attempt_number,primary_value,secondary_value,tertiary_value,result_text,status_code,rank,qualified').in('binding_id',bindingIds).in('event_id',eventIds).order('id')),
      allRows(()=>db.from('sport_engine_leaderboard_entries').select('id,event_id,participant_id,participant_name,placement,eliminations,placement_points,bonus_points,penalty_points,total_points').in('binding_id',bindingIds).in('event_id',eventIds).order('id')),
    ]):[[],[],[]];
    return {...envelope,source:'sport_engine_events + event_units + performances + leaderboard_entries',bindings,total:events.length,has_more:events.length>offset+limit,items:page.map(e=>({...e,units:units.filter(r=>r.event_id===e.id),performances:performances.filter(r=>r.event_id===e.id),leaderboard:leaderboard.filter(r=>r.event_id===e.id)}))};
  }
  if(kind==='events') {
    const match=check(await base('matches','id,publication_status').eq('id',args.match_id).limit(1))[0];
    if(!match || (!scope.assigned && ['draft','hidden','private'].includes(String(match.publication_status||'').toLowerCase())))throw new Error('Match not found in the selected scope.');
    query=db.from('match_events').select(fields.events).eq('match_id',args.match_id).order('minute').order('event_second').order('id');
    if(!scope.assigned)query=query.in('official_visibility',['public','PUBLIC','true']).in('status',['confirmed','CONFIRMED','approved','APPROVED']);
  } else if(kind==='players') {
    query=base('tournament_players',fields.players).order('display_name').order('id');
    if(args.team_id)query=query.eq('team_id',args.team_id);
  } else if(kind==='clubs') {
    query=base('teams',fields.clubs).order('name').order('id');
  } else if(['scorers','assists','cards'].includes(kind)) {
    const metric=kind==='scorers'?'goals':kind==='assists'?'assists':args.card_type==='red'?'red_cards':'yellow_cards';
    const rows=aggregatePlayers(await allRows(()=>stats().order('tournament_id').order('profile_id'))).filter(r=>r[metric]>0);
    rows.sort((a,b)=>b[metric]-a[metric] || a.profile_id.localeCompare(b.profile_id));
    return {...envelope,metric,source:'player_season_statistics_unified',total:rows.length,items:rows.slice(offset,offset+limit),has_more:rows.length>offset+limit};
  } else if(kind!=='events')throw new Error('Unsupported read.');
  let items=check(await query.range(offset,offset+limit));
  const has_more=items.length>limit;items=items.slice(0,limit);
  if(kind==='players')items=items.map(r=>({...r,profile_url:r.profile_id?`https://skor.africa/athlete/${encodeURIComponent(r.profile_id)}`:null}));
  if(kind==='clubs')items=items.map(r=>({...r,club_url:r.club_id?`https://skor.africa/clubs/${encodeURIComponent(r.club_id)}`:null}));
  return {...envelope,items,has_more};
}
