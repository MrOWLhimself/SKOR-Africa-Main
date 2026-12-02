set lock_timeout='5s';set statement_timeout='30s';
create or replace view private.football_canonical_records_v161 with(security_invoker=true) as
select distinct on(r.match_id,coalesce(r.tournament_player_id,r.profile_id,r.player_name)) r.*
from public.player_match_records r where coalesce(r.verification_status,'')<>'disputed'
order by r.match_id,coalesce(r.tournament_player_id,r.profile_id,r.player_name),case when r.evidence_source='phase8_derived' then 0 else 1 end,coalesce(r.calculation_version,0) desc,r.last_calculated_at desc nulls last,r.updated_at desc nulls last,r.id desc;
revoke all on private.football_canonical_records_v161 from public,anon,authenticated;
create or replace function private.football_elapsed_minutes_v161(m public.matches) returns int language sql stable set search_path='' as $$
 select case when lower(coalesce(m.result_type,''))='walkover' or lower(coalesce(m.status,'')) in('scheduled','pending','upcoming','cancelled','postponed') then 0
 when lower(coalesce(m.status,'')) in('completed','finished','ended','closed','ft','full_time') then greatest(coalesce(m.match_minute,0),coalesce(m.period_duration_minutes,45)*coalesce(m.regulation_periods,2))
 else greatest(0,coalesce(m.match_minute,0)+case when m.match_clock_running and m.match_clock_anchor_at is not null then floor(extract(epoch from(now()-m.match_clock_anchor_at))/60)::int else 0 end) end;
$$;
revoke all on function private.football_elapsed_minutes_v161(public.matches) from public,anon,authenticated;
-- Reconstructed pre-match sheets must not manufacture minutes or confirmed appearances.
do $patch$ declare b text; begin
 select pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure) into b;
 b:=replace(b,'v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2)','private.football_elapsed_minutes_v161(v_match)');
 b:=replace(b,'from public.player_match_records'||chr(10)||'    where tournament_player_id','from private.football_canonical_records_v161'||chr(10)||'    where tournament_player_id');
 b:=replace(b,'from public.player_match_records'||chr(10)||'    where profile_id','from private.football_canonical_records_v161'||chr(10)||'    where profile_id');
 b:=replace(b,'  -- Aggregate totals, but write only when values differ.', $new$
  update public.player_match_records r set minutes_played=least(coalesce(r.minutes_played,0),greatest(0,private.football_elapsed_minutes_v161(v_match)-coalesce(r.entered_minute,0))),
   appearance_confirmed=case when r.evidence_source in('lineup','team_sheet') then v_match.actual_kickoff_at is not null or lower(v_match.status) in('live','completed','finished','ended','closed') else r.appearance_confirmed end
  where r.match_id=p_match_id and r.evidence_source in('lineup','team_sheet','substitution');
  -- Aggregate totals, but write only when values differ.$new$);
 execute b;
end $patch$;
-- Clean sheets require confirmed participation. No fantasy-game minimum-minute rule is assumed.
do $patch$ declare b text; begin select pg_get_functiondef('public.recalculate_tournament_player_advanced_stats(text)'::regprocedure) into b;
 b:=replace(b,$old$where lower(coalesce(m.result_type,''))<>'walkover' and m.tournament_id=p.tournament_id and$old$, $new$where lower(coalesce(m.result_type,''))<>'walkover' and exists(select 1 from private.football_canonical_records_v161 r where r.match_id=m.id and r.tournament_player_id=p.id and (r.appearance_confirmed or r.appearance) and coalesce(r.minutes_played,0)>0) and m.tournament_id=p.tournament_id and$new$);execute b;end $patch$;
