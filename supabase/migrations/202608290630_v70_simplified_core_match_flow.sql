-- SKOR Africa V70 Simplified Core Match Flow
-- Organizer-operated runtime. Referee and lineup are optional for kickoff.
-- Canonical match_events remain the source of basic player data.
-- Advanced analysis enriches the same player_match_records / rating pipeline later.

create or replace function private.core_refresh_tournament_player_totals_v1(p_tournament_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tournament_players tp
  set goals = coalesce(s.goals,0),
      assists = coalesce(s.assists,0),
      yellow_cards = coalesce(s.yellow_cards,0),
      red_cards = coalesce(s.red_cards,0),
      own_goals = coalesce(s.own_goals,0),
      appearances = coalesce(s.appearances,0),
      avg_rating = coalesce(s.avg_rating,0),
      rating_count = coalesce(s.rating_count,0)
  from (
    select
      tp2.id as tournament_player_id,
      coalesce(sum(r.goals),0)::int as goals,
      coalesce(sum(r.assists),0)::int as assists,
      coalesce(sum(r.yellow_cards),0)::int as yellow_cards,
      coalesce(sum(r.red_cards),0)::int as red_cards,
      coalesce(sum(r.own_goals),0)::int as own_goals,
      count(distinct r.match_id) filter (where coalesce(r.appearance,true))::int as appearances,
      round(coalesce(avg(pr.final_rating) filter (where pr.eligible),0),2) as avg_rating,
      count(pr.id) filter (where pr.eligible)::int as rating_count
    from public.tournament_players tp2
    left join public.player_match_records r on r.tournament_player_id = tp2.id
    left join public.player_match_ratings pr on pr.match_id = r.match_id and pr.tournament_player_id = tp2.id
    where tp2.tournament_id = p_tournament_id
    group by tp2.id
  ) s
  where tp.id = s.tournament_player_id;
end;
$$;

create or replace function public.core_start_match_v1(
  p_match_id text,
  p_mutation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if upper(coalesce(m.status,'')) in ('POSTPONED','CANCELLED','CANCELED','ABANDONED') then
    raise exception 'Fixture is not currently playable';
  end if;
  if m.actual_kickoff_at is not null then return to_jsonb(m); end if;

  -- If lineups exist, use them. If they do not, kickoff still proceeds.
  insert into public.match_player_participation(
    match_id,lineup_submission_id,lineup_player_id,tournament_player_id,player_id,
    team_id,display_name,jersey_number,is_goalkeeper,is_captain,started,
    appearance_confirmed,state,entered_minute,entered_second,updated_by
  )
  select
    p_match_id,s.id,lp.id,lp.tournament_player_id,lp.player_id,lp.team_id,
    coalesce(lp.display_name,tp.display_name),lp.jersey_number::int,lp.is_goalkeeper,
    coalesce(lp.is_captain,false),coalesce(lp.is_starting,false),coalesce(lp.is_starting,false),
    case when lp.is_starting then 'ACTIVE' else 'AVAILABLE_SUBSTITUTE' end,
    case when lp.is_starting then 0 else null end,
    case when lp.is_starting then 0 else null end,
    auth.uid()
  from public.match_lineup_submissions s
  join public.match_lineup_players lp on lp.lineup_id = s.id::text
  left join public.tournament_players tp on tp.id = lp.tournament_player_id
  where s.match_id = p_match_id and upper(s.status) = 'LOCKED'
  on conflict(match_id,lineup_player_id) do update set
    state = excluded.state,
    started = excluded.started,
    appearance_confirmed = excluded.appearance_confirmed,
    entered_minute = excluded.entered_minute,
    entered_second = excluded.entered_second,
    updated_by = auth.uid(),
    updated_at = now();

  update public.match_lineup_submissions
  set status = 'MATCH_STARTED', updated_at = now()
  where match_id = p_match_id and upper(status) = 'LOCKED';

  update public.matches
  set status = 'Live', match_period = 'FIRST_HALF', match_minute = 0,
      match_clock_second = 0, actual_kickoff_at = now(), locked = false,
      result_under_review = false, updated_at = now()
  where id = p_match_id
  returning * into m;

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,
    period,status,created_by,source_system,mutation_id,official_visibility
  ) values (
    gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,
    'kickoff',0,0,'FIRST_HALF','approved',auth.uid(),'SKOR_CORE_SIMPLE_V1',p_mutation_id,'official'
  ) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;

  return to_jsonb(m) || jsonb_build_object('lineup_required',false,'referee_required',false);
end;
$$;

create or replace function public.core_change_match_period_v1(
  p_match_id text,
  p_to_period text,
  p_minute integer default null,
  p_second integer default 0,
  p_mutation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  fromp text;
  top text := upper(trim(p_to_period));
  event_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.actual_kickoff_at is null then raise exception 'Kick off the match first'; end if;
  if lower(coalesce(m.status,'')) in ('completed','finished','ended','closed') then raise exception 'Match is already completed'; end if;

  fromp := upper(coalesce(m.match_period,'FIRST_HALF'));
  if not (
    (fromp='FIRST_HALF' and top='HALF_TIME') or
    (fromp='HALF_TIME' and top='SECOND_HALF') or
    (fromp='SECOND_HALF' and top in ('EXTRA_TIME_FIRST_HALF','PENALTY_SHOOTOUT')) or
    (fromp='EXTRA_TIME_FIRST_HALF' and top='EXTRA_TIME_BREAK') or
    (fromp='EXTRA_TIME_BREAK' and top='EXTRA_TIME_SECOND_HALF') or
    (fromp='EXTRA_TIME_SECOND_HALF' and top='PENALTY_SHOOTOUT')
  ) then
    raise exception 'Invalid match period transition: % -> %', fromp, top;
  end if;

  event_name := case top
    when 'HALF_TIME' then 'half_time'
    when 'SECOND_HALF' then 'second_half_start'
    when 'EXTRA_TIME_FIRST_HALF' then 'extra_time_first_half'
    when 'EXTRA_TIME_BREAK' then 'extra_time_break'
    when 'EXTRA_TIME_SECOND_HALF' then 'extra_time_second_half'
    when 'PENALTY_SHOOTOUT' then 'penalty_shootout_start'
    else lower(top)
  end;

  update public.matches
  set match_period = top,
      match_minute = coalesce(p_minute,match_minute),
      match_clock_second = greatest(0,least(coalesce(p_second,0),59)),
      status = case when top='HALF_TIME' then 'Half Time' else 'Live' end,
      updated_at = now()
  where id = p_match_id
  returning * into m;

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,
    period,status,created_by,source_system,mutation_id,official_visibility
  ) values (
    gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,
    event_name,coalesce(p_minute,m.match_minute),coalesce(p_second,0),top,'approved',auth.uid(),
    'SKOR_CORE_SIMPLE_V1',p_mutation_id,'official'
  ) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;

  return to_jsonb(m);
end;
$$;

create or replace function public.core_record_match_event_v1(
  p_match_id text,
  p_team_id text,
  p_tournament_player_id text default null,
  p_player_name text default null,
  p_related_tournament_player_id text default null,
  p_related_player_name text default null,
  p_event_type text default null,
  p_minute integer default 0,
  p_second integer default 0,
  p_metadata jsonb default '{}'::jsonb,
  p_mutation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  tp public.tournament_players%rowtype;
  rtp public.tournament_players%rowtype;
  ev public.match_events%rowtype;
  et text := lower(trim(coalesce(p_event_type,'')));
  sc jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  if et = '' then raise exception 'Event type is required'; end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status,'')) not in ('live','half time','halftime') then raise exception 'Match is not live'; end if;
  if coalesce(m.locked,false) then raise exception 'Match is locked'; end if;
  if p_team_id is not null and p_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Team is not part of this match'; end if;

  if et not in (
    'goal','penalty_goal','own_goal','penalty_miss','assist','yellow_card','red_card','second_yellow_red',
    'substitution','sub_on','sub_off','foul','foul_won','corner','injury','offside','var_review',
    'goalkeeper_save','penalty_saved','shot','shot_on_target','shot_off_target','shot_blocked','big_chance_created','big_chance_missed',
    'pass_completed','pass_failed','key_pass','progressive_pass','through_ball','long_pass_completed','cross_completed',
    'dribble_completed','dribble_failed','carry','progressive_carry','ball_loss','recovery','tackle_won','tackle_lost',
    'interception','clearance','block','duel_won','duel_lost','aerial_duel_won','aerial_duel_lost','touch_in_box','incident'
  ) then raise exception 'Unsupported event type'; end if;

  if p_mutation_id is not null then
    select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1;
    if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if;
  end if;

  if p_tournament_player_id is not null then
    select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=m.tournament_id;
  end if;
  if p_related_tournament_player_id is not null then
    select * into rtp from public.tournament_players where id=p_related_tournament_player_id and tournament_id=m.tournament_id;
  end if;

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,team_id,player_id,profile_id,player_name,
    event_type,minute,related_player_id,related_player_name,status,created_by,event_second,period,
    source_system,metadata,mutation_id,official_visibility
  ) values (
    gen_random_uuid()::text,m.id,m.tournament_id,m.season_id,m.competition_id,p_team_id,
    coalesce(tp.id,p_tournament_player_id),tp.profile_id,coalesce(nullif(p_player_name,''),tp.display_name),
    et,greatest(coalesce(p_minute,0),0),coalesce(rtp.id,p_related_tournament_player_id),
    coalesce(nullif(p_related_player_name,''),rtp.display_name),'approved',auth.uid(),
    greatest(0,least(coalesce(p_second,0),59)),m.match_period,'SKOR_CORE_SIMPLE_V1',
    coalesce(p_metadata,'{}'::jsonb),p_mutation_id,'official'
  ) returning * into ev;

  if et='sub_on' and tp.id is not null then
    update public.match_lineup_players set subbed_in_minute=greatest(coalesce(p_minute,0),0),updated_at=now()
    where match_id=p_match_id and tournament_player_id=tp.id;
  elsif et='sub_off' and tp.id is not null then
    update public.match_lineup_players set subbed_out_minute=greatest(coalesce(p_minute,0),0),updated_at=now()
    where match_id=p_match_id and tournament_player_id=tp.id;
  end if;

  sc := private.phase5_recalculate_score(p_match_id);
  perform private.rebuild_player_match_records(p_match_id);

  -- An official player event is proof of an appearance even when no lineup was supplied.
  update public.player_match_records
  set appearance=true,
      appearance_confirmed=true,
      minutes_played=greatest(coalesce(minutes_played,0),1),
      calculation_status='STALE',
      updated_at=now()
  where match_id=p_match_id and evidence_source='match_event';

  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;

  return jsonb_build_object('event',to_jsonb(ev),'score',sc,'idempotent_replay',false);
