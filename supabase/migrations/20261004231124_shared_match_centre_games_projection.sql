CREATE OR REPLACE FUNCTION public.shared_match_operation_v1(p_match_id text,p_operation text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE m public.matches%rowtype;e public.game_events%rowtype;before_event jsonb;outcome jsonb;prior text;prior_feed text;prior_shared text;games_state text;winner uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING errcode='42501';END IF;
 IF NOT private.can_manage_match(p_match_id) AND NOT private.current_user_is_admin() THEN RAISE EXCEPTION 'Organizer permission required' USING errcode='42501';END IF;
 IF p_operation NOT IN ('start','period','event','finish','result','reopen') THEN RAISE EXCEPTION 'Unsupported match operation';END IF;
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
END $function$;
REVOKE ALL ON FUNCTION public.shared_match_operation_v1(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.shared_match_operation_v1(text,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION private.waug_event_match_projection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.game_sports%rowtype; ps public.platform_sports%rowtype; m public.matches%rowtype; season text; home text; away text; venue text; show_result boolean; mid text; prior text; programme uuid; begin
 if not private.is_waug_game(new.game_id) then return new; end if;
 if coalesce(current_setting('skor.shared_match_operation',true),'')=new.source_match_id and new.source_match_id is not null then return new;end if;
 if new.event_type not in ('team','fixture') then return new; end if;
 select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
 select id,competition_id,tournament_id into programme,s.competition_id,s.tournament_id from public.game_sport_competitions where sport_id=s.id and category=new.gender;
if programme is null then select competition_id,tournament_id into s.competition_id,s.tournament_id from public.game_sports where id=s.id;end if;
-- Unconfirmed opponents and older unbound programmes remain events, not fake fixtures.
 if s.tournament_id is null or s.competition_id is null then
  if new.source_match_id is not null then raise exception 'Linked fixtures must retain their programme and opponents'; end if;
  return new;
 end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.home_institution_id is distinct from old.home_institution_id or new.away_institution_id is distinct from old.away_institution_id) and (old.status not in ('scheduled','upcoming') or exists(select 1 from public.game_event_participants where event_id=old.id and athlete_id is not null)) then raise exception 'Opponents are locked after entries or play start'; end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.source_match_id is distinct from old.source_match_id or new.sport_id is distinct from old.sport_id) then raise exception 'Linked fixture identity cannot be reassigned'; end if;
 if new.source_match_id is null and (new.home_institution_id is null or new.away_institution_id is null) then return new; end if;
 if not(new.status in('scheduled','upcoming') and new.verification_status='draft' and new.home_score is null and new.away_score is null and coalesce(new.score_detail,'{}'::jsonb)='{}'::jsonb) then perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);end if;
 select * into ps from public.platform_sports where id=s.platform_sport_id;
 select season_id into season from public.tournaments where id=s.tournament_id and competition_id=s.competition_id;
 if season is null then raise exception 'Complete the programme competition setup first'; end if;
 prior:=coalesce(current_setting('skor.waug_operation',true),'');
 if prior<>'enabled' then raise exception 'Use WAUG Games operations for fixtures' using errcode='42501'; end if;
 home:=case when programme is not null and new.home_institution_id is not null then private.games_category_team(programme,new.home_institution_id) when new.home_institution_id is not null then private.waug_canonical_team(new.game_id,s.id,new.home_institution_id) end; away:=case when programme is not null and new.away_institution_id is not null then private.games_category_team(programme,new.away_institution_id) when new.away_institution_id is not null then private.waug_canonical_team(new.game_id,s.id,new.away_institution_id) end;
 new.home_name:=coalesce(new.home_name,(select name from public.teams where id=home));new.away_name:=coalesce(new.away_name,(select name from public.teams where id=away));
 select name into venue from public.game_venues where id=new.venue_id and game_id=new.game_id;
 show_result:=new.status='live' or (new.status='completed' and new.verification_status in ('submitted','verified')) or (new.verification_status='official' and new.published_at is not null);
 -- Do not round fractional scores into the legacy integer score columns.
 if show_result and ((new.home_score is not null and new.home_score<>trunc(new.home_score)) or (new.away_score is not null and new.away_score<>trunc(new.away_score))) then raise exception 'Team match scores must be whole numbers'; end if;
 new.scoring_mode:=s.scoring_mode; new.best_of:=s.best_of_default;
 select * into m from public.matches where waug_event_id=new.id for update;
 if new.source_match_id is not null and (m.id is null or new.source_match_id<>m.id) then raise exception 'Existing match identity needs administrator review'; end if;
 mid:=coalesce(m.id,gen_random_uuid()::text);
 insert into public.matches(id,waug_event_id,tournament_id,season_id,competition_id,home_team_id,away_team_id,waug_home_institution_id,waug_away_institution_id,home_team_name,away_team_name,sport,match_date,match_time,venue,round_name,category,status,home_score,away_score,games_result_status,games_result_published_at,games_score_units,is_public,created_by,publication_status,official_verified_lock,locked,source_type,event_name,match_period)
 values(mid,new.id,s.tournament_id,season,s.competition_id,home,away,new.home_institution_id,new.away_institution_id,coalesce(new.home_name,(select name from public.teams where id=home)),coalesce(new.away_name,(select name from public.teams where id=away)),ps.name,new.event_date,new.start_time,venue,new.stage,new.gender,initcap(new.status),case when show_result then new.home_score::integer end,case when show_result then new.away_score::integer end,new.verification_status,new.published_at,case when show_result then coalesce(new.score_detail->'units','[]') else '[]'::jsonb end,s.status not in ('draft','cancelled'),auth.uid(),case when new.verification_status='official' and new.published_at is not null then 'PUBLISHED' when new.status='live' then 'LIVE' when new.status='completed' and new.verification_status in ('submitted','verified') then 'PROVISIONAL' else 'PENDING' end,new.verification_status='official' and new.published_at is not null,new.verification_status not in ('draft','corrected'),'waug',new.title,case when new.status='completed' then 'FULL_TIME' when new.status='live' then case when m.match_period in ('FIRST_HALF','HALF_TIME','SECOND_HALF','PENALTY_SHOOTOUT') then m.match_period else 'FIRST_HALF' end else 'PRE_MATCH' end)
 on conflict(id) do update set tournament_id=excluded.tournament_id,season_id=excluded.season_id,competition_id=excluded.competition_id,home_team_id=excluded.home_team_id,away_team_id=excluded.away_team_id,waug_home_institution_id=excluded.waug_home_institution_id,waug_away_institution_id=excluded.waug_away_institution_id,home_team_name=excluded.home_team_name,away_team_name=excluded.away_team_name,sport=excluded.sport,match_date=excluded.match_date,match_time=excluded.match_time,venue=excluded.venue,round_name=excluded.round_name,category=excluded.category,status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,games_result_status=excluded.games_result_status,games_result_published_at=excluded.games_result_published_at,games_score_units=excluded.games_score_units,is_public=excluded.is_public,publication_status=excluded.publication_status,official_verified_lock=excluded.official_verified_lock,locked=excluded.locked,event_name=excluded.event_name,match_period=excluded.match_period;
 new.source_match_id:=mid;new.source_tournament_id:=s.tournament_id;
 if m.id is null then perform private.waug_audit(new.game_id,'fixture_link',new.id,'create',null,jsonb_build_object('match_id',mid,'home_team_id',home,'away_team_id',away),'Games fixture linked to shared Match Centre'); end if;
 return new;
end $function$;
