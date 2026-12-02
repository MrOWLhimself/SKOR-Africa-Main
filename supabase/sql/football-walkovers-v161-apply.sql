set lock_timeout='5s';
set statement_timeout='30s';
-- No-show football awards. Actual play and abandonment decisions are deliberately excluded.
create table if not exists private.football_match_awards (
 id uuid primary key default gen_random_uuid(), match_id text not null references public.matches(id),
 absent_team_id text not null, winner_team_id text not null, home_score int not null, away_score int not null,
 reason text not null check (length(trim(reason)) between 8 and 2000),
 actor_id uuid not null, created_at timestamptz not null default now(),
 before_match jsonb not null, request_id uuid not null unique,
 revoked_at timestamptz, revoked_by uuid, revoke_reason text,
 check ((home_score=3 and away_score=0) or (home_score=0 and away_score=3))
);
create unique index if not exists football_match_awards_active on private.football_match_awards(match_id) where revoked_at is null;
alter table private.football_match_awards enable row level security;
revoke all on private.football_match_awards from public, anon, authenticated;

create or replace function private.guard_football_awarded_match_v161() returns trigger
language plpgsql security definer set search_path='' as $$
declare a private.football_match_awards%rowtype;
begin
 if tg_op='DELETE' then
  if lower(coalesce(old.result_type,''))='walkover' then raise exception 'An awarded match must retain its decision history'; end if;
  return old;
 end if;
 if lower(coalesce(new.result_type,''))='walkover' then
  select * into a from private.football_match_awards where match_id=new.id and revoked_at is null;
  if not found or (new.home_score,new.away_score,new.home_team_id,new.away_team_id,new.tournament_id) is distinct from
   (a.home_score,a.away_score,a.before_match->>'home_team_id',a.before_match->>'away_team_id',a.before_match->>'tournament_id')
   or lower(new.status)<>'completed' or upper(new.publication_status)<>'PUBLISHED'
   or new.actual_kickoff_at is not null or coalesce(new.match_minute,0)<>0 or coalesce(new.match_clock_second,0)<>0
   or new.match_clock_running or new.man_of_match_player_id is not null or nullif(new.man_of_match_name,'') is not null
   or coalesce(new.went_to_pens,false) or new.home_score_pens is not null or new.away_score_pens is not null
   or new.home_penalty_score is not null or new.away_penalty_score is not null then
   raise exception 'Use the authorized walkover decision workflow; this fixture was not played';
  end if;
 elsif tg_op='UPDATE' and lower(coalesce(old.result_type,''))='walkover' then
  if exists(select 1 from private.football_match_awards where match_id=old.id and revoked_at is null) then
   raise exception 'Withdraw the walkover decision before changing this result';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_football_awarded_match_v161() from public,anon,authenticated;
drop trigger if exists zzzz_guard_football_awarded_match_v161 on public.matches;
create trigger zzzz_guard_football_awarded_match_v161 before insert or update or delete on public.matches
 for each row execute function private.guard_football_awarded_match_v161();

create or replace function private.guard_walkover_performance_v161() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- Lock the parent so a concurrent event/stat write cannot race an award.
 perform 1 from public.matches where id=new.match_id::text for update;
 if exists(select 1 from public.matches where id=new.match_id::text and lower(coalesce(result_type,''))='walkover') then
  raise exception 'Walkovers have no played events, appearances, statistics or ratings';
 end if;
 return new;
end $$;
revoke all on function private.guard_walkover_performance_v161() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['match_events','player_match_records','player_match_ratings','match_team_statistics_v2'] loop
  execute format('drop trigger if exists a_guard_walkover_performance_v161 on public.%I',t);
  execute format('create trigger a_guard_walkover_performance_v161 before insert or update on public.%I for each row execute function private.guard_walkover_performance_v161()',t);
 end loop;
end $$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='rebuild_player_match_records';
if strpos(b,$from$  -- Modern lineups. Upsert only when the stored row actually differs.$from$)>0 then b:=replace(b,$from$  -- Modern lineups. Upsert only when the stored row actually differs.$from$,$to$  if lower(coalesce(v_match.result_type,''))='walkover' then
    delete from public.player_match_records where match_id=p_match_id;
    return;
  end if;

  -- Modern lineups. Upsert only when the stored row actually differs.$to$); elsif strpos(b,$to$  if lower(coalesce(v_match.result_type,''))='walkover' then
    delete from public.player_match_records where match_id=p_match_id;
    return;
  end if;

  -- Modern lineups. Upsert only when the stored row actually differs.$to$)=0 then raise exception 'Function changed, review required: private.rebuild_player_match_records'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='award_tournament_match_credits_v1';