exception when unique_violation then
  if p_mutation_id is not null then
    select * into ev from public.match_events where match_id=p_match_id and mutation_id=p_mutation_id limit 1;
    if found then return jsonb_build_object('event',to_jsonb(ev),'idempotent_replay',true); end if;
  end if;
  raise;
end;
$$;

create or replace function public.core_full_time_publish_v1(
  p_match_id text,
  p_mutation_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  sc jsonb;
  standings_result jsonb := null;
  rating_result jsonb := null;
  progression_result jsonb := null;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into m from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.actual_kickoff_at is null then raise exception 'Cannot mark Full Time before kickoff'; end if;
  if upper(coalesce(m.match_period,'')) not in ('SECOND_HALF','EXTRA_TIME_SECOND_HALF','PENALTY_SHOOTOUT') then
    raise exception 'Current period cannot transition to Full Time';
  end if;

  sc := private.phase5_recalculate_score(p_match_id);

  update public.matches
  set status='Completed',match_period='FULL_TIME',actual_full_time_at=coalesce(actual_full_time_at,now()),
      locked=true,publication_status='PUBLISHED',result_under_review=false,
      final_score_confirmation_status='PUBLISHED',updated_at=now()
  where id=p_match_id returning * into m;

  update public.match_lineup_submissions set status='FINALIZED',updated_at=now()
  where match_id=p_match_id and upper(status) in ('LOCKED','MATCH_STARTED');

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,period,
    status,created_by,source_system,mutation_id,official_visibility
  ) values (
    gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,'full_time',
    greatest(coalesce(m.match_minute,90),90),coalesce(m.match_clock_second,0),'FULL_TIME','approved',
    auth.uid(),'SKOR_CORE_SIMPLE_V1',p_mutation_id,'official'
  ) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;

  perform private.rebuild_player_match_records(p_match_id);
  update public.player_match_records
  set appearance=true,
      appearance_confirmed=true,
      minutes_played=greatest(coalesce(minutes_played,0),1),
      calculation_status='STALE',
      updated_at=now()
  where match_id=p_match_id and evidence_source='match_event';

  -- Ratings are driven by canonical match events first. Advanced analysis can recalculate them later.
  begin rating_result := public.recalculate_match_ratings(p_match_id); exception when others then rating_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  if m.tournament_id is not null then
    perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);
    begin standings_result := public.recalculate_tournament_standings_internal(m.tournament_id,'core_full_time_v1'); exception when others then standings_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  end if;

  begin progression_result := public.advance_validated_knockout_result(p_match_id); exception when others then progression_result := jsonb_build_object('advanced',false,'reason',sqlerrm); end;

  return jsonb_build_object(
    'ok',true,'match_id',p_match_id,'status','Completed','publication_status','PUBLISHED',
    'score',sc,'ratings',rating_result,'standings',standings_result,'progression',progression_result
  );
