-- WAUG team fixtures use canonical match IDs. Games operations own approval and results.
alter table public.matches add column waug_event_id uuid unique references public.game_events(id) on delete cascade deferrable initially deferred;
alter table public.matches add column games_result_status text;
alter table public.matches add column games_result_published_at timestamptz;
alter table public.matches add column games_score_units jsonb not null default '[]';
alter table public.game_institution_sport_entries add column canonical_team_id text references public.teams(id);
create unique index game_team_canonical_identity_uq on public.game_institution_sport_entries(canonical_team_id) where canonical_team_id is not null;

-- Preserve all legacy behavior for other competitions. WAUG projections must not
-- invoke the legacy football-oriented completion, standings, rewards or notification pipelines.
do $$ declare f record; definition text; begin
 for f in select distinct p.oid from pg_trigger t join pg_proc p on p.oid=t.tgfoid where t.tgrelid='public.matches'::regclass and not t.tgisinternal and (t.tgtype & 2)=0 loop
  definition:=pg_get_functiondef(f.oid);
  if definition !~* '\mBEGIN\M' then raise exception 'Unexpected legacy trigger body'; end if;
  definition:=regexp_replace(definition,'\mBEGIN\M',E'BEGIN\n  if tg_table_schema=''public'' and tg_table_name=''matches'' and (case when tg_op=''DELETE'' then to_jsonb(old) else to_jsonb(new) end)->>''waug_event_id'' is not null then\n    if tg_op=''DELETE'' then return old; else return new; end if;\n  end if;','i');
  execute definition;
 end loop;
end $$;

create function private.waug_match_readable(p_event uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.game_events e join public.game_sports s on s.id=e.sport_id join public.multi_sport_games g on g.id=e.game_id where e.id=p_event and g.slug='waug-2026' and (private.waug_can(e.game_id,'view',e.sport_id) or (g.is_public and s.status not in ('draft','cancelled'))));
$$;
revoke all on function private.waug_match_readable(uuid) from public;
grant execute on function private.waug_match_readable(uuid) to anon,authenticated;
create policy waug_matches_public_boundary on public.matches as restrictive for select to anon,authenticated using(waug_event_id is null or private.waug_match_readable(waug_event_id));

create function private.waug_match_identity_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb; oldid text; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 if tg_op='UPDATE' then oldid:=old.waug_event_id::text; end if;
 if j->>'waug_event_id' is not null or oldid is not null then
  if coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Use WAUG Games operations for this fixture' using errcode='42501'; end if;
  if tg_op='UPDATE' and new.waug_event_id is distinct from old.waug_event_id then raise exception 'WAUG fixture identity cannot be reassigned'; end if;
 end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function private.waug_match_identity_guard() from public,anon,authenticated;
create trigger zzz_waug_match_identity_guard before insert or update or delete on public.matches for each row execute function private.waug_match_identity_guard();

create function private.waug_canonical_team(p_game uuid,p_sport uuid,p_institution uuid) returns text language plpgsql security definer set search_path='' as $$
declare en public.game_institution_sport_entries%rowtype; s public.game_sports%rowtype; i public.game_institutions%rowtype; tid text; season text; begin
 select * into s from public.game_sports where id=p_sport and game_id=p_game;
 select * into i from public.game_institutions where id=p_institution and game_id=p_game;
 if s.tournament_id is null or i.id is null then raise exception 'Programme and institution must belong to this Games'; end if;
 insert into public.game_institution_sport_entries(game_id,sport_id,institution_id,team_name,status) values(p_game,p_sport,p_institution,i.name,'pending') on conflict(game_id,institution_id,sport_id) do nothing;
 select * into en from public.game_institution_sport_entries where game_id=p_game and sport_id=p_sport and institution_id=p_institution for update;
 if en.status in ('withdrawn','rejected') then raise exception 'A withdrawn or rejected team cannot be scheduled'; end if;
 if en.canonical_team_id is not null then
  if not exists(select 1 from public.teams where id=en.canonical_team_id and tournament_id=s.tournament_id and competition_id=s.competition_id) then raise exception 'Team identity needs administrator review'; end if;
  return en.canonical_team_id;
 end if;
 select season_id into season from public.tournaments where id=s.tournament_id;
 insert into public.teams(name,tournament_id,season_id,competition_id,logo_url,registration_status,registration_source,created_by)
 values(coalesce(nullif(en.team_name,''),i.name),s.tournament_id,season,s.competition_id,i.logo_url,case when en.status='approved' then 'Confirmed' else 'Pending' end,'waug',auth.uid()) returning id into tid;
 update public.game_institution_sport_entries set canonical_team_id=tid where id=en.id;
 return tid;