if strpos(b,$from$  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true; if not found then return; end if;$from$)>0 then b:=replace(b,$from$  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true; if not found then return; end if;$from$,$to$  if lower(coalesce(m.result_type,''))='walkover' then return; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true; if not found then return; end if;$to$); elsif strpos(b,$to$  if lower(coalesce(m.result_type,''))='walkover' then return; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true; if not found then return; end if;$to$)=0 then raise exception 'Function changed, review required: private.award_tournament_match_credits_v1'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='serve_player_suspensions_on_match_completion';
if strpos(b,$from$ if new.season_id is null then return new; end if;$from$)>0 then b:=replace(b,$from$ if new.season_id is null then return new; end if;$from$,$to$ if lower(coalesce(new.result_type,''))='walkover' then return new; end if;
 if new.season_id is null then return new; end if;$to$); elsif strpos(b,$to$ if lower(coalesce(new.result_type,''))='walkover' then return new; end if;
 if new.season_id is null then return new; end if;$to$)=0 then raise exception 'Function changed, review required: public.serve_player_suspensions_on_match_completion'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='recalculate_tournament_player_advanced_stats';
if strpos(b,$from$ select count(*)::int into vclean from public.matches m where m.tournament_id=p.tournament_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and ((m.home_team_id=p.team_id and coalesce(m.away_score,0)=0) or (m.away_team_id=p.team_id and coalesce(m.home_score,0)=0)) and lower(coalesce(p.position,'')) in ('gk','goalkeeper','keeper');$from$)>0 then b:=replace(b,$from$ select count(*)::int into vclean from public.matches m where m.tournament_id=p.tournament_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and ((m.home_team_id=p.team_id and coalesce(m.away_score,0)=0) or (m.away_team_id=p.team_id and coalesce(m.home_score,0)=0)) and lower(coalesce(p.position,'')) in ('gk','goalkeeper','keeper');$from$,$to$ select count(*)::int into vclean from public.matches m where lower(coalesce(m.result_type,''))<>'walkover' and m.tournament_id=p.tournament_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and ((m.home_team_id=p.team_id and coalesce(m.away_score,0)=0) or (m.away_team_id=p.team_id and coalesce(m.home_score,0)=0)) and lower(coalesce(p.position,'')) in ('gk','goalkeeper','keeper');$to$); elsif strpos(b,$to$ select count(*)::int into vclean from public.matches m where lower(coalesce(m.result_type,''))<>'walkover' and m.tournament_id=p.tournament_id and lower(coalesce(m.status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and ((m.home_team_id=p.team_id and coalesce(m.away_score,0)=0) or (m.away_team_id=p.team_id and coalesce(m.home_score,0)=0)) and lower(coalesce(p.position,'')) in ('gk','goalkeeper','keeper');$to$)=0 then raise exception 'Function changed, review required: public.recalculate_tournament_player_advanced_stats'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='recalculate_competition_totals';
if strpos(b,$from$         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id),$from$)>0 then b:=replace(b,$from$         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id),$from$,$to$         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id and lower(coalesce(m.result_type,''))<>'walkover'),$to$); elsif strpos(b,$to$         total_goals = (select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0)::int from public.matches m where m.competition_id=p_competition_id and lower(coalesce(m.result_type,''))<>'walkover'),$to$)=0 then raise exception 'Function changed, review required: public.recalculate_competition_totals'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='recount_club_match_stats';
if strpos(b,$from$      coalesce(sum(case when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int as gf,
      coalesce(sum(case when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int as ga,$from$)>0 then b:=replace(b,$from$      coalesce(sum(case when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int as gf,
      coalesce(sum(case when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int as ga,$from$,$to$      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int as gf,
      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int as ga,$to$); elsif strpos(b,$to$      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(home_score,0) else coalesce(away_score,0) end),0)::int as gf,
      coalesce(sum(case when lower(coalesce(result_type,''))='walkover' then 0 when is_home then coalesce(away_score,0) else coalesce(home_score,0) end),0)::int as ga,$to$)=0 then raise exception 'Function changed, review required: public.recount_club_match_stats'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='sport_prediction_target';
if strpos(b,$from$  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=lower(m.status);tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');$from$)>0 then b:=replace(b,$from$  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=lower(m.status);tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');$from$,$to$  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=case when lower(coalesce(m.result_type,''))='walkover' then 'cancelled' else lower(m.status) end;tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');$to$); elsif strpos(b,$to$  title:=concat_ws(' vs ',m.home_team_name,m.away_team_name); date_value:=m.match_date;time_value:=m.match_time;status_value:=case when lower(coalesce(m.result_type,''))='walkover' then 'cancelled' else lower(m.status) end;tz:=coalesce(nullif(to_jsonb(t)->>'timezone',''),'Africa/Lagos');$to$)=0 then raise exception 'Function changed, review required: private.sport_prediction_target'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='capture_telegram_channel_v154';
if strpos(b,$from$ insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)$from$)>0 then b:=replace(b,$from$ insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)$from$,$to$ if lower(coalesce(new.result_type,''))='walkover' then title:='Walkover awarded';message:='Awarded result, match not played. '||message; end if;
 insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)$to$); elsif strpos(b,$to$ if lower(coalesce(new.result_type,''))='walkover' then title:='Walkover awarded';message:='Awarded result, match not played. '||message; end if;
 insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)$to$)=0 then raise exception 'Function changed, review required: private.capture_telegram_channel_v154'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='follower_match_notice_v156';
if strpos(b,$from$ url:='/matches/'||m.id;$from$)>0 then b:=replace(b,$from$ url:='/matches/'||m.id;$from$,$to$ if lower(coalesce(m.result_type,''))='walkover' then title:='Walkover awarded';body:='Awarded result, match not played. '||body; end if;
 url:='/matches/'||m.id;$to$); elsif strpos(b,$to$ if lower(coalesce(m.result_type,''))='walkover' then title:='Walkover awarded';body:='Awarded result, match not played. '||body; end if;
 url:='/matches/'||m.id;$to$)=0 then raise exception 'Function changed, review required: private.follower_match_notice_v156'; end if; execute b; end $patch$;

CREATE OR REPLACE FUNCTION public.get_match_close_integrity(p_match_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.matches%rowtype;
  home_goals int:=0; away_goals int:=0;
  cards int:=0; subs int:=0;
  score_ok boolean;
  warnings jsonb:='[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;

  if lower(coalesce(m.result_type,''))='walkover' then
    return jsonb_build_object('match_id',m.id,'result_type','walkover','played',false,'home_score',m.home_score,'away_score',m.away_score,'ledger_home_goals',0,'ledger_away_goals',0,'score_events_equal',false,'warnings','[]'::jsonb,'can_close',false,'already_published',true,'message','Audited walkover award; no played goal events are expected.');
  end if;

  select
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.home_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,''))='goal' and me.team_id=m.away_team_id and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('yellow_card','red_card','card') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected')),
    count(*) filter(where lower(coalesce(me.event_type,'')) in ('substitution','sub') and lower(coalesce(me.status,'approved')) not in ('deleted','void','rejected'))
  into home_goals,away_goals,cards,subs
  from public.match_events me where me.match_id=p_match_id;

  score_ok := coalesce(m.home_score,0)=coalesce(home_goals,0) and coalesce(m.away_score,0)=coalesce(away_goals,0);
  if not score_ok then warnings:=warnings||jsonb_build_array(jsonb_build_object('code','SCORE_EVENT_MISMATCH','message',format('Score is %s-%s but accepted goal ledger is %s-%s',coalesce(m.home_score,0),coalesce(m.away_score,0),home_goals,away_goals),'blocking',true)); end if;
  if upper(coalesce(m.match_period,''))<>'FULL_TIME' and lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') then
    warnings:=warnings||jsonb_build_array(jsonb_build_object('code','NOT_FULL_TIME','message','Match has not been marked Full Time.','blocking',true));
  end if;

  return jsonb_build_object(
    'match_id',m.id,
    'home_team',m.home_team_name,'away_team',m.away_team_name,
    'home_score',coalesce(m.home_score,0),'away_score',coalesce(m.away_score,0),
    'ledger_home_goals',home_goals,'ledger_away_goals',away_goals,
    'cards',cards,'substitutions',subs,
    'score_events_equal',score_ok,
    'warnings',warnings,
    'can_close',not exists(select 1 from jsonb_array_elements(warnings) w where coalesce((w->>'blocking')::boolean,false))
  );
end;
$function$
;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='refresh_match_data_integrity';
if strpos(b,$from$  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);$from$)>0 then b:=replace(b,$from$  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);$from$,$to$  if lower(coalesce(m.result_type,''))='walkover' then
    delete from public.match_data_integrity where match_id=p_match_id;
    return;
  end if;
  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);$to$); elsif strpos(b,$to$  if lower(coalesce(m.result_type,''))='walkover' then
    delete from public.match_data_integrity where match_id=p_match_id;
    return;
  end if;
  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);$to$)=0 then raise exception 'Function changed, review required: private.refresh_match_data_integrity'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='phase8_recalculate_match_stats';
