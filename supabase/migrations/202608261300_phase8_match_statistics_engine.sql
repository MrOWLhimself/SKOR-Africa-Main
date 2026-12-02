-- SKOR Africa Phase 8: deterministic match statistics aggregation
-- Sources: match_events (official), match_analysis_events (analytical), match_player_participation (minutes/appearance).

-- Reuse player_match_records and match_team_statistics_v2 as the stored derived match-stat layer.
alter table public.player_match_records
  add column if not exists appearance boolean not null default false,
  add column if not exists second_yellows integer not null default 0,
  add column if not exists shots_off_target integer,
  add column if not exists shots_blocked integer,
  add column if not exists shots_woodwork integer,
  add column if not exists big_chances integer,
  add column if not exists big_chances_scored integer,
  add column if not exists long_passes_attempted integer,
  add column if not exists long_pass_accuracy numeric(6,2),
  add column if not exists final_third_passes integer,
  add column if not exists passes_into_penalty_area integer,
  add column if not exists through_balls integer,
  add column if not exists crosses_attempted integer,
  add column if not exists cross_accuracy numeric(6,2),
  add column if not exists dribble_success_rate numeric(6,2),
  add column if not exists ground_duels integer,
  add column if not exists ground_duels_won integer,
  add column if not exists ground_duel_success_rate numeric(6,2),
  add column if not exists aerial_duels integer,
  add column if not exists aerial_duels_won integer,
  add column if not exists aerial_duel_success_rate numeric(6,2),
  add column if not exists offensive_duels integer,
  add column if not exists offensive_duels_won integer,
  add column if not exists defensive_duels integer,
  add column if not exists defensive_duels_won integer,
  add column if not exists tackle_success_rate numeric(6,2),
  add column if not exists recoveries integer,
  add column if not exists pressures integer,
  add column if not exists successful_pressures integer,
  add column if not exists pressure_success_rate numeric(6,2),
  add column if not exists ball_wins integer,
  add column if not exists errors integer,
  add column if not exists errors_leading_to_shot integer,
  add column if not exists errors_leading_to_goal integer,
  add column if not exists possession_losses integer,
  add column if not exists penalties_won integer,
  add column if not exists penalties_conceded integer,
  add column if not exists shots_on_target_faced integer,
  add column if not exists save_percentage numeric(6,2),
  add column if not exists penalties_faced integer,
  add column if not exists claims integer,
  add column if not exists punches integer,
  add column if not exists distributions_attempted integer,
  add column if not exists distributions_completed integer,
  add column if not exists distribution_accuracy numeric(6,2),
  add column if not exists coverage_level text not null default 'BASIC',
  add column if not exists coverage jsonb not null default '{}'::jsonb,
  add column if not exists calculation_version integer not null default 8,
  add column if not exists calculation_status text not null default 'STALE',
  add column if not exists official_event_count_used integer not null default 0,
  add column if not exists analysis_event_count_used integer not null default 0,
  add column if not exists last_calculated_at timestamptz;

-- Advanced fields must distinguish "tracked zero" from "not tracked".
alter table public.player_match_records
  alter column shots drop not null, alter column shots drop default,
  alter column shots_on_target drop not null, alter column shots_on_target drop default,
  alter column big_chances_created drop not null, alter column big_chances_created drop default,
  alter column big_chances_missed drop not null, alter column big_chances_missed drop default,
  alter column passes_attempted drop not null, alter column passes_attempted drop default,
  alter column passes_completed drop not null, alter column passes_completed drop default,
  alter column passes_failed drop not null, alter column passes_failed drop default,
  alter column key_passes drop not null, alter column key_passes drop default,
  alter column progressive_passes drop not null, alter column progressive_passes drop default,
  alter column long_passes_completed drop not null, alter column long_passes_completed drop default,
  alter column crosses_completed drop not null, alter column crosses_completed drop default,
  alter column dribbles_attempted drop not null, alter column dribbles_attempted drop default,
  alter column dribbles_completed drop not null, alter column dribbles_completed drop default,
  alter column tackles_attempted drop not null, alter column tackles_attempted drop default,
  alter column tackles_won drop not null, alter column tackles_won drop default,
  alter column interceptions drop not null, alter column interceptions drop default,
  alter column clearances drop not null, alter column clearances drop default,
  alter column blocks drop not null, alter column blocks drop default,
  alter column fouls_committed drop not null, alter column fouls_committed drop default,
  alter column fouls_won drop not null, alter column fouls_won drop default,
  alter column offsides drop not null, alter column offsides drop default,
  alter column goalkeeper_saves drop not null, alter column goalkeeper_saves drop default;

