create or replace function private.waug_event_match_projection() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.game_sports%rowtype; ps public.platform_sports%rowtype; m public.matches%rowtype; season text; home text; away text; venue text; show_result boolean; mid text; prior text; begin
 if not private.is_waug_game(new.game_id) then return new; end if;
 if new.event_type not in ('team','fixture') then return new; end if;
 select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
 -- Unconfirmed opponents and older unbound programmes remain events, not fake fixtures.
 if s.tournament_id is null or s.competition_id is null or new.home_institution_id is null or new.away_institution_id is null then
  if new.source_match_id is not null then raise exception 'Linked fixtures must retain their programme and opponents'; end if;
  return new;
 end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.home_institution_id is distinct from old.home_institution_id or new.away_institution_id is distinct from old.away_institution_id) and (old.status not in ('scheduled','upcoming') or exists(select 1 from public.game_event_participants where event_id=old.id and athlete_id is not null)) then raise exception 'Opponents are locked after entries or play start'; end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.source_match_id is distinct from old.source_match_id or new.sport_id is distinct from old.sport_id) then raise exception 'Linked fixture identity cannot be reassigned'; end if;
 perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);
 select * into ps from public.platform_sports where id=s.platform_sport_id;
 select season_id into season from public.tournaments where id=s.tournament_id and competition_id=s.competition_id;
 if season is null then raise exception 'Complete the programme competition setup first'; end if;
 prior:=coalesce(current_setting('skor.waug_operation',true),'');
 if prior<>'enabled' then raise exception 'Use WAUG Games operations for fixtures' using errcode='42501'; end if;
 home:=private.waug_canonical_team(new.game_id,s.id,new.home_institution_id); away:=private.waug_canonical_team(new.game_id,s.id,new.away_institution_id);
 new.home_name:=coalesce(new.home_name,(select name from public.teams where id=home));new.away_name:=coalesce(new.away_name,(select name from public.teams where id=away));
 select name into venue from public.game_venues where id=new.venue_id and game_id=new.game_id;
 show_result:=new.status='live' or (new.verification_status='official' and new.published_at is not null);
 -- Do not round fractional scores into the legacy integer score columns.
 if show_result and ((new.home_score is not null and new.home_score<>trunc(new.home_score)) or (new.away_score is not null and new.away_score<>trunc(new.away_score))) then raise exception 'Team match scores must be whole numbers'; end if;
 new.scoring_mode:=s.scoring_mode; new.best_of:=s.best_of_default;
 select * into m from public.matches where waug_event_id=new.id for update;
 if new.source_match_id is not null and (m.id is null or new.source_match_id<>m.id) then raise exception 'Existing match identity needs administrator review'; end if;
 mid:=coalesce(m.id,gen_random_uuid()::text);
 insert into public.matches(id,waug_event_id,tournament_id,season_id,competition_id,home_team_id,away_team_id,home_team_name,away_team_name,sport,match_date,match_time,venue,round_name,category,status,home_score,away_score,games_result_status,games_result_published_at,games_score_units,is_public,created_by,publication_status,official_verified_lock,locked,source_type,event_name,match_period)
 values(mid,new.id,s.tournament_id,season,s.competition_id,home,away,coalesce(new.home_name,(select name from public.teams where id=home)),coalesce(new.away_name,(select name from public.teams where id=away)),ps.name,new.event_date,new.start_time,venue,new.stage,new.gender,initcap(new.status),case when show_result then new.home_score::integer end,case when show_result then new.away_score::integer end,new.verification_status,new.published_at,case when show_result then coalesce(new.score_detail->'units','[]') else '[]'::jsonb end,s.status not in ('draft','cancelled'),auth.uid(),case when new.verification_status='official' and new.published_at is not null then 'PUBLISHED' when new.status='live' then 'LIVE' else 'PENDING' end,new.verification_status='official' and new.published_at is not null,new.verification_status not in ('draft','corrected'),'waug',new.title,case when new.status='completed' then 'Completed' when new.status='live' then 'Live' else 'Pre-Match' end)
 on conflict(id) do update set tournament_id=excluded.tournament_id,season_id=excluded.season_id,competition_id=excluded.competition_id,home_team_id=excluded.home_team_id,away_team_id=excluded.away_team_id,home_team_name=excluded.home_team_name,away_team_name=excluded.away_team_name,sport=excluded.sport,match_date=excluded.match_date,match_time=excluded.match_time,venue=excluded.venue,round_name=excluded.round_name,category=excluded.category,status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,games_result_status=excluded.games_result_status,games_result_published_at=excluded.games_result_published_at,games_score_units=excluded.games_score_units,is_public=excluded.is_public,publication_status=excluded.publication_status,official_verified_lock=excluded.official_verified_lock,locked=excluded.locked,event_name=excluded.event_name,match_period=excluded.match_period;
 new.source_match_id:=mid;new.source_tournament_id:=s.tournament_id;
 if m.id is null then perform private.waug_audit(new.game_id,'fixture_link',new.id,'create',null,jsonb_build_object('match_id',mid,'home_team_id',home,'away_team_id',away),'Games fixture linked to shared Match Centre'); end if;
 return new;
end $$;

create function private.waug_fixture_participants() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.source_match_id is null or not private.is_waug_game(new.game_id) or new.event_type not in ('team','fixture') then return new; end if;
 delete from public.game_event_participants where event_id=new.id and athlete_id is null and institution_id not in (new.home_institution_id,new.away_institution_id);
 insert into public.game_event_participants(game_id,event_id,institution_id) values(new.game_id,new.id,new.home_institution_id),(new.game_id,new.id,new.away_institution_id) on conflict(event_id,institution_id) where athlete_id is null do nothing;
 return new;
end $$;
revoke all on function private.waug_fixture_participants() from public,anon,authenticated;
create trigger waug_fixture_participants after insert or update of home_institution_id,away_institution_id,source_match_id on public.game_events for each row execute function private.waug_fixture_participants();