if strpos(b,$from$  SELECT count(*) INTO existing_official$from$)>0 then b:=replace(b,$from$  SELECT count(*) INTO existing_official$from$,$to$  if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then
    return jsonb_build_object('status','NOT_PLAYED','result_type','walkover','player_rows',0,'team_rows',0);
  end if;
  SELECT count(*) INTO existing_official$to$); elsif strpos(b,$to$  if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then
    return jsonb_build_object('status','NOT_PLAYED','result_type','walkover','player_rows',0,'team_rows',0);
  end if;
  SELECT count(*) INTO existing_official$to$)=0 then raise exception 'Function changed, review required: private.phase8_recalculate_match_stats'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.proname='refresh_match_intelligence_v2';
if strpos(b,$from$AS $function$ begin perform private.phase8_recalculate_match_stats(p_match_id); end $function$$from$)>0 then b:=replace(b,$from$AS $function$ begin perform private.phase8_recalculate_match_stats(p_match_id); end $function$$from$,$to$AS $function$ begin
 if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return; end if; perform private.phase8_recalculate_match_stats(p_match_id); end $function$$to$); elsif strpos(b,$to$AS $function$ begin
 if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return; end if; perform private.phase8_recalculate_match_stats(p_match_id); end $function$$to$)=0 then raise exception 'Function changed, review required: private.refresh_match_intelligence_v2'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='recalculate_match_ratings';