alter table public.match_team_statistics_v2
  add column if not exists shots_off_target integer,
  add column if not exists shots_blocked integer,
  add column if not exists shots_woodwork integer,
  add column if not exists big_chances integer,
  add column if not exists big_chances_scored integer,
  add column if not exists big_chances_missed integer,
  add column if not exists progressive_passes integer,
  add column if not exists through_balls integer,
  add column if not exists final_third_passes integer,
  add column if not exists passes_into_penalty_area integer,
  add column if not exists long_passes_attempted integer,
  add column if not exists long_passes_completed integer,
  add column if not exists long_pass_accuracy numeric(6,2),
  add column if not exists crosses_attempted integer,
  add column if not exists crosses_completed integer,
  add column if not exists cross_accuracy numeric(6,2),
  add column if not exists dribbles_attempted integer,
  add column if not exists dribbles_successful integer,
  add column if not exists dribble_success_rate numeric(6,2),
  add column if not exists ground_duels integer,
  add column if not exists ground_duels_won integer,
  add column if not exists ground_duel_success_rate numeric(6,2),
  add column if not exists aerial_duels integer,
  add column if not exists aerial_duels_won integer,
  add column if not exists aerial_duel_success_rate numeric(6,2),
  add column if not exists tackles integer,
  add column if not exists tackle_success_rate numeric(6,2),
  add column if not exists recoveries integer,
  add column if not exists pressures integer,
  add column if not exists successful_pressures integer,
  add column if not exists pressure_success_rate numeric(6,2),
  add column if not exists ball_wins integer,
  add column if not exists errors integer,
  add column if not exists errors_leading_to_shot integer,
  add column if not exists errors_leading_to_goal integer,
  add column if not exists possession_losses integer,
  add column if not exists coverage_level text not null default 'BASIC',
  add column if not exists coverage jsonb not null default '{}'::jsonb,
  add column if not exists calculation_version integer not null default 8,
  add column if not exists calculation_status text not null default 'STALE',
  add column if not exists official_event_count_used integer not null default 0,
  add column if not exists analysis_event_count_used integer not null default 0,
  add column if not exists last_calculated_at timestamptz;

alter table public.match_team_statistics_v2
  alter column shots drop not null, alter column shots drop default,
  alter column shots_on_target drop not null, alter column shots_on_target drop default,
  alter column passes_attempted drop not null, alter column passes_attempted drop default,
  alter column passes_completed drop not null, alter column passes_completed drop default,
  alter column key_passes drop not null, alter column key_passes drop default,
  alter column tackles_won drop not null, alter column tackles_won drop default,
  alter column interceptions drop not null, alter column interceptions drop default,
  alter column clearances drop not null, alter column clearances drop default,
  alter column blocks drop not null, alter column blocks drop default,
  alter column fouls drop not null, alter column fouls drop default,
  alter column saves drop not null, alter column saves drop default,
  alter column offsides drop not null, alter column offsides drop default;

