CREATE OR REPLACE FUNCTION private.waug_event_match_projection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.game_sports%rowtype; ps public.platform_sports%rowtype; m public.matches%rowtype; season text; home text; away text; venue text; show_result boolean; mid text; prior text; programme uuid; begin
 if not private.is_waug_game(new.game_id) then return new; end if;
 if coalesce(current_setting('skor.shared_match_operation',true),'')=new.source_match_id and new.source_match_id is not null then return new;end if;

 if new.event_type='individual' then
 home:=new.home_name;away:=new.away_name;
 if exists(select 1 from public.game_sports gs where gs.id=new.sport_id and gs.slug='tennis') then
 home:=coalesce((select i.name||' · ' from public.game_institutions i where i.id=new.home_institution_id and i.game_id=new.game_id),'')||new.home_name;
 away:=coalesce((select i.name||' · ' from public.game_institutions i where i.id=new.away_institution_id and i.game_id=new.game_id),'')||new.away_name;
 new.title:=home||' vs '||away;
 end if;
 select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
 select id,competition_id,tournament_id into programme,s.competition_id,s.tournament_id from public.game_sport_competitions where sport_id=s.id and category=new.gender;
 if programme is null then return new;end if;
 if coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Use WAUG Games operations for fixtures';end if;
 if new.home_name is null or new.away_name is null then return new;end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.source_match_id is distinct from old.source_match_id or new.sport_id is distinct from old.sport_id or new.gender is distinct from old.gender) then raise exception 'Linked fixture identity cannot be reassigned';end if;
 if not(new.status in('scheduled','upcoming') and new.verification_status='draft' and new.home_score is null and new.away_score is null and coalesce(new.score_detail,'{}'::jsonb)='{}'::jsonb) then perform public.assert_sport_engine_binding_ready('tournament',s.tournament_id);end if;
 select season_id into season from public.tournaments where id=s.tournament_id and competition_id=s.competition_id;
 if season is null then raise exception 'Complete the programme competition setup first';end if;
 select * into m from public.matches where waug_event_id=new.id for update;
 if new.source_match_id is not null and (m.id is null or m.id<>new.source_match_id) then raise exception 'Existing match identity needs administrator review';end if;
 mid:=coalesce(m.id,gen_random_uuid()::text);
 show_result:=new.status='live' or (new.status='completed' and new.verification_status in('submitted','verified')) or (new.verification_status='official' and new.published_at is not null);
 if show_result and ((new.home_score is not null and new.home_score<>trunc(new.home_score)) or (new.away_score is not null and new.away_score<>trunc(new.away_score))) then raise exception 'Use detailed sport results for fractional performances';end if;
 insert into public.matches(id,waug_event_id,tournament_id,season_id,competition_id,home_team_name,away_team_name,sport,match_date,match_time,venue,category,status,home_score,away_score,games_result_status,games_result_published_at,games_score_units,is_public,created_by,publication_status,official_verified_lock,locked,source_type,event_name,match_period,waug_home_institution_id,waug_away_institution_id,description,round_number)
 values(mid,new.id,s.tournament_id,season,s.competition_id,home,away,(select name from public.platform_sports where id=s.platform_sport_id),new.event_date,new.start_time,new.venue_area,new.gender,initcap(new.status),case when show_result then new.home_score::integer end,case when show_result then new.away_score::integer end,new.verification_status,new.published_at,case when show_result then coalesce(new.score_detail->'units','[]') else '[]'::jsonb end,s.status not in('draft','cancelled'),auth.uid(),case when new.verification_status='official' and new.published_at is not null then 'PUBLISHED' when new.status='live' then 'LIVE' when new.status='completed' and new.verification_status in('submitted','verified') then 'PROVISIONAL' else 'PENDING' end,new.verification_status='official' and new.published_at is not null,new.verification_status not in('draft','corrected'),'waug',new.title,case when new.status='completed' then 'FULL_TIME' else 'PRE_MATCH' end,new.home_institution_id,new.away_institution_id,new.schedule_notes,null)
 on conflict(id) do update set home_team_name=excluded.home_team_name,away_team_name=excluded.away_team_name,match_date=excluded.match_date,match_time=excluded.match_time,venue=excluded.venue,status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,games_result_status=excluded.games_result_status,games_result_published_at=excluded.games_result_published_at,games_score_units=excluded.games_score_units,publication_status=excluded.publication_status,official_verified_lock=excluded.official_verified_lock,locked=excluded.locked,waug_home_institution_id=excluded.waug_home_institution_id,waug_away_institution_id=excluded.waug_away_institution_id,description=excluded.description;
 new.source_match_id:=mid;new.source_tournament_id:=s.tournament_id;
 if m.id is null then perform private.waug_audit(new.game_id,'fixture_link',new.id,'create',null,jsonb_build_object('match_id',mid),'Individual Games fixture linked to regular Match Centre');end if;
 return new;
 end if;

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
end $function$