if strpos(b,$from$AS $function$ declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop; select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1; insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg); end $function$$from$)>0 then b:=replace(b,$from$AS $function$ declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop; select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1; insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg); end $function$$from$,$to$AS $function$ declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; if lower(coalesce(m.result_type,''))='walkover' then return jsonb_build_object('match_id',p_match_id,'ratings_calculated',0,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop; select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1; insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg); end $function$$to$); elsif strpos(b,$to$AS $function$ declare cfg uuid; p record; countn int:=0; m public.matches%rowtype; candidates jsonb; topid text; toprating numeric; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if; if lower(coalesce(m.result_type,''))='walkover' then return jsonb_build_object('match_id',p_match_id,'ratings_calculated',0,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; for p in select distinct tournament_player_id from public.player_match_records where match_id=p_match_id and tournament_player_id is not null loop perform private.phase9_calculate_one(p_match_id,p.tournament_player_id,cfg); countn:=countn+1; end loop; select coalesce(jsonb_agg(to_jsonb(x) order by x.final_rating desc,x.minutes_played desc,x.tournament_player_id),'[]'::jsonb) into candidates from (select tournament_player_id,final_rating,minutes_played,position_group from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 3) x; select tournament_player_id,final_rating into topid,toprating from public.player_match_ratings where match_id=p_match_id and eligible order by final_rating desc,minutes_played desc,tournament_player_id limit 1; insert into public.match_rating_recommendations(match_id,tournament_id,competition_id,rating_configuration_id,rating_version,recommended_player_id,recommended_rating,candidates,status,updated_at) select m.id,m.tournament_id,m.competition_id,cfg,c.version,topid,toprating,candidates,case when topid is null then 'NO_AWARD' else 'RECOMMENDED' end,now() from public.rating_configurations c where c.id=cfg on conflict(match_id) do update set tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,rating_configuration_id=excluded.rating_configuration_id,rating_version=excluded.rating_version,recommended_player_id=excluded.recommended_player_id,recommended_rating=excluded.recommended_rating,candidates=excluded.candidates,status=case when public.match_rating_recommendations.status in ('CONFIRMED','OVERRIDDEN') then public.match_rating_recommendations.status else excluded.status end,updated_at=now(); return jsonb_build_object('match_id',p_match_id,'ratings_calculated',countn,'recommendation',topid,'recommended_rating',toprating,'configuration_id',cfg); end $function$$to$)=0 then raise exception 'Function changed, review required: public.recalculate_match_ratings'; end if; execute b; end $patch$;

do $patch$ declare b text; begin select pg_get_functiondef(p.oid) into strict b from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='recalculate_player_match_rating';
if strpos(b,$from$AS $function$ declare cfg uuid; r public.player_match_ratings%rowtype; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r); end $function$$from$)>0 then b:=replace(b,$from$AS $function$ declare cfg uuid; r public.player_match_ratings%rowtype; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r); end $function$$from$,$to$AS $function$ declare cfg uuid; r public.player_match_ratings%rowtype; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return jsonb_build_object('match_id',p_match_id,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r); end $function$$to$); elsif strpos(b,$to$AS $function$ declare cfg uuid; r public.player_match_ratings%rowtype; begin if auth.uid() is not null and not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase6_can_read_analysis(p_match_id)) then raise exception 'Permission denied'; end if; if exists(select 1 from public.matches where id=p_match_id and lower(coalesce(result_type,''))='walkover') then return jsonb_build_object('match_id',p_match_id,'status','NOT_PLAYED'); end if; cfg:=p_configuration_id; if cfg is null then select id into cfg from public.rating_configurations where sport='football' and active order by version desc limit 1; end if; if cfg is null then raise exception 'No active rating configuration'; end if; r:=private.phase9_calculate_one(p_match_id,p_tournament_player_id,cfg); return to_jsonb(r); end $function$$to$)=0 then raise exception 'Function changed, review required: public.recalculate_player_match_rating'; end if; execute b; end $patch$;