end $$;
revoke all on function private.waug_canonical_team(uuid,uuid,uuid) from public,anon,authenticated;

create function private.waug_event_match_projection() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.game_sports%rowtype; ps public.platform_sports%rowtype; m public.matches%rowtype; season text; home text; away text; venue text; show_result boolean; mid text; prior text; begin
 if not private.is_waug_game(new.game_id) then return new; end if;
 if new.event_type not in ('team','fixture') then return new; end if;
 select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
 -- Unconfirmed opponents and older unbound programmes remain events, not fake fixtures.
 if s.tournament_id is null or s.competition_id is null then
  if new.source_match_id is not null then raise exception 'Linked fixtures must retain their programme and opponents'; end if;
  return new;
 end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.home_institution_id is distinct from old.home_institution_id or new.away_institution_id is distinct from old.away_institution_id) and (old.status not in ('scheduled','upcoming') or exists(select 1 from public.game_event_participants where event_id=old.id and athlete_id is not null)) then raise exception 'Opponents are locked after entries or play start'; end if;
 if tg_op='UPDATE' and old.source_match_id is not null and (new.source_match_id is distinct from old.source_match_id or new.sport_id is distinct from old.sport_id) then raise exception 'Linked fixture identity cannot be reassigned'; end if;
 if new.source_match_id is null and (new.home_institution_id is null or new.away_institution_id is null) then return new; end if;
 perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);
 select * into ps from public.platform_sports where id=s.platform_sport_id;
 select season_id into season from public.tournaments where id=s.tournament_id and competition_id=s.competition_id;
 if season is null then raise exception 'Complete the programme competition setup first'; end if;
 prior:=coalesce(current_setting('skor.waug_operation',true),'');
 if prior<>'enabled' then raise exception 'Use WAUG Games operations for fixtures' using errcode='42501'; end if;
 home:=case when new.home_institution_id is not null then private.waug_canonical_team(new.game_id,s.id,new.home_institution_id) end; away:=case when new.away_institution_id is not null then private.waug_canonical_team(new.game_id,s.id,new.away_institution_id) end;
 new.home_name:=coalesce(new.home_name,(select name from public.teams where id=home));new.away_name:=coalesce(new.away_name,(select name from public.teams where id=away));
 select name into venue from public.game_venues where id=new.venue_id and game_id=new.game_id;
 show_result:=new.status='live' or (new.verification_status='official' and new.published_at is not null);
 -- Do not round fractional scores into the legacy integer score columns.
 if show_result and ((new.home_score is not null and new.home_score<>trunc(new.home_score)) or (new.away_score is not null and new.away_score<>trunc(new.away_score))) then raise exception 'Team match scores must be whole numbers'; end if;
 new.scoring_mode:=s.scoring_mode; new.best_of:=s.best_of_default;
 select * into m from public.matches where waug_event_id=new.id for update;
 if new.source_match_id is not null and (m.id is null or new.source_match_id<>m.id) then raise exception 'Existing match identity needs administrator review'; end if;
 mid:=coalesce(m.id,gen_random_uuid()::text);
 insert into public.matches(id,waug_event_id,tournament_id,season_id,competition_id,home_team_id,away_team_id,waug_home_institution_id,waug_away_institution_id,home_team_name,away_team_name,sport,match_date,match_time,venue,round_name,category,status,home_score,away_score,games_result_status,games_result_published_at,games_score_units,is_public,created_by,publication_status,official_verified_lock,locked,source_type,event_name,match_period)
 values(mid,new.id,s.tournament_id,season,s.competition_id,home,away,new.home_institution_id,new.away_institution_id,coalesce(new.home_name,(select name from public.teams where id=home)),coalesce(new.away_name,(select name from public.teams where id=away)),ps.name,new.event_date,new.start_time,venue,new.stage,new.gender,initcap(new.status),case when show_result then new.home_score::integer end,case when show_result then new.away_score::integer end,new.verification_status,new.published_at,case when show_result then coalesce(new.score_detail->'units','[]') else '[]'::jsonb end,s.status not in ('draft','cancelled'),auth.uid(),case when new.verification_status='official' and new.published_at is not null then 'PUBLISHED' when new.status='live' then 'LIVE' else 'PENDING' end,new.verification_status='official' and new.published_at is not null,new.verification_status not in ('draft','corrected'),'waug',new.title,case when new.status='completed' then 'Completed' when new.status='live' then 'Live' else 'Pre-Match' end)
 on conflict(id) do update set tournament_id=excluded.tournament_id,season_id=excluded.season_id,competition_id=excluded.competition_id,home_team_id=excluded.home_team_id,away_team_id=excluded.away_team_id,waug_home_institution_id=excluded.waug_home_institution_id,waug_away_institution_id=excluded.waug_away_institution_id,home_team_name=excluded.home_team_name,away_team_name=excluded.away_team_name,sport=excluded.sport,match_date=excluded.match_date,match_time=excluded.match_time,venue=excluded.venue,round_name=excluded.round_name,category=excluded.category,status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,games_result_status=excluded.games_result_status,games_result_published_at=excluded.games_result_published_at,games_score_units=excluded.games_score_units,is_public=excluded.is_public,publication_status=excluded.publication_status,official_verified_lock=excluded.official_verified_lock,locked=excluded.locked,event_name=excluded.event_name,match_period=excluded.match_period;
 new.source_match_id:=mid;new.source_tournament_id:=s.tournament_id;
 if m.id is null then perform private.waug_audit(new.game_id,'fixture_link',new.id,'create',null,jsonb_build_object('match_id',mid,'home_team_id',home,'away_team_id',away),'Games fixture linked to shared Match Centre'); end if;
 return new;
