-- v71.12.6: make competition creation season-ready and keep penalty results atomic.

create or replace function public.finalize_competition_wizard(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = 'public', 'private'
as $function$
declare
  w public.competition_wizard_sessions%rowtype;
  p public.platform_sports%rowtype;
  r public.sport_rule_profiles%rowtype;
  c_id text;
  t_id text;
  s_id text;
  cslug text;
  fmt text;
  season_fmt text;
  b jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into w from public.competition_wizard_sessions where id=p_session_id for update;
  if not found then raise exception 'Wizard session not found'; end if;
  if w.user_id<>auth.uid() and not private.current_user_is_admin() then raise exception 'Access denied'; end if;
  if coalesce(trim(w.name),'')='' or w.platform_sport_id is null then raise exception 'Competition name and sport are required'; end if;

  select * into p from public.platform_sports where id=w.platform_sport_id and is_active=true;
  if not found then raise exception 'Sport unavailable'; end if;
  select * into r from public.sport_rule_profiles
  where id=coalesce(w.rule_profile_id,(select id from public.sport_rule_profiles where platform_sport_id=p.id and slug='platform-default' and status='active' limit 1));
  if not found then raise exception 'Rule profile unavailable'; end if;

  fmt:=lower(coalesce(w.competition_format,r.competition_format,'league'));
  season_fmt:=case fmt when 'round_robin' then 'Round Robin' when 'knockout' then 'Knockout' when 'group_knockout' then 'Group + Knockout' else 'League' end;
  cslug:=coalesce(nullif(trim(w.slug),''),lower(regexp_replace(trim(w.name),'[^a-zA-Z0-9]+','-','g')));
  cslug:=trim(both '-' from cslug);
  while exists(select 1 from public.competitions where slug=cslug) loop cslug:=cslug||'-'||substr(gen_random_uuid()::text,1,4); end loop;

  insert into public.competitions(name,slug,sport,status,is_public,created_by,platform_sport_id,location_city,location_state,description,organizer_name)
  values(trim(w.name),cslug,p.name,'Draft',w.is_public,w.user_id,p.id,w.location_city,w.location_state,w.configuration->>'description',w.configuration->>'organizer_name')
  returning id into c_id;

  insert into public.tournaments(competition_id,name,slug,sport,status,tournament_type,max_teams,start_date,end_date,is_public,created_by,platform_sport_id,location_city,location_state,organizer_name)
  values(c_id,trim(w.name),cslug,p.name,'Draft',fmt,w.max_participants,w.start_date,w.end_date,w.is_public,w.user_id,p.id,w.location_city,w.location_state,w.configuration->>'organizer_name')
  returning id into t_id;

  insert into public.seasons(competition_id,tournament_id,name,year,tournament_type,status,start_date,end_date,max_teams,created_by)
  values(c_id,t_id,coalesce(nullif(trim(w.name),''),'Season')||' '||coalesce(extract(year from w.start_date)::int,extract(year from current_date)::int),
    coalesce(extract(year from w.start_date)::int,extract(year from current_date)::int),season_fmt,'Draft',w.start_date,w.end_date,coalesce(w.max_participants,16),w.user_id)
  returning id into s_id;

  update public.tournaments set season_id=s_id where id=t_id;
  update public.competitions set current_season_id=s_id,total_seasons=1 where id=c_id;

  if fmt='group_knockout' then
    insert into public.competition_stages(competition_id,season_id,tournament_id,name,slug,stage_type,format,order_index,is_active,status,created_by)
    values
      (c_id,s_id,t_id,'Group Stage','group-stage','group','Group Stage',0,true,'Draft',w.user_id),
      (c_id,s_id,t_id,'Knockout Stage','knockout','knockout','Knockout',1,false,'Draft',w.user_id);
  else
    insert into public.competition_stages(competition_id,season_id,tournament_id,name,slug,stage_type,format,order_index,is_active,status,created_by)
    values(c_id,s_id,t_id,case when fmt='knockout' then 'Knockout' when fmt='round_robin' then 'Round Robin' else 'League' end,
      replace(fmt,'_','-'),case when fmt='knockout' then 'knockout' else 'league' end,season_fmt,0,true,'Draft',w.user_id);
  end if;

  b:=public.attach_sport_engine('competition',c_id,p.slug,r.slug);
  perform public.attach_sport_engine('tournament',t_id,p.slug,r.slug);
  update public.competition_wizard_sessions set status='completed',step=6,competition_id=c_id,tournament_id=t_id,rule_profile_id=r.id,
    competition_format=fmt,participant_mode=coalesce(w.participant_mode,r.participant_mode),validation=jsonb_build_object('valid',true),updated_at=now() where id=w.id;
  return jsonb_build_object('success',true,'competition_id',c_id,'tournament_id',t_id,'season_id',s_id,'slug',cslug,'sport',p.slug,'rule_profile',r.slug,'binding',b);
end;
$function$;

revoke all on function public.finalize_competition_wizard(uuid) from public,anon;
grant execute on function public.finalize_competition_wizard(uuid) to authenticated;

drop function if exists public.core_set_match_result_v1(text,integer,integer,text,uuid);

create or replace function public.core_set_match_result_v1(
  p_match_id text,
  p_home_score integer,
  p_away_score integer,
  p_status text default 'Completed',
  p_mutation_id uuid default gen_random_uuid(),
  p_home_penalty_score integer default null,
  p_away_penalty_score integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  m public.matches%rowtype;
  standings_result jsonb := null;
  rating_result jsonb := null;
  progression_result jsonb := null;
  has_pens boolean := p_home_penalty_score is not null or p_away_penalty_score is not null;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if coalesce(p_home_score,-1) < 0 or coalesce(p_away_score,-1) < 0 then raise exception 'Scores must be zero or greater'; end if;
  if lower(trim(coalesce(p_status,''))) not in ('completed','finished','full time','full-time','ft') then raise exception 'Set Result publishes a completed result'; end if;
  if has_pens and (p_home_penalty_score is null or p_away_penalty_score is null) then raise exception 'Both penalty scores are required'; end if;
  if has_pens and p_home_score<>p_away_score then raise exception 'Penalty scores require a level match score'; end if;
  if has_pens and (p_home_penalty_score<0 or p_away_penalty_score<0 or p_home_penalty_score=p_away_penalty_score) then raise exception 'Penalty shootout scores must be non-negative and have a winner'; end if;

  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  update public.matches set home_score=p_home_score,away_score=p_away_score,
    home_score_pens=case when has_pens then p_home_penalty_score else null end,
    away_score_pens=case when has_pens then p_away_penalty_score else null end,
    home_penalty_score=case when has_pens then p_home_penalty_score else null end,
    away_penalty_score=case when has_pens then p_away_penalty_score else null end,
    went_to_pens=has_pens,status='Completed',match_period='FULL_TIME',match_minute=greatest(coalesce(match_minute,90),90),locked=true,
    actual_full_time_at=coalesce(actual_full_time_at,now()),publication_status='PUBLISHED',result_under_review=false,
    final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),final_score_confirmation_status='PUBLISHED',official_verified_lock=false,updated_at=now()
  where id=p_match_id returning * into m;
  insert into public.match_events(id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,status,created_by,source_system,mutation_id,official_visibility,metadata)
  values(gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'full_time',greatest(coalesce(m.match_minute,90),90),coalesce(m.match_clock_second,0),'FULL_TIME','approved',auth.uid(),'SKOR_CORE_MANUAL_RESULT_V1',p_mutation_id,'official',jsonb_build_object('manual_score',true,'home_score',p_home_score,'away_score',p_away_score,'home_penalty_score',p_home_penalty_score,'away_penalty_score',p_away_penalty_score))
  on conflict(match_id,mutation_id) where mutation_id is not null do nothing;
  perform private.rebuild_player_match_records(p_match_id);
  begin rating_result := public.recalculate_match_ratings(p_match_id); exception when others then rating_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  if m.tournament_id is not null then
    perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);
    begin standings_result := public.recalculate_tournament_standings_internal(m.tournament_id,'core_set_result_v1'); exception when others then standings_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  end if;
  begin progression_result := public.advance_validated_knockout_result(p_match_id); exception when others then progression_result := jsonb_build_object('advanced',false,'reason',sqlerrm); end;
  return jsonb_build_object('ok',true,'match_id',p_match_id,'status','Completed','publication_status','PUBLISHED','home_score',p_home_score,'away_score',p_away_score,'home_penalty_score',p_home_penalty_score,'away_penalty_score',p_away_penalty_score,'ratings',rating_result,'standings',standings_result,'progression',progression_result);
end;
$function$;

revoke all on function public.core_set_match_result_v1(text,integer,integer,text,uuid,integer,integer) from public,anon;
grant execute on function public.core_set_match_result_v1(text,integer,integer,text,uuid,integer,integer) to authenticated;
