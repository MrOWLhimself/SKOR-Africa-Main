-- SKOR Africa V66.3: NPFL official PDF ingestion, Sofascore external match crawl,
-- reconciliation and public integrity status. Official NPFL remains authoritative.

create table if not exists public.competition_external_matches (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.competition_sync_sources(id) on delete cascade,
  competition_id text not null,
  tournament_id text,
  season_id text,
  external_season_id text,
  external_match_id text not null,
  home_external_team_id text,
  away_external_team_id text,
  home_name text,
  away_name text,
  start_at timestamptz,
  match_date date,
  match_time text,
  round_number integer,
  round_name text,
  venue text,
  status text,
  home_score integer,
  away_score integer,
  source_url text,
  payload jsonb not null default '{}'::jsonb,
  retrieved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_id, external_season_id, external_match_id)
);
create index if not exists idx_external_matches_scope on public.competition_external_matches(competition_id,tournament_id,external_season_id,match_date);
create index if not exists idx_external_matches_teams on public.competition_external_matches(home_external_team_id,away_external_team_id);
alter table public.competition_external_matches enable row level security;
drop policy if exists "authenticated read external matches" on public.competition_external_matches;
create policy "authenticated read external matches" on public.competition_external_matches for select to authenticated using (true);
grant select on public.competition_external_matches to authenticated;

create unique index if not exists uq_npfl_open_reconciliation_conflict
on public.competition_reconciliation_conflicts(
  competition_id,coalesce(tournament_id,''),coalesce(entity_type,''),coalesce(entity_id,''),field_name,secondary_source
) where status in ('OPEN','UNRESOLVED');

create or replace function public.get_public_npfl_data_integrity(p_tournament_id text default 'npfl-2026-27')
returns jsonb language sql stable security definer set search_path=public as $$
with cal as (
 select public.npfl_calendar_integrity(p_tournament_id) j
), sources as (
 select coalesce(jsonb_agg(jsonb_build_object(
   'name',name,'slug',slug,'status',status,'last_sync_at',last_sync_at,
   'last_success_at',last_success_at,'last_error',last_error,'last_snapshot_at',last_snapshot_at
 ) order by name),'[]'::jsonb) j from public.npfl_source_health
), conflicts as (
 select count(*) filter(where status in ('OPEN','UNRESOLVED'))::int open_count,
        count(*) filter(where status like 'RESOLVED%')::int resolved_count,
        count(*)::int total_count
 from public.competition_reconciliation_conflicts where competition_id='npfl' and tournament_id=p_tournament_id
), ext as (
 select count(*)::int n, max(retrieved_at) last_at
 from public.competition_external_matches where competition_id='npfl' and tournament_id=p_tournament_id
), snap as (
 select payload,retrieved_at from public.competition_external_snapshots
 where competition_id='npfl' and tournament_id=p_tournament_id and snapshot_type like 'SOFASCORE%'
 order by retrieved_at desc limit 1
)
select jsonb_build_object(
 'calendar',(select j from cal),
 'sources',(select j from sources),
 'conflicts',jsonb_build_object('open',(select open_count from conflicts),'resolved',(select resolved_count from conflicts),'total',(select total_count from conflicts)),
 'secondary_matches',jsonb_build_object('count',(select n from ext),'last_retrieved_at',(select last_at from ext)),
 'latest_sofascore_snapshot',(select jsonb_build_object('retrieved_at',retrieved_at,'teams_linked',payload->'teams_linked','teams_unmatched',payload->'teams_unmatched','standings_mismatches',payload->'standings_mismatches','events_found',payload->'events_found') from snap)
);$$;
grant execute on function public.get_public_npfl_data_integrity(text) to anon,authenticated;