end $$;
revoke all on function private.waug_event_match_projection() from public,anon,authenticated;
-- Run after Games input/state validation, before the event is committed.
create trigger zzzz_waug_event_match_projection before insert or update on public.game_events for each row execute function private.waug_event_match_projection();

create function public.waug_match_context_v1(p_match text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; e public.game_events%rowtype; visible jsonb; operations boolean; begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;
 select * into e from public.game_events where id=m.waug_event_id;
 if e.id is null or not private.is_waug_game(e.game_id) or not private.waug_match_readable(e.id) then raise exception 'WAUG fixture is not available' using errcode='42501'; end if;
 operations:=private.waug_can(e.game_id,'view',e.sport_id);
 if operations then visible:=to_jsonb(e); else select to_jsonb(v) into visible from private.waug_public_events v where id=e.id; end if;
 return jsonb_build_object('event',visible,'match_id',m.id,'permissions',jsonb_build_object('operations',operations,'write',private.waug_can(e.game_id,'result',e.sport_id),'verify',private.waug_can(e.game_id,'verify',e.sport_id),'publish',private.waug_can(e.game_id,'admin',e.sport_id)),
 'context',case when operations then public.waug_admin_event_context_v1(e.id) else null end);
end $$;
revoke all on function public.waug_match_context_v1(text) from public;
grant execute on function public.waug_match_context_v1(text) to anon,authenticated;