end;
$$;

create or replace function public.save_post_match_analysis_core_v1(
  p_match_id text,
  p_updates jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  item jsonb;
  tp public.tournament_players%rowtype;
  rid uuid;
  changed int := 0;
  rating_result jsonb := null;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if lower(coalesce(m.status,'')) not in ('completed','finished','ended','closed') then raise exception 'Post-match analysis is only available after Full Time'; end if;
  if jsonb_typeof(coalesce(p_updates,'[]'::jsonb)) <> 'array' then raise exception 'Updates must be an array'; end if;

  for item in select value from jsonb_array_elements(coalesce(p_updates,'[]'::jsonb)) loop
    select * into tp from public.tournament_players
    where id=item->>'tournament_player_id' and tournament_id=m.tournament_id;
    if not found then raise exception 'Tournament player not found for analysis row'; end if;

    select id into rid from public.player_match_records
    where match_id=p_match_id and tournament_player_id=tp.id
    order by last_calculated_at desc nulls last,updated_at desc limit 1;

    if rid is null then
      insert into public.player_match_records(
        record_key,match_id,tournament_id,competition_id,season_id,team_id,tournament_player_id,
        profile_id,player_name,appearance,appearance_confirmed,minutes_played,evidence_source,
        verification_status,confidence,coverage_level,calculation_status
      ) values (
        'analysis:'||p_match_id||':'||tp.id,p_match_id,m.tournament_id,m.competition_id,m.season_id,tp.team_id,tp.id,
        tp.profile_id,tp.display_name,true,true,greatest(coalesce((item->>'minutes_played')::int,1),1),
        'organizer_confirmation','organizer_confirmed',100,'ADVANCED','STALE'
      ) returning id into rid;
    end if;

    update public.player_match_records r set
      shots=greatest(0,coalesce((item#>>'{stats,shots}')::integer,r.shots,0)),
      shots_on_target=greatest(0,coalesce((item#>>'{stats,shots_on_target}')::integer,r.shots_on_target,0)),
      shots_off_target=greatest(0,coalesce((item#>>'{stats,shots_off_target}')::integer,r.shots_off_target,0)),
      shots_blocked=greatest(0,coalesce((item#>>'{stats,shots_blocked}')::integer,r.shots_blocked,0)),
      passes_attempted=greatest(0,coalesce((item#>>'{stats,passes_attempted}')::integer,r.passes_attempted,0)),
      passes_completed=greatest(0,coalesce((item#>>'{stats,passes_completed}')::integer,r.passes_completed,0)),
      key_passes=greatest(0,coalesce((item#>>'{stats,key_passes}')::integer,r.key_passes,0)),
      progressive_passes=greatest(0,coalesce((item#>>'{stats,progressive_passes}')::integer,r.progressive_passes,0)),
      tackles_attempted=greatest(0,coalesce((item#>>'{stats,tackles_attempted}')::integer,r.tackles_attempted,0)),
      tackles_won=greatest(0,coalesce((item#>>'{stats,tackles_won}')::integer,r.tackles_won,0)),
      interceptions=greatest(0,coalesce((item#>>'{stats,interceptions}')::integer,r.interceptions,0)),
      clearances=greatest(0,coalesce((item#>>'{stats,clearances}')::integer,r.clearances,0)),
      blocks=greatest(0,coalesce((item#>>'{stats,blocks}')::integer,r.blocks,0)),
      recoveries=greatest(0,coalesce((item#>>'{stats,recoveries}')::integer,r.recoveries,0)),
      ground_duels=greatest(0,coalesce((item#>>'{stats,ground_duels}')::integer,r.ground_duels,0)),
      ground_duels_won=greatest(0,coalesce((item#>>'{stats,ground_duels_won}')::integer,r.ground_duels_won,0)),
      aerial_duels=greatest(0,coalesce((item#>>'{stats,aerial_duels}')::integer,r.aerial_duels,0)),
      aerial_duels_won=greatest(0,coalesce((item#>>'{stats,aerial_duels_won}')::integer,r.aerial_duels_won,0)),
      dribbles_attempted=greatest(0,coalesce((item#>>'{stats,dribbles_attempted}')::integer,r.dribbles_attempted,0)),
      dribbles_completed=greatest(0,coalesce((item#>>'{stats,dribbles_completed}')::integer,r.dribbles_completed,0)),
      fouls_committed=greatest(0,coalesce((item#>>'{stats,fouls_committed}')::integer,r.fouls_committed,0)),
      fouls_won=greatest(0,coalesce((item#>>'{stats,fouls_won}')::integer,r.fouls_won,0)),
      goalkeeper_saves=greatest(0,coalesce((item#>>'{stats,goalkeeper_saves}')::integer,r.goalkeeper_saves,0)),
      coverage_level='ADVANCED',coverage=coalesce(r.coverage,'{}'::jsonb)||jsonb_build_object('post_match_analysis',true),
            verification_status='organizer_confirmed',confidence=100,calculation_status='CURRENT',updated_at=now()
    where r.id=rid;

    update public.player_match_records set
      pass_accuracy=case when passes_attempted is null or passes_attempted=0 then null else round(100.0*passes_completed/passes_attempted,2) end,
      tackle_success=case when tackles_attempted is null or tackles_attempted=0 then null else round(100.0*tackles_won/tackles_attempted,2) end,
      ground_duel_success_rate=case when ground_duels is null or ground_duels=0 then null else round(100.0*ground_duels_won/ground_duels,2) end,
      aerial_duel_success_rate=case when aerial_duels is null or aerial_duels=0 then null else round(100.0*aerial_duels_won/aerial_duels,2) end,
      dribble_success_rate=case when dribbles_attempted is null or dribbles_attempted=0 then null else round(100.0*dribbles_completed/dribbles_attempted,2) end
    where id=rid;

    changed := changed + 1;
  end loop;

  begin rating_result := public.recalculate_match_ratings(p_match_id); exception when others then rating_result := jsonb_build_object('ok',false,'reason',sqlerrm); end;
  if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id); end if;

  return jsonb_build_object('saved',true,'records_updated',changed,'ratings',rating_result,'match_id',p_match_id);
end;
$$;

-- Player ranking should start from the first recorded match event/appearance.
update public.rating_configurations
set minimum_appearances_for_leaderboard = 1,
    minimum_minutes_for_leaderboard = 1,
    minimum_minutes_for_public_rating = 1
where sport='football' and active;

revoke execute on function public.core_start_match_v1(text,uuid) from public,anon;
revoke execute on function public.core_change_match_period_v1(text,text,integer,integer,uuid) from public,anon;
revoke execute on function public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) from public,anon;
revoke execute on function public.core_full_time_publish_v1(text,uuid) from public,anon;
revoke execute on function public.save_post_match_analysis_core_v1(text,jsonb) from public,anon;

grant execute on function public.core_start_match_v1(text,uuid) to authenticated;
grant execute on function public.core_change_match_period_v1(text,text,integer,integer,uuid) to authenticated;
grant execute on function public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid) to authenticated;
grant execute on function public.core_full_time_publish_v1(text,uuid) to authenticated;
grant execute on function public.save_post_match_analysis_core_v1(text,jsonb) to authenticated;
