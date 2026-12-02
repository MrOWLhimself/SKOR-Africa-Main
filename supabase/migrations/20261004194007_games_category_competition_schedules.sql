create table public.game_sport_competitions(
id uuid primary key default gen_random_uuid(),game_id uuid not null references public.multi_sport_games(id),
sport_id uuid not null references public.game_sports(id),category text not null check(category in('men','women','mixed','open')),
competition_id text not null references public.competitions(id),tournament_id text not null references public.tournaments(id),
unique(sport_id,category),unique(competition_id),unique(tournament_id));
alter table public.game_sport_competitions enable row level security;
revoke all on public.game_sport_competitions from public,anon,authenticated;
grant select on public.game_sport_competitions to anon,authenticated;
create policy published_category_links on public.game_sport_competitions for select to anon,authenticated using(exists(select 1 from public.competitions c where c.id=competition_id and c.is_public));
create table public.game_sport_competition_teams(
programme_id uuid not null references public.game_sport_competitions(id),institution_id uuid not null references public.game_institutions(id),
team_id text not null references public.teams(id),primary key(programme_id,institution_id),unique(team_id));
alter table public.game_sport_competition_teams enable row level security;
revoke all on public.game_sport_competition_teams from public,anon,authenticated;
create function private.games_category_team(p_programme uuid,p_institution uuid) returns text language plpgsql security definer set search_path='' as $$
declare link public.game_sport_competitions%rowtype;i public.game_institutions%rowtype;tid text;season text;
begin
select * into link from public.game_sport_competitions where id=p_programme for update;
if link.id is null or not private.waug_can(link.game_id,'setup',link.sport_id) or current_setting('skor.waug_operation',true)<>'enabled' then raise exception 'Scoped Games setup permission required' using errcode='42501';end if;
select * into i from public.game_institutions where id=p_institution and game_id=link.game_id and status not in('draft','rejected');
if i.id is null then raise exception 'Institution is not entered in these Games';end if;
select team_id into tid from public.game_sport_competition_teams where programme_id=link.id and institution_id=i.id;
if tid is not null then return tid;end if;
select season_id into season from public.tournaments where id=link.tournament_id and competition_id=link.competition_id;
if season is null then raise exception 'Invalid programme competition chain';end if;
insert into public.teams(name,tournament_id,season_id,competition_id,logo_url,registration_status,registration_source,created_by)
values(i.name,link.tournament_id,season,link.competition_id,i.logo_url,'Confirmed','waug',auth.uid()) returning id into tid;
insert into public.game_sport_competition_teams values(link.id,i.id,tid);
return tid;end $$;
revoke all on function private.games_category_team(uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.waug_calendar_programme_ready()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.game_sports%rowtype;begin
if not private.is_waug_game(new.game_id) then return new;end if;
select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
if s.calendar_verification_status='confirmed' then
if new.status in('scheduled','upcoming') and new.verification_status='draft' and new.home_score is null and new.away_score is null and coalesce(new.score_detail,'{}'::jsonb)='{}'::jsonb then return new;end if;
if not coalesce(s.is_engine_ready,false) or s.engine_binding_id is null or s.rule_profile_id is null then raise exception 'Complete approved sport rules and competition setup before entering detailed events' using errcode='23514';end if;
perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);
end if;return new;end$function$;

CREATE OR REPLACE FUNCTION private.waug_event_match_projection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.game_sports%rowtype; ps public.platform_sports%rowtype; m public.matches%rowtype; season text; home text; away text; venue text; show_result boolean; mid text; prior text; programme uuid; begin
 if not private.is_waug_game(new.game_id) then return new; end if;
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

