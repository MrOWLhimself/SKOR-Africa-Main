CREATE OR REPLACE FUNCTION public.core_start_match_v1(p_match_id text, p_mutation_id uuid DEFAULT gen_random_uuid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      match_clock_second = 0, match_clock_anchor_at=now(), match_clock_running=true,
      period_duration_minutes=coalesce(period_duration_minutes,(select t.period_duration_minutes from public.tournaments t where t.id=m.tournament_id),45), actual_kickoff_at = now(), locked = false,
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
$function$;

CREATE OR REPLACE FUNCTION public.core_change_match_period_v1(p_match_id text, p_to_period text, p_minute integer DEFAULT NULL::integer, p_second integer DEFAULT 0, p_mutation_id uuid DEFAULT gen_random_uuid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      match_clock_anchor_at=case when top in('SECOND_HALF','EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF') then now() end,
      match_clock_running=top in('SECOND_HALF','EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF'),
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
$function$;

CREATE OR REPLACE FUNCTION public.core_full_time_publish_v1(p_match_id text, p_mutation_id uuid DEFAULT gen_random_uuid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  set match_minute=greatest(0,coalesce(match_minute,0)*60+coalesce(match_clock_second,0)+case when match_clock_running and match_clock_anchor_at is not null then greatest(0,floor(extract(epoch from(now()-match_clock_anchor_at)))::int) else 0 end)/60,
      match_clock_second=mod(greatest(0,coalesce(match_minute,0)*60+coalesce(match_clock_second,0)+case when match_clock_running and match_clock_anchor_at is not null then greatest(0,floor(extract(epoch from(now()-match_clock_anchor_at)))::int) else 0 end),60),
      match_clock_running=false,match_clock_anchor_at=null,status='Completed',match_period='FULL_TIME',actual_full_time_at=coalesce(actual_full_time_at,now()),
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
    coalesce(m.match_minute,0),coalesce(m.match_clock_second,0),'FULL_TIME','approved',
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
$function$;

CREATE OR REPLACE FUNCTION public.shared_match_operation_v1(p_match_id text, p_operation text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE m public.matches%rowtype;e public.game_events%rowtype;before_event jsonb;outcome jsonb;prior text;prior_feed text;prior_shared text;games_state text;winner uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING errcode='42501';END IF;
 IF NOT private.can_manage_match(p_match_id) AND NOT private.current_user_is_admin() THEN RAISE EXCEPTION 'Organizer permission required' USING errcode='42501';END IF;
 IF p_operation NOT IN ('start','period','event','finish','result','reopen','timing') THEN RAISE EXCEPTION 'Unsupported match operation';END IF;
 SELECT * INTO m FROM public.matches WHERE id=p_match_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Match not found';END IF;
 IF lower(coalesce(m.sport,(select t.sport from public.tournaments t where t.id=m.tournament_id),''))<>'football' THEN RAISE EXCEPTION 'Use the configured sport engine for this match';END IF;
 prior:=coalesce(current_setting('skor.waug_operation',true),'');prior_feed:=coalesce(current_setting('skor.waug_match_event_operation',true),'');prior_shared:=coalesce(current_setting('skor.shared_match_operation',true),'');
 IF m.waug_event_id IS NOT NULL THEN
  SELECT * INTO e FROM public.game_events WHERE id=m.waug_event_id AND source_match_id=m.id FOR UPDATE;
  IF e.id IS NULL OR NOT private.waug_can(e.game_id,'result',e.sport_id) THEN RAISE EXCEPTION 'Games result permission required' USING errcode='42501';END IF;
  IF e.verification_status NOT IN ('draft','corrected') THEN RAISE EXCEPTION 'Result is locked. Request a correction through Games verification before editing';END IF;
  PERFORM public.assert_sport_engine_binding_ready('tournament',m.tournament_id);
  PERFORM public.assert_sport_engine_binding_ready('game_sport',e.sport_id::text);
  before_event:=to_jsonb(e);
  PERFORM set_config('skor.waug_operation','enabled',true);PERFORM set_config('skor.waug_match_event_operation','enabled',true);PERFORM set_config('skor.shared_match_operation',m.id,true);
 END IF;
 IF p_operation='period' AND (p_payload->>'period') LIKE 'EXTRA_TIME%' AND EXISTS(
 SELECT 1 FROM public.sport_engine_bindings b JOIN public.sport_rule_profiles r ON r.id=b.rule_profile_id
 WHERE b.context_type='tournament' AND b.context_id=m.tournament_id AND b.status='active' AND r.rules->>'extra_time_enabled'='false'
 ) THEN RAISE EXCEPTION 'Extra time is disabled by the approved competition rules';END IF;
 CASE p_operation
 WHEN 'timing' THEN
 IF m.actual_kickoff_at is not null THEN RAISE EXCEPTION 'Set match duration before kickoff';END IF;
 IF (p_payload->>'half_minutes')::int not between 1 and 90 THEN RAISE EXCEPTION 'Half duration must be 1 to 90 minutes';END IF;
 PERFORM set_config('skor.shared_match_operation',m.id,true);
 UPDATE public.matches SET period_duration_minutes=(p_payload->>'half_minutes')::int,regulation_periods=2,updated_at=now() WHERE id=m.id RETURNING to_jsonb(matches.*) INTO outcome;
 WHEN 'start' THEN outcome:=public.core_start_match_v1(p_match_id,coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()));
 WHEN 'period' THEN outcome:=public.core_change_match_period_v1(p_match_id,p_payload->>'period',(p_payload->>'minute')::integer,coalesce((p_payload->>'second')::integer,0),coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()));
 WHEN 'event' THEN outcome:=public.core_record_match_event_v1(p_match_id,p_payload->>'team_id',p_payload->>'tournament_player_id',p_payload->>'player_name',p_payload->>'related_tournament_player_id',p_payload->>'related_player_name',p_payload->>'event_type',coalesce((p_payload->>'minute')::integer,0),coalesce((p_payload->>'second')::integer,0),coalesce(p_payload->'metadata','{}'::jsonb),coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()));
 WHEN 'finish' THEN outcome:=public.core_full_time_publish_v1(p_match_id,coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()));
 WHEN 'result' THEN outcome:=public.core_set_match_result_v1(p_match_id,(p_payload->>'home_score')::integer,(p_payload->>'away_score')::integer,'Completed',coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()),(p_payload->>'home_penalty_score')::integer,(p_payload->>'away_penalty_score')::integer);
 WHEN 'reopen' THEN outcome:=public.core_reopen_match_v1(p_match_id,coalesce((p_payload->>'mutation_id')::uuid,gen_random_uuid()));
 END CASE;
 IF e.id IS NOT NULL THEN
  SELECT * INTO m FROM public.matches WHERE id=p_match_id;
  games_state:=CASE WHEN lower(m.status) IN ('live','half time','halftime') THEN 'live' WHEN lower(m.status)='completed' THEN 'completed' ELSE lower(m.status) END;
  winner:=CASE WHEN m.went_to_pens AND m.home_score_pens>m.away_score_pens THEN e.home_institution_id WHEN m.went_to_pens AND m.away_score_pens>m.home_score_pens THEN e.away_institution_id WHEN m.home_score>m.away_score THEN e.home_institution_id WHEN m.away_score>m.home_score THEN e.away_institution_id END;
  UPDATE public.game_events SET status=games_state,home_score=m.home_score,away_score=m.away_score,winner_institution_id=winner,
   result_method=CASE WHEN m.went_to_pens THEN 'penalty_shootout' ELSE 'score' END,
   score_detail=CASE WHEN m.went_to_pens THEN jsonb_set(score_detail,'{shootout}',jsonb_build_object('home',m.home_score_pens,'away',m.away_score_pens)) ELSE score_detail-'shootout' END,
   verification_status=CASE WHEN games_state='completed' THEN 'submitted' ELSE verification_status END,
   submitted_at=CASE WHEN games_state='completed' THEN now() ELSE submitted_at END,submitted_by=CASE WHEN games_state='completed' THEN auth.uid() ELSE submitted_by END,
   actual_start_at=coalesce(actual_start_at,m.actual_kickoff_at),actual_end_at=CASE WHEN games_state='completed' THEN m.actual_full_time_at ELSE actual_end_at END,
   result_source='SKOR shared Match Centre',result_revision=result_revision+1,updated_at=now() WHERE id=e.id RETURNING * INTO e;
  UPDATE public.matches SET games_result_status=e.verification_status,games_result_published_at=e.published_at,publication_status=CASE WHEN games_state='completed' THEN 'PROVISIONAL' WHEN games_state='live' THEN 'LIVE' ELSE publication_status END,official_verified_lock=false WHERE id=m.id;
  PERFORM private.waug_audit(e.game_id,'match',e.id,'shared_'||p_operation,before_event,to_jsonb(e),'Shared Match Centre operation');
  outcome:=outcome||jsonb_build_object('games_result_status',e.verification_status,'publication_status',CASE WHEN games_state='completed' THEN 'PROVISIONAL' WHEN games_state='live' THEN 'LIVE' ELSE m.publication_status END);
 END IF;
 PERFORM set_config('skor.waug_operation',prior,true);PERFORM set_config('skor.waug_match_event_operation',prior_feed,true);PERFORM set_config('skor.shared_match_operation',prior_shared,true);
 RETURN outcome;
END $function$
;