create table if not exists public.match_statistics_state (
  match_id text primary key references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  coverage_level text not null default 'BASIC',
  coverage jsonb not null default '{}'::jsonb,
  calculation_status text not null default 'NOT_CALCULATED' check (calculation_status in ('NOT_CALCULATED','CALCULATING','CURRENT','STALE','FAILED')),
  calculation_version integer not null default 8,
  official_event_count_used integer not null default 0,
  analysis_event_count_used integer not null default 0,
  player_rows integer not null default 0,
  team_rows integer not null default 0,
  anomaly_count integer not null default 0,
  last_calculated_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.match_statistics_anomalies (
  id uuid primary key default gen_random_uuid(),
  anomaly_key text not null unique,
  match_id text not null references public.matches(id) on delete cascade,
  severity text not null default 'WARNING' check (severity in ('INFO','WARNING','BLOCKING')),
  anomaly_type text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'OPEN' check (status in ('OPEN','RESOLVED','DISMISSED')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_phase8_analysis_match_live on public.match_analysis_events(match_id, player_id, team_id, event_type) where deleted_at is null;
create index if not exists idx_phase8_official_match_type on public.match_events(match_id,event_type,status);
create index if not exists idx_phase8_participation_match_player on public.match_player_participation(match_id,tournament_player_id,player_id);
create index if not exists idx_phase8_player_match_lookup on public.player_match_records(match_id,tournament_player_id,profile_id);

create table if not exists private.match_statistics_refresh_queue (
  match_id text primary key references public.matches(id) on delete cascade,
  queued_at timestamptz not null default now(),
  reason text,
  attempts integer not null default 0,
  last_error text
);

alter table public.match_statistics_state enable row level security;
alter table public.match_statistics_anomalies enable row level security;

drop policy if exists phase8_stats_state_read on public.match_statistics_state;
create policy phase8_stats_state_read on public.match_statistics_state for select to authenticated using (
  private.can_manage_match(match_id) or private.phase6_can_analyze_match(match_id,false)
);
drop policy if exists phase8_anomaly_read on public.match_statistics_anomalies;
create policy phase8_anomaly_read on public.match_statistics_anomalies for select to authenticated using (
  private.can_manage_match(match_id) or private.phase6_can_analyze_match(match_id,false)
);
grant select on public.match_statistics_state, public.match_statistics_anomalies to authenticated;

-- Keep normal clients read-only on derived rows. Existing public read policies remain for currently public match/team data.
revoke insert,update,delete on public.player_match_records from anon,authenticated;
revoke insert,update,delete on public.match_team_statistics_v2 from anon,authenticated;

create or replace function private.phase8_match_duration_seconds(p_match_id text)
returns integer language sql stable security definer set search_path='' as $$
  select greatest(0,
    case
      when m.match_period='FULL_TIME' and m.match_minute is not null then (m.match_minute*60+coalesce(m.match_clock_second,0))
      when m.actual_full_time_at is not null and m.actual_kickoff_at is not null then extract(epoch from (m.actual_full_time_at-m.actual_kickoff_at))::int
      else coalesce(m.period_duration_minutes,45)*coalesce(m.regulation_periods,2)*60
    end)
  from public.matches m where m.id=p_match_id;
$$;

create or replace function private.phase8_player_minutes(p public.match_player_participation, p_duration_seconds integer)
returns integer language plpgsql immutable as $$
declare s integer; e integer;
begin
  if not coalesce(p.appearance_confirmed,false) and not coalesce(p.started,false) and p.entered_minute is null then return 0; end if;
  s := case when p.started then 0 else coalesce(p.entered_minute,0)*60+coalesce(p.entered_second,0) end;
  e := p_duration_seconds;
  if p.exited_minute is not null then e:=least(e,p.exited_minute*60+coalesce(p.exited_second,0)); end if;
  if p.sent_off_minute is not null then e:=least(e,p.sent_off_minute*60); end if;
  return greatest(0,ceil(greatest(0,e-s)/60.0)::int);
end $$;

create or replace function private.phase8_coverage(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
with a as (
 select
   count(*) filter(where deleted_at is null) total,
   bool_or(event_category='PASSING') filter(where deleted_at is null) passing,
   bool_or(event_category='ATTACK') filter(where deleted_at is null) attack,
   bool_or(event_category='DUELS') filter(where deleted_at is null) duels,
   bool_or(event_category='DEFENCE') filter(where deleted_at is null) defence,
   bool_or(event_category='GOALKEEPING') filter(where deleted_at is null) goalkeeping,
   bool_or(event_category='ERRORS') filter(where deleted_at is null) errors
 from public.match_analysis_events where match_id=p_match_id
)
select jsonb_build_object(
 'official',true,'analysis',coalesce(total,0)>0,'passing',coalesce(passing,false),'attack',coalesce(attack,false),
 'duels',coalesce(duels,false),'defence',coalesce(defence,false),'goalkeeping',coalesce(goalkeeping,false),'errors',coalesce(errors,false)
) from a;
$$;

create or replace function private.phase8_recalculate_match_stats(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype; cov jsonb; level text; dur integer; off_count integer; ana_count integer; player_count integer; team_count integer; anomalies integer;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  cov:=private.phase8_coverage(p_match_id);
  level:=case when coalesce((cov->>'analysis')::boolean,false) then 'ADVANCED' else 'BASIC' end;
  dur:=coalesce(private.phase8_match_duration_seconds(p_match_id),5400);
  select count(*) into off_count from public.match_events where match_id=p_match_id and private.event_is_verified(status);
  select count(*) into ana_count from public.match_analysis_events where match_id=p_match_id and deleted_at is null;

  insert into public.match_statistics_state(match_id,tournament_id,competition_id,coverage_level,coverage,calculation_status,calculation_version)
  values(p_match_id,m.tournament_id,m.competition_id,level,cov,'CALCULATING',8)
  on conflict(match_id) do update set coverage_level=excluded.coverage_level,coverage=excluded.coverage,calculation_status='CALCULATING',last_error=null,updated_at=now();

  -- Ensure one derived row for every locked-lineup participant. Unused substitutes stay appearance=false, minutes=0.
  insert into public.player_match_records(record_key,match_id,tournament_id,competition_id,season_id,team_id,tournament_player_id,profile_id,player_name,is_starter,appearance,appearance_confirmed,entered_minute,exited_minute,minutes_played,evidence_source,verification_status,confidence,source_ids,coverage_level,coverage,calculation_version,calculation_status,last_calculated_at)
  select
    'phase8:'||p_match_id||':'||mp.lineup_player_id,
    p_match_id,m.tournament_id,m.competition_id,m.season_id,mp.team_id,mp.tournament_player_id,tp.profile_id,coalesce(mp.display_name,tp.display_name,'Unknown player'),
    mp.started,
    (mp.started or mp.entered_minute is not null or mp.appearance_confirmed),
    (mp.started or mp.entered_minute is not null or mp.appearance_confirmed),
    case when mp.started then 0 else mp.entered_minute end,
    coalesce(mp.exited_minute,mp.sent_off_minute),
    private.phase8_player_minutes(mp,dur),
    'phase8_derived','provisional',100,jsonb_build_array(mp.lineup_player_id),level,cov,8,'CALCULATING',now()
  from public.match_player_participation mp
  left join public.tournament_players tp on tp.id=mp.tournament_player_id
  where mp.match_id=p_match_id
  on conflict(record_key) do update set
    team_id=excluded.team_id,tournament_player_id=excluded.tournament_player_id,profile_id=excluded.profile_id,player_name=excluded.player_name,
    is_starter=excluded.is_starter,appearance=excluded.appearance,appearance_confirmed=excluded.appearance_confirmed,entered_minute=excluded.entered_minute,
    exited_minute=excluded.exited_minute,minutes_played=excluded.minutes_played,coverage_level=excluded.coverage_level,coverage=excluded.coverage,
    calculation_version=8,calculation_status='CALCULATING',last_calculated_at=now(),updated_at=now();

  -- Remove obsolete phase8-derived rows if participation was corrected away.
  delete from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:%'
    and not exists(select 1 from public.match_player_participation mp where mp.match_id=p_match_id and r.record_key='phase8:'||p_match_id||':'||mp.lineup_player_id);

  -- Official counts only from match_events. This prevents linked analytical GOAL shots/ASSIST qualifiers from double-counting.
  update public.player_match_records r set
    goals=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal') and e.player_id in (r.tournament_player_id,r.profile_id)),
    assists=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='assist' and e.player_id in (r.tournament_player_id,r.profile_id)),
    own_goals=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='own_goal' and e.player_id in (r.tournament_player_id,r.profile_id)),
    yellow_cards=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='yellow_card' and e.player_id in (r.tournament_player_id,r.profile_id)),
    second_yellows=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('second_yellow','second_yellow_red') and e.player_id in (r.tournament_player_id,r.profile_id)),
    red_cards=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='red_card' and e.player_id in (r.tournament_player_id,r.profile_id)),
    penalties_scored=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='penalty_goal' and e.player_id in (r.tournament_player_id,r.profile_id)),
    penalties_missed=(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type='penalty_miss' and e.player_id in (r.tournament_player_id,r.profile_id)),
    starts=case when r.is_starter and r.appearance then 1 else 0 end,
    substitute_appearances=case when r.appearance and not r.is_starter then 1 else 0 end,
    rating=null,rating_confidence='no_rating',stat_version=8
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Analytical player metrics. Fields remain NULL when that category was not captured for the match.
  update public.player_match_records r set
    shots=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT') end,
    shots_on_target=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome in ('GOAL','SAVED')) end,
    shots_off_target=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='OFF_TARGET') end,
    shots_blocked=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='BLOCKED') end,
    shots_woodwork=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='WOODWORK') end,
    big_chances=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    big_chances_scored=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome='GOAL' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    big_chances_missed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SHOT' and a.outcome<>'GOAL' and 'BIG_CHANCE'=any(a.qualifiers)) end,
    passes_attempted=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS') end,
    passes_completed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and a.outcome='COMPLETED') end,
    passes_failed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and coalesce(a.outcome,'')<>'COMPLETED') end,
    key_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'KEY_PASS'=any(a.qualifiers)) end,
    progressive_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'PROGRESSIVE'=any(a.qualifiers)) end,
    through_balls=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'THROUGH_BALL'=any(a.qualifiers)) end,
    final_third_passes=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'FINAL_THIRD'=any(a.qualifiers)) end,
    passes_into_penalty_area=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'INTO_PENALTY_AREA'=any(a.qualifiers)) end,
    long_passes_attempted=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and 'LONG'=any(a.qualifiers)) end,
    long_passes_completed=case when (cov->>'passing')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PASS' and a.outcome='COMPLETED' and 'LONG'=any(a.qualifiers)) end,
    crosses_attempted=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CROSS') end,
    crosses_completed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CROSS' and a.outcome='COMPLETED') end,
    dribbles_attempted=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DRIBBLE') end,
    dribbles_completed=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DRIBBLE' and a.outcome='SUCCESSFUL') end,
    ground_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='GROUND_DUEL') end,
    ground_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='GROUND_DUEL' and a.outcome='WON') end,
    aerial_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='AERIAL_DUEL') end,
    aerial_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='AERIAL_DUEL' and a.outcome='WON') end,
    offensive_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFENSIVE_DUEL') end,
    offensive_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFENSIVE_DUEL' and a.outcome='WON') end,
    defensive_duels=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DEFENSIVE_DUEL') end,
    defensive_duels_won=case when (cov->>'duels')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DEFENSIVE_DUEL' and a.outcome='WON') end,
    tackles_attempted=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='TACKLE') end,
    tackles_won=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='TACKLE' and a.outcome='WON') end,
    interceptions=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='INTERCEPTION') end,
    clearances=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='CLEARANCE') end,
    blocks=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type in ('BLOCK','BLOCKED_SHOT','BLOCKED_CROSS')) end,
    recoveries=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='RECOVERY') end,
    pressures=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PRESSURE') end,
    successful_pressures=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PRESSURE' and a.outcome='SUCCESSFUL') end,
    ball_wins=case when (cov->>'defence')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='BALL_WON') end,
    errors=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR') end,
    errors_leading_to_shot=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR' and 'LEADING_TO_SHOT'=any(a.qualifiers)) end,
    errors_leading_to_goal=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='ERROR' and 'LEADING_TO_GOAL'=any(a.qualifiers)) end,
    possession_losses=case when (cov->>'errors')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='POSSESSION_LOSS') end,
    fouls_won=case when exists(select 1 from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='FOUL_WON') then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='FOUL_WON') end,
    offsides=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='OFFSIDE') end,
    penalties_won=case when (cov->>'attack')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PENALTY_WON') end,
    goalkeeper_saves=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='SAVE') end,
    claims=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type in ('CATCH','HIGH_CLAIM','CROSS_CLAIM')) end,
    punches=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='PUNCH') end,
    distributions_attempted=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DISTRIBUTION') end,
    distributions_completed=case when (cov->>'goalkeeping')::boolean then (select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.player_id in (r.tournament_player_id,r.profile_id) and a.event_type='DISTRIBUTION' and a.outcome='SUCCESSFUL') end,
    coverage_level=level,coverage=cov,official_event_count_used=off_count,analysis_event_count_used=ana_count,calculation_version=8,calculation_status='CURRENT',last_calculated_at=now(),updated_at=now()
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Ratios and goalkeeper conceded attribution. Woodwork is explicitly NOT on target.
  update public.player_match_records r set
    pass_accuracy=case when r.passes_attempted is null then null when r.passes_attempted=0 then null else round(100.0*r.passes_completed/r.passes_attempted,2) end,
    long_pass_accuracy=case when r.long_passes_attempted is null then null when r.long_passes_attempted=0 then null else round(100.0*r.long_passes_completed/r.long_passes_attempted,2) end,
    cross_accuracy=case when r.crosses_attempted is null then null when r.crosses_attempted=0 then null else round(100.0*r.crosses_completed/r.crosses_attempted,2) end,
    dribble_success_rate=case when r.dribbles_attempted is null then null when r.dribbles_attempted=0 then null else round(100.0*r.dribbles_completed/r.dribbles_attempted,2) end,
    ground_duel_success_rate=case when r.ground_duels is null then null when r.ground_duels=0 then null else round(100.0*r.ground_duels_won/r.ground_duels,2) end,
    aerial_duel_success_rate=case when r.aerial_duels is null then null when r.aerial_duels=0 then null else round(100.0*r.aerial_duels_won/r.aerial_duels,2) end,
    tackle_success_rate=case when r.tackles_attempted is null then null when r.tackles_attempted=0 then null else round(100.0*r.tackles_won/r.tackles_attempted,2) end,
    tackle_success=case when r.tackles_attempted is null then null when r.tackles_attempted=0 then null else round(100.0*r.tackles_won/r.tackles_attempted,2) end,
    pressure_success_rate=case when r.pressures is null then null when r.pressures=0 then null else round(100.0*r.successful_pressures/r.pressures,2) end,
    distribution_accuracy=case when r.distributions_attempted is null then null when r.distributions_attempted=0 then null else round(100.0*r.distributions_completed/r.distributions_attempted,2) end
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Goals conceded are assigned only to an active goalkeeper at the official goal match-time.
  update public.player_match_records r set goals_conceded=(
    select count(*) from public.match_events e
    where e.match_id=p_match_id and private.event_is_verified(e.status) and e.event_type in ('goal','penalty_goal','own_goal')
      and e.team_id<>r.team_id and exists(
        select 1 from public.match_player_participation mp where mp.match_id=p_match_id and mp.team_id=r.team_id and mp.is_goalkeeper=true
          and mp.tournament_player_id=r.tournament_player_id
          and (mp.started or mp.entered_minute is not null)
          and (coalesce(e.minute,0)*60+coalesce(e.event_second,0)) >= (case when mp.started then 0 else coalesce(mp.entered_minute,0)*60+coalesce(mp.entered_second,0) end)
          and (mp.exited_minute is null or (coalesce(e.minute,0)*60+coalesce(e.event_second,0)) < mp.exited_minute*60+coalesce(mp.exited_second,0))
          and (mp.sent_off_minute is null or coalesce(e.minute,0)<mp.sent_off_minute)
      )
  ) where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and exists(select 1 from public.match_player_participation mp where mp.match_id=p_match_id and mp.tournament_player_id=r.tournament_player_id and mp.is_goalkeeper=true);

  update public.player_match_records r set
    shots_on_target_faced=case when r.goalkeeper_saves is null then null else coalesce(r.goalkeeper_saves,0)+coalesce(r.goals_conceded,0) end,
    save_percentage=case when r.goalkeeper_saves is null then null when coalesce(r.goalkeeper_saves,0)+coalesce(r.goals_conceded,0)=0 then null else round(100.0*r.goalkeeper_saves/(r.goalkeeper_saves+r.goals_conceded),2) end
  where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%';

  -- Team rows are deterministic sums of player analytical metrics plus official team facts.
  insert into public.match_team_statistics_v2(match_id,tournament_id,competition_id,team_id,goals,yellow_cards,red_cards,coverage_level,coverage,calculation_version,calculation_status,official_event_count_used,analysis_event_count_used,last_calculated_at)
  select p_match_id,m.tournament_id,m.competition_id,t.team_id,
    case when t.team_id=m.home_team_id then coalesce(m.home_score,0) else coalesce(m.away_score,0) end,
    (select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.team_id=t.team_id and e.event_type='yellow_card'),
    (select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status) and e.team_id=t.team_id and e.event_type in ('red_card','second_yellow','second_yellow_red')),
    level,cov,8,'CALCULATING',off_count,ana_count,now()
  from (values(m.home_team_id),(m.away_team_id)) t(team_id) where t.team_id is not null
  on conflict(match_id,team_id) do update set goals=excluded.goals,yellow_cards=excluded.yellow_cards,red_cards=excluded.red_cards,coverage_level=excluded.coverage_level,coverage=excluded.coverage,calculation_version=8,calculation_status='CALCULATING',official_event_count_used=excluded.official_event_count_used,analysis_event_count_used=excluded.analysis_event_count_used,last_calculated_at=now();

  update public.match_team_statistics_v2 t set
    shots=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_on_target=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_on_target),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_off_target=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_off_target),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_blocked=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_blocked),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    shots_woodwork=case when (cov->>'attack')::boolean then (select coalesce(sum(r.shots_woodwork),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_attempted=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_completed=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    key_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.key_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    progressive_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.progressive_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    through_balls=case when (cov->>'passing')::boolean then (select coalesce(sum(r.through_balls),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    final_third_passes=case when (cov->>'passing')::boolean then (select coalesce(sum(r.final_third_passes),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    passes_into_penalty_area=case when (cov->>'passing')::boolean then (select coalesce(sum(r.passes_into_penalty_area),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    long_passes_attempted=case when (cov->>'passing')::boolean then (select coalesce(sum(r.long_passes_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    long_passes_completed=case when (cov->>'passing')::boolean then (select coalesce(sum(r.long_passes_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    crosses_attempted=case when (cov->>'attack')::boolean then (select coalesce(sum(r.crosses_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    crosses_completed=case when (cov->>'attack')::boolean then (select coalesce(sum(r.crosses_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    dribbles_attempted=case when (cov->>'attack')::boolean then (select coalesce(sum(r.dribbles_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    dribbles_successful=case when (cov->>'attack')::boolean then (select coalesce(sum(r.dribbles_completed),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    ground_duels=case when (cov->>'duels')::boolean then (select coalesce(sum(r.ground_duels),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    ground_duels_won=case when (cov->>'duels')::boolean then (select coalesce(sum(r.ground_duels_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    aerial_duels=case when (cov->>'duels')::boolean then (select coalesce(sum(r.aerial_duels),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    aerial_duels_won=case when (cov->>'duels')::boolean then (select coalesce(sum(r.aerial_duels_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    tackles=case when (cov->>'defence')::boolean then (select coalesce(sum(r.tackles_attempted),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    tackles_won=case when (cov->>'defence')::boolean then (select coalesce(sum(r.tackles_won),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    interceptions=case when (cov->>'defence')::boolean then (select coalesce(sum(r.interceptions),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    clearances=case when (cov->>'defence')::boolean then (select coalesce(sum(r.clearances),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    blocks=case when (cov->>'defence')::boolean then (select coalesce(sum(r.blocks),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    recoveries=case when (cov->>'defence')::boolean then (select coalesce(sum(r.recoveries),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    pressures=case when (cov->>'defence')::boolean then (select coalesce(sum(r.pressures),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    successful_pressures=case when (cov->>'defence')::boolean then (select coalesce(sum(r.successful_pressures),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors_leading_to_shot=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors_leading_to_shot),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    errors_leading_to_goal=case when (cov->>'errors')::boolean then (select coalesce(sum(r.errors_leading_to_goal),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    saves=case when (cov->>'goalkeeping')::boolean then (select coalesce(sum(r.goalkeeper_saves),0) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id) end,
    calculation_status='CURRENT',last_calculated_at=now(),updated_at=now()
  where t.match_id=p_match_id;

  update public.match_team_statistics_v2 t set
    pass_accuracy=case when t.passes_attempted is null or t.passes_attempted=0 then null else round(100.0*t.passes_completed/t.passes_attempted,2) end,
    long_pass_accuracy=case when t.long_passes_attempted is null or t.long_passes_attempted=0 then null else round(100.0*t.long_passes_completed/t.long_passes_attempted,2) end,
    cross_accuracy=case when t.crosses_attempted is null or t.crosses_attempted=0 then null else round(100.0*t.crosses_completed/t.crosses_attempted,2) end,
    dribble_success_rate=case when t.dribbles_attempted is null or t.dribbles_attempted=0 then null else round(100.0*t.dribbles_successful/t.dribbles_attempted,2) end,
    ground_duel_success_rate=case when t.ground_duels is null or t.ground_duels=0 then null else round(100.0*t.ground_duels_won/t.ground_duels,2) end,
    aerial_duel_success_rate=case when t.aerial_duels is null or t.aerial_duels=0 then null else round(100.0*t.aerial_duels_won/t.aerial_duels,2) end,
    tackle_success_rate=case when t.tackles is null or t.tackles=0 then null else round(100.0*t.tackles_won/t.tackles,2) end,
    pressure_success_rate=case when t.pressures is null or t.pressures=0 then null else round(100.0*t.successful_pressures/t.pressures,2) end
  where t.match_id=p_match_id;

  -- Rebuild current anomaly set.
  update public.match_statistics_anomalies set status='RESOLVED',resolved_at=now() where match_id=p_match_id and status='OPEN';
  if exists(select 1 from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='SHOT' and a.outcome='GOAL' and a.official_match_event_id is null) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,anomaly_type,details)
    values(p_match_id||':unlinked_goal_shot',p_match_id,'UNLINKED_GOAL_SHOT',jsonb_build_object('count',(select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null and a.event_type='SHOT' and a.outcome='GOAL' and a.official_match_event_id is null)))
    on conflict(anomaly_key) do update set status='OPEN',details=excluded.details,detected_at=now(),resolved_at=null;
  end if;
  if (select coalesce(sum(goals),0) from public.match_team_statistics_v2 where match_id=p_match_id) <> coalesce(m.home_score,0)+coalesce(m.away_score,0) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,severity,anomaly_type,details)
    values(p_match_id||':team_goal_score_mismatch',p_match_id,'BLOCKING','TEAM_GOAL_SCORE_MISMATCH',jsonb_build_object('score',jsonb_build_array(m.home_score,m.away_score)))
    on conflict(anomaly_key) do update set status='OPEN',details=excluded.details,detected_at=now(),resolved_at=null;
  end if;
  if exists(select 1 from public.match_team_statistics_v2 t where t.match_id=p_match_id and t.passes_attempted is distinct from (select sum(r.passes_attempted) from public.player_match_records r where r.match_id=p_match_id and r.record_key like 'phase8:'||p_match_id||':%' and r.team_id=t.team_id)) then
    insert into public.match_statistics_anomalies(anomaly_key,match_id,anomaly_type) values(p_match_id||':pass_reconciliation',p_match_id,'PASS_RECONCILIATION')
    on conflict(anomaly_key) do update set status='OPEN',detected_at=now(),resolved_at=null;
  end if;
  select count(*) into anomalies from public.match_statistics_anomalies where match_id=p_match_id and status='OPEN';
  select count(*) into player_count from public.player_match_records where match_id=p_match_id and record_key like 'phase8:'||p_match_id||':%';
  select count(*) into team_count from public.match_team_statistics_v2 where match_id=p_match_id;
  update public.match_statistics_state set calculation_status='CURRENT',calculation_version=8,official_event_count_used=off_count,analysis_event_count_used=ana_count,player_rows=player_count,team_rows=team_count,anomaly_count=anomalies,last_calculated_at=now(),updated_at=now() where match_id=p_match_id;
  return jsonb_build_object('match_id',p_match_id,'status','CURRENT','coverage_level',level,'official_events',off_count,'analysis_events',ana_count,'player_rows',player_count,'team_rows',team_count,'anomalies',anomalies);
exception when others then
  update public.match_statistics_state set calculation_status='FAILED',last_error=sqlerrm,updated_at=now() where match_id=p_match_id;
  raise;
end $$;

-- Keep legacy V2 refresh callers consistent but remove rating generation from the path.
create or replace function private.refresh_match_intelligence_v2(p_match_id text)
returns void language plpgsql security definer set search_path='' as $$ begin perform private.phase8_recalculate_match_stats(p_match_id); end $$;

create or replace function private.phase8_queue_match_stats()
returns trigger language plpgsql security definer set search_path='' as $$
declare mid text:=coalesce(new.match_id,old.match_id); begin
 insert into private.match_statistics_refresh_queue(match_id,queued_at,reason) values(mid,now(),tg_table_name||':'||tg_op)
 on conflict(match_id) do update set queued_at=excluded.queued_at,reason=excluded.reason;
 insert into public.match_statistics_state(match_id,tournament_id,competition_id,calculation_status)
 select m.id,m.tournament_id,m.competition_id,'STALE' from public.matches m where m.id=mid
 on conflict(match_id) do update set calculation_status='STALE',updated_at=now();
 return coalesce(new,old);
end $$;

drop trigger if exists z_phase8_stats_from_analysis on public.match_analysis_events;
create trigger z_phase8_stats_from_analysis after insert or update or delete on public.match_analysis_events for each row execute function private.phase8_queue_match_stats();
drop trigger if exists z_phase8_stats_from_official on public.match_events;
create trigger z_phase8_stats_from_official after insert or update or delete on public.match_events for each row execute function private.phase8_queue_match_stats();
drop trigger if exists z_phase8_stats_from_participation on public.match_player_participation;
create trigger z_phase8_stats_from_participation after insert or update or delete on public.match_player_participation for each row execute function private.phase8_queue_match_stats();

create or replace function private.process_match_statistics_queue(p_limit integer default 50)
returns integer language plpgsql security definer set search_path='' as $$
declare r record; n integer:=0; begin
 for r in select match_id from private.match_statistics_refresh_queue order by queued_at limit greatest(1,least(p_limit,100)) for update skip locked loop
  begin perform private.phase8_recalculate_match_stats(r.match_id); delete from private.match_statistics_refresh_queue where match_id=r.match_id; n:=n+1;
  exception when others then update private.match_statistics_refresh_queue set attempts=attempts+1,last_error=sqlerrm,queued_at=now() where match_id=r.match_id; end;
 end loop; return n;
end $$;

create or replace function public.recalculate_match_stats(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$ begin
 if not private.can_manage_match(p_match_id) and not private.phase6_can_analyze_match(p_match_id,true) then raise exception 'Not authorized'; end if;
 return private.phase8_recalculate_match_stats(p_match_id);
end $$;
revoke all on function public.recalculate_match_stats(text) from public,anon;
grant execute on function public.recalculate_match_stats(text) to authenticated;

create or replace function public.get_match_stats_coverage(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('match_id',s.match_id,'coverage_level',s.coverage_level,'coverage',s.coverage,'status',s.calculation_status,'version',s.calculation_version,'last_calculated_at',s.last_calculated_at)
 from public.match_statistics_state s where s.match_id=p_match_id;
$$;
create or replace function public.get_match_stat_diagnostics(p_match_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
 if not private.can_manage_match(p_match_id) and not private.phase6_can_analyze_match(p_match_id,false) then raise exception 'Not authorized'; end if;
 return (select to_jsonb(s)||jsonb_build_object('current_official_events',(select count(*) from public.match_events e where e.match_id=p_match_id and private.event_is_verified(e.status)),'current_analysis_events',(select count(*) from public.match_analysis_events a where a.match_id=p_match_id and a.deleted_at is null),'anomalies',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.match_statistics_anomalies x where x.match_id=p_match_id and x.status='OPEN')) from public.match_statistics_state s where s.match_id=p_match_id);
end $$;
revoke all on function public.get_match_stat_diagnostics(text) from public,anon;
grant execute on function public.get_match_stat_diagnostics(text) to authenticated;

-- Read services. Raw-event download is not required for match statistics UIs.
create or replace function public.get_match_team_stats(p_match_id text)
returns setof public.match_team_statistics_v2 language sql stable security definer set search_path='' as $$ select * from public.match_team_statistics_v2 where match_id=p_match_id order by team_id $$;
create or replace function public.get_match_player_stats(p_match_id text)
returns setof public.player_match_records language sql stable security definer set search_path='' as $$ select * from public.player_match_records where match_id=p_match_id order by team_id,is_starter desc,player_name $$;
grant execute on function public.get_match_team_stats(text),public.get_match_player_stats(text),public.get_match_stats_coverage(text) to anon,authenticated;

-- Stats tables can update live without exposing raw analytical events.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='player_match_records') then alter publication supabase_realtime add table public.player_match_records; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_team_statistics_v2') then alter publication supabase_realtime add table public.match_team_statistics_v2; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_statistics_state') then alter publication supabase_realtime add table public.match_statistics_state; end if;
end $$;

-- Queue processor. One-minute authoritative refresh is sufficient while targeted rows remain marked STALE immediately.
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') and not exists(select 1 from cron.job where jobname='phase8-match-stats-every-minute') then
  perform cron.schedule('phase8-match-stats-every-minute','* * * * *','select private.process_match_statistics_queue(100)');
 end if;
end $$;

-- Compatibility with the existing player match record provenance constraints.
alter table public.player_match_records drop constraint if exists player_match_records_evidence_source_check;
alter table public.player_match_records add constraint player_match_records_evidence_source_check
  check (evidence_source = any(array['lineup','substitution','match_event','team_sheet','organizer_confirmation','phase8_derived']::text[]));
alter table public.player_match_records drop constraint if exists player_match_records_verification_status_check;
alter table public.player_match_records add constraint player_match_records_verification_status_check
  check (verification_status = any(array['reconstructed','verified','organizer_confirmed','disputed','provisional']::text[]));

-- Public contract deliberately excludes internal evidence/audit fields.
create or replace function public.get_public_match_player_stats(p_match_id text)
returns table(
  id uuid, match_id text, team_id text, tournament_player_id text, profile_id text, player_name text,
  is_starter boolean, appearance boolean, minutes_played integer, goals integer, assists integer,
  own_goals integer, yellow_cards integer, second_yellows integer, red_cards integer,
  shots integer, shots_on_target integer, shots_off_target integer, shots_blocked integer, shots_woodwork integer,
  passes_attempted integer, passes_completed integer, pass_accuracy numeric, key_passes integer,
  progressive_passes integer, final_third_passes integer, long_passes_attempted integer,
  long_passes_completed integer, long_pass_accuracy numeric, crosses_attempted integer,
  crosses_completed integer, cross_accuracy numeric, dribbles_attempted integer, dribbles_completed integer,
  dribble_success_rate numeric, ground_duels integer, ground_duels_won integer, ground_duel_success_rate numeric,
  aerial_duels integer, aerial_duels_won integer, aerial_duel_success_rate numeric,
  tackles_attempted integer, tackles_won integer, tackle_success numeric, interceptions integer,
  clearances integer, blocks integer, recoveries integer, pressures integer, successful_pressures integer,
  pressure_success_rate numeric, errors integer, errors_leading_to_shot integer, errors_leading_to_goal integer,
  goalkeeper_saves integer, goals_conceded integer, shots_on_target_faced integer, save_percentage numeric,
  claims integer, punches integer, distributions_attempted integer, distributions_completed integer,
  distribution_accuracy numeric, coverage_level text, coverage jsonb, calculation_status text,
  last_calculated_at timestamptz
)
language sql stable security definer set search_path='' as $$
  select r.id,r.match_id,r.team_id,r.tournament_player_id,r.profile_id,r.player_name,r.is_starter,r.appearance,
    r.minutes_played,r.goals,r.assists,r.own_goals,r.yellow_cards,r.second_yellows,r.red_cards,r.shots,
    r.shots_on_target,r.shots_off_target,r.shots_blocked,r.shots_woodwork,r.passes_attempted,r.passes_completed,
    r.pass_accuracy,r.key_passes,r.progressive_passes,r.final_third_passes,r.long_passes_attempted,
    r.long_passes_completed,r.long_pass_accuracy,r.crosses_attempted,r.crosses_completed,r.cross_accuracy,
    r.dribbles_attempted,r.dribbles_completed,r.dribble_success_rate,r.ground_duels,r.ground_duels_won,
    r.ground_duel_success_rate,r.aerial_duels,r.aerial_duels_won,r.aerial_duel_success_rate,r.tackles_attempted,
    r.tackles_won,r.tackle_success,r.interceptions,r.clearances,r.blocks,r.recoveries,r.pressures,
    r.successful_pressures,r.pressure_success_rate,r.errors,r.errors_leading_to_shot,r.errors_leading_to_goal,
    r.goalkeeper_saves,r.goals_conceded,r.shots_on_target_faced,r.save_percentage,r.claims,r.punches,
    r.distributions_attempted,r.distributions_completed,r.distribution_accuracy,r.coverage_level,r.coverage,
    r.calculation_status,r.last_calculated_at
  from public.player_match_records r
  join public.matches m on m.id=r.match_id
  where r.match_id=p_match_id
    and lower(coalesce(m.status,'')) in ('live','completed','finished','full time','full-time','ft','ended','closed');
$$;
grant execute on function public.get_public_match_player_stats(text) to anon,authenticated;
revoke execute on function public.get_match_player_stats(text) from anon;