CREATE OR REPLACE FUNCTION private.sync_competition_status_from_tournaments(p_competition_id text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
update public.competitions c set status=case
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id)
and not exists(select 1 from public.tournaments t where t.competition_id=p_competition_id and lower(coalesce(t.status,''))<>'draft') then 'Draft'
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id and t.status in('Open','Live')) then 'Active'
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id and lower(t.status) in('upcoming','scheduled')) then 'Upcoming'
when exists(select 1 from public.tournaments t where t.competition_id=p_competition_id) then 'Completed'
else c.status end,updated_at=now() where c.id=p_competition_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.sync_tournament_to_competition_projection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_has_active boolean;
  v_year numeric;
begin
  if new.season_id is not null then
    update public.seasons s
       set tournament_id = new.id,
           competition_id = coalesce(new.competition_id, s.competition_id),
           status = case when lower(coalesce(new.status,'')) in ('ended','completed') then 'Ended' else new.status end,
           start_date = coalesce(new.start_date, s.start_date),
           end_date = coalesce(new.end_date, s.end_date),
           champion_team_id = coalesce(new.champion_team_id, s.champion_team_id),
           champion_team_name = coalesce(new.champion_team_name, s.champion_team_name),
           top_scorer_name = coalesce(new.top_scorer_name, s.top_scorer_name),
           top_scorer_goals = coalesce(new.top_scorer_goals, s.top_scorer_goals),
           awards = coalesce(new.awards, s.awards),
           updated_at = now()
     where s.id = new.season_id or s.tournament_id = new.id;
  end if;

  update public.competition_hall_of_fames h
     set season_start_date = coalesce(new.start_date, h.season_start_date),
         season_end_date = coalesce(new.end_date, h.season_end_date),
         season_name = coalesce(new.name, h.season_name),
         updated_at = now()
   where h.tournament_id = new.id
      or (new.season_id is not null and h.season_id = new.season_id);

  if new.competition_id is not null then
    select exists(
      select 1 from public.tournaments t
       where t.competition_id = new.competition_id
         and t.id <> new.id
         and lower(coalesce(t.status,'')) not in ('ended','completed','cancelled','canceled')
    ) into v_has_active;

    update public.competitions c
       set status = case
         when lower(coalesce(new.status,''))='draft' then c.status
         when lower(coalesce(new.status,'')) in('upcoming','scheduled') then 'Upcoming'
         when lower(coalesce(new.status,'')) in ('ended','completed') and not v_has_active then 'Completed'
         when lower(coalesce(new.status,'')) not in ('ended','completed','cancelled','canceled') then 'Active'
         else c.status
       end,
       updated_at = now()
     where c.id = new.competition_id;
  end if;

  if lower(coalesce(new.status,'')) in ('ended','completed') and new.competition_id is not null and new.champion_team_name is not null then
    v_year := coalesce(extract(year from new.end_date), extract(year from new.start_date), extract(year from now()));
    insert into public.competition_hall_of_fames(
      id, competition_id, season_id, tournament_id, team_id, club_id, record_type, value,
      notes, season_year, season_name, team_name, club_name, title, competition_name,
      is_all_time, source, verified, season_start_date, season_end_date, created_at, updated_at
    )
    select
      coalesce((select id from public.competition_hall_of_fames where competition_id=new.competition_id and tournament_id=new.id and record_type='season_champion' limit 1), gen_random_uuid()::text),
      new.competition_id, new.season_id, new.id, new.champion_team_id,
      (select club_id from public.teams where id=new.champion_team_id limit 1),
      'season_champion',1, coalesce(new.name,'Tournament') || ' champions', v_year, new.name,
      new.champion_team_name,
      (select name from public.teams where id=new.champion_team_id limit 1),
      'Champions', (select name from public.competitions where id=new.competition_id), false,'tournament_projection',true,
      new.start_date,new.end_date,now(),now()
    on conflict (id) do update set
      team_id=excluded.team_id, club_id=excluded.club_id, team_name=excluded.team_name, club_name=excluded.club_name,
      season_name=excluded.season_name, season_year=excluded.season_year, season_start_date=excluded.season_start_date,
      season_end_date=excluded.season_end_date, verified=true, updated_at=now();
  end if;
  return new;
end;
$function$;