create or replace function private.phase8_recalculate_match_stats(p_match_id text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; n int; tm text; cov jsonb; ledger jsonb; players int;
begin
 select * into m from public.matches where id=p_match_id for update;if not found then raise exception 'Match not found';end if;
 if m.waug_event_id is not null then return jsonb_build_object('status','SOURCE_MANAGED');end if;
 if lower(coalesce(m.result_type,''))='walkover' then return jsonb_build_object('status','NOT_PLAYED','result_type','walkover','player_rows',0,'team_rows',0);end if;
 if exists(select 1 from public.match_team_statistics_v2 where match_id=p_match_id and coverage_level='OFFICIAL_SOURCE') then return jsonb_build_object('status','CURRENT','protected',true,'coverage_level','OFFICIAL_SOURCE');end if;
 if m.actual_kickoff_at is null and lower(coalesce(m.status,'')) not in('live','completed','finished','ended','closed','ft') then return jsonb_build_object('status','NOT_STARTED');end if;
 if m.actual_kickoff_at is null and not exists(select 1 from public.match_events where match_id=m.id and player_id is not null and private.event_is_verified(status)) then return jsonb_build_object('status','INSUFFICIENT_EVIDENCE');end if;
 perform private.rebuild_player_match_records(p_match_id);
 -- Count accepted official events only. Provisional analyst worksheets retain their existing visibility.
 update public.player_match_records r set
  goals=(select count(*) from public.match_events e where e.match_id=m.id and e.player_id in(r.tournament_player_id,r.profile_id) and e.event_type in('goal','penalty_goal') and private.event_is_verified(e.status) and upper(coalesce(e.period,'')) not in('PENALTIES','PENALTY_SHOOTOUT')),
  assists=(select count(*) from public.match_events e where e.match_id=m.id and e.player_id in(r.tournament_player_id,r.profile_id) and e.event_type='assist' and private.event_is_verified(e.status)),
  own_goals=(select count(*) from public.match_events e where e.match_id=m.id and e.player_id in(r.tournament_player_id,r.profile_id) and e.event_type='own_goal' and private.event_is_verified(e.status)),
  yellow_cards=(select count(*) from public.match_events e where e.match_id=m.id and e.player_id in(r.tournament_player_id,r.profile_id) and e.event_type in('yellow_card','second_yellow_red','second_yellow') and private.event_is_verified(e.status)),
  red_cards=(select count(*) from public.match_events e where e.match_id=m.id and e.player_id in(r.tournament_player_id,r.profile_id) and e.event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(e.status)),
  calculation_status='CURRENT',calculation_version=161,last_calculated_at=now()
 where r.match_id=m.id;
 select count(*) into n from public.match_events where match_id=m.id and private.event_is_verified(status);
 ledger:=private.phase10_score_from_events(m.id);
 cov:=jsonb_build_object('official',true,'source','accepted_match_events','analysis',false,'available',jsonb_build_array('goals','yellow_cards','red_cards'),'score_reconciles',(ledger->>'home')::int=coalesce(m.home_score,0) and (ledger->>'away')::int=coalesce(m.away_score,0));
 foreach tm in array array[m.home_team_id,m.away_team_id] loop
  insert into public.match_team_statistics_v2(match_id,tournament_id,competition_id,team_id,goals,yellow_cards,red_cards,coverage_level,coverage,calculation_version,calculation_status,official_event_count_used,last_calculated_at)
  values(m.id,m.tournament_id,m.competition_id,tm,case when tm=m.home_team_id then (ledger->>'home')::int else (ledger->>'away')::int end,
   (select count(*) from public.match_events where match_id=m.id and team_id=tm and event_type in('yellow_card','second_yellow_red','second_yellow') and private.event_is_verified(status)),
   (select count(*) from public.match_events where match_id=m.id and team_id=tm and event_type in('red_card','second_yellow_red','second_yellow') and private.event_is_verified(status)),
   'BASIC',cov,161,'CURRENT',n,now())
  on conflict(match_id,team_id) do update set goals=excluded.goals,yellow_cards=excluded.yellow_cards,red_cards=excluded.red_cards,coverage_level='BASIC',coverage=excluded.coverage,calculation_status='CURRENT',calculation_version=161,official_event_count_used=n,last_calculated_at=now(),updated_at=now();
 end loop;
 select count(*) into players from private.football_canonical_records_v161 where match_id=m.id;
 insert into public.match_statistics_state(match_id,tournament_id,competition_id,coverage_level,coverage,calculation_status,calculation_version,official_event_count_used,player_rows,team_rows,last_calculated_at)
 values(m.id,m.tournament_id,m.competition_id,'BASIC',cov,'CURRENT',161,n,players,2,now()) on conflict(match_id) do update set coverage_level='BASIC',coverage=excluded.coverage,calculation_status='CURRENT',calculation_version=161,official_event_count_used=n,player_rows=players,team_rows=2,last_calculated_at=now(),last_error=null,updated_at=now();
 if m.tournament_id is not null then perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);end if;
 for tm in select id from public.tournament_players where tournament_id=m.tournament_id and team_id in(m.home_team_id,m.away_team_id) and lower(coalesce(position,'')) in('gk','goalkeeper','keeper') loop perform public.recalculate_tournament_player_advanced_stats(tm);end loop;
 return jsonb_build_object('status','CURRENT','coverage_level','BASIC','official_events',n,'player_rows',players,'team_rows',2,'score_reconciles',cov->'score_reconciles');
end $$;
-- Use the correct goal ledger for normal goals, penalties and own goals when closing a match.
do $patch$ declare b text; begin select pg_get_functiondef('public.get_match_close_integrity(text)'::regprocedure) into b;
 b:=replace(b,'  score_ok :=', $new$  home_goals:=(private.phase10_score_from_events(p_match_id)->>'home')::int;
  away_goals:=(private.phase10_score_from_events(p_match_id)->>'away')::int;
  score_ok :=$new$);execute b;end $patch$;
-- Refresh basic statistics before assigning ratings at Full Time.
do $patch$ declare b text; begin select pg_get_functiondef('public.core_full_time_publish_v1(text,uuid)'::regprocedure) into b;
 b:=replace(b,'  begin rating_result :=', '  perform private.phase8_recalculate_match_stats(p_match_id);'||chr(10)||'  begin rating_result :=');execute b;end $patch$;