create or replace function private.football_walkover_v161(p_match_id text,p_absent_team_id text,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; a private.football_match_awards%rowtype; h int; aw int; winner text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found then raise exception 'Match not found'; end if;
 if not private.can_manage_tournament(m.tournament_id) then raise exception 'Tournament organizer permission required'; end if;
 if p_request_id is null then raise exception 'Request identifier required'; end if;
 select * into a from private.football_match_awards where request_id=p_request_id;
 if found then
  if a.match_id<>m.id or a.absent_team_id is distinct from p_absent_team_id or a.reason is distinct from trim(p_reason) or a.revoked_at is not null then raise exception 'Request identifier already used'; end if;
  return jsonb_build_object('match_id',m.id,'award_id',a.id,'result_type','walkover','home_score',a.home_score,'away_score',a.away_score,'repeated',true);
 end if;
 if m.waug_event_id is not null or coalesce(nullif(lower(m.sport),''),(select nullif(lower(sport),'') from public.tournaments where id=m.tournament_id),'football')<>'football'
  or exists(select 1 from public.sport_engine_events where match_id=m.id) then raise exception 'Use the approved sport result workflow for this event'; end if;
 if length(coalesce(trim(p_reason),'')) not between 8 and 2000 then raise exception 'Enter the no-show decision and reason (8 to 2000 characters)'; end if;
 if m.home_team_id is null or m.away_team_id is null or m.home_team_id=m.away_team_id or p_absent_team_id is null or p_absent_team_id not in (m.home_team_id,m.away_team_id) then raise exception 'Select one of the two registered teams as absent'; end if;
 if lower(coalesce(m.status,'')) not in ('scheduled','pending','upcoming') or m.actual_kickoff_at is not null
  or coalesce(m.match_minute,0)<>0 or coalesce(m.match_clock_second,0)<>0 or coalesce(m.home_score,0)<>0 or coalesce(m.away_score,0)<>0
  or coalesce(m.match_clock_running,false) or m.official_verified_lock then raise exception 'Only an unplayed fixture can receive a no-show walkover'; end if;
 if exists(select 1 from public.match_events where match_id=m.id)
  or exists(select 1 from public.player_match_ratings where match_id=m.id)
  or exists(select 1 from public.match_team_statistics_v2 where match_id=m.id)
  or exists(select 1 from public.player_match_records where match_id=m.id and coalesce(evidence_source,'')<>'lineup')
  then raise exception 'This fixture has recorded play or analysis. Resolve it through a reviewed result decision'; end if;
 h:=case when p_absent_team_id=m.away_team_id then 3 else 0 end;
 aw:=3-h; winner:=case when h=3 then m.home_team_id else m.away_team_id end;
 insert into private.football_match_awards(match_id,absent_team_id,winner_team_id,home_score,away_score,reason,actor_id,before_match,request_id)
 values(m.id,p_absent_team_id,winner,h,aw,trim(p_reason),auth.uid(),to_jsonb(m),p_request_id) returning * into a;
 -- Submitted lineups remain as evidence; their derived appearances do not represent play.
 delete from public.player_match_records where match_id=m.id;
 update public.matches set home_score=h,away_score=aw,status='Completed',result_type='walkover',publication_status='PUBLISHED',
  final_score_confirmation_status='CONFIRMED',final_score_confirmed_at=now(),final_score_confirmed_by=auth.uid(),
  official_verified_lock=true,locked=true,result_under_review=false,
  match_period='FULL_TIME',match_minute=0,match_clock_second=0,match_clock_running=false,match_clock_anchor_at=null,
  home_score_pens=null,away_score_pens=null,home_penalty_score=null,away_penalty_score=null,went_to_pens=false,
  home_score_90=null,away_score_90=null,home_score_et=null,away_score_et=null,
  man_of_match_player_id=null,man_of_match_name=null,updated_at=now() where id=m.id;
 return jsonb_build_object('match_id',m.id,'award_id',a.id,'result_type','walkover','home_score',h,'away_score',aw,'played',false);
end $$;
revoke all on function private.football_walkover_v161(text,text,text,uuid) from public,anon;
grant execute on function private.football_walkover_v161(text,text,text,uuid) to authenticated;
create or replace function public.record_match_walkover(p_match_id text,p_absent_team_id text,p_reason text,p_request_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.football_walkover_v161(p_match_id,p_absent_team_id,p_reason,p_request_id);
$$;
revoke all on function public.record_match_walkover(text,text,text,uuid) from public,anon;
grant execute on function public.record_match_walkover(text,text,text,uuid) to authenticated;

create or replace function private.withdraw_walkover_v161(p_match_id text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; b public.matches%rowtype; a private.football_match_awards%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or not private.can_manage_tournament(m.tournament_id) then raise exception 'Tournament organizer permission required'; end if;
 if length(coalesce(trim(p_reason),'')) not between 8 and 2000 then raise exception 'Enter the withdrawal reason (8 to 2000 characters)'; end if;
 select * into a from private.football_match_awards where match_id=m.id and revoked_at is null for update;
 if not found then raise exception 'No active walkover decision'; end if;
 -- Do not silently undo a winner already used in a knockout fixture.
 if exists(select 1 from public.matches n where n.tournament_id=m.tournament_id and n.id<>m.id
   and lower(coalesce(n.stage_type,n.stage,'')||' '||coalesce(n.round_name,'')) ~ 'knock|round of|quarter|semi|final'
   and a.winner_team_id in(n.home_team_id,n.away_team_id)) then
  raise exception 'Knockout fixtures already use this team. Review progression before withdrawing the award';
 end if;
 b:=jsonb_populate_record(null::public.matches,a.before_match);
 update private.football_match_awards set revoked_at=now(),revoked_by=auth.uid(),revoke_reason=trim(p_reason) where id=a.id;
 update public.matches set status=b.status,result_type=b.result_type,home_score=b.home_score,away_score=b.away_score,
  publication_status=b.publication_status,final_score_confirmation_status=b.final_score_confirmation_status,
  final_score_confirmed_at=b.final_score_confirmed_at,final_score_confirmed_by=b.final_score_confirmed_by,
  official_verified_lock=b.official_verified_lock,locked=b.locked,result_under_review=b.result_under_review,
  match_period=b.match_period,match_minute=b.match_minute,match_clock_second=b.match_clock_second,
  match_clock_running=false,match_clock_anchor_at=null,updated_at=now() where id=m.id;
 return jsonb_build_object('match_id',m.id,'status',b.status,'withdrawn',true);
end $$;
revoke all on function private.withdraw_walkover_v161(text,text) from public,anon;
grant execute on function private.withdraw_walkover_v161(text,text) to authenticated;
create or replace function public.withdraw_match_walkover(p_match_id text,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$ select private.withdraw_walkover_v161(p_match_id,p_reason); $$;
revoke all on function public.withdraw_match_walkover(text,text) from public,anon;
grant execute on function public.withdraw_match_walkover(text,text) to authenticated;
notify pgrst,'reload schema';
