-- NPFL V66.2: reconciliation workflow and calendar-integrity controls.
-- Official NPFL material remains authoritative. Secondary-source differences are reviewable, never silent overwrites.

create table if not exists public.competition_reconciliation_conflicts (
  id uuid primary key default gen_random_uuid(),
  competition_id text not null,
  tournament_id text,
  season_id text,
  entity_type text not null,
  entity_id text,
  field_name text not null,
  authoritative_source text,
  authoritative_value jsonb,
  secondary_source text not null,
  secondary_value jsonb,
  canonical_value jsonb,
  authoritative_retrieved_at timestamptz,
  secondary_retrieved_at timestamptz,
  status text not null default 'OPEN' check (status in ('OPEN','RESOLVED_OFFICIAL','RESOLVED_SECONDARY','IGNORED','UNRESOLVED')),
  resolution_note text,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reconciliation_conflicts_scope
  on public.competition_reconciliation_conflicts(competition_id,tournament_id,season_id,status);
create index if not exists idx_reconciliation_conflicts_entity
  on public.competition_reconciliation_conflicts(entity_type,entity_id,field_name);

alter table public.competition_reconciliation_conflicts enable row level security;
drop policy if exists "authenticated read reconciliation conflicts" on public.competition_reconciliation_conflicts;
create policy "authenticated read reconciliation conflicts"
  on public.competition_reconciliation_conflicts for select to authenticated using (true);
grant select on public.competition_reconciliation_conflicts to authenticated;

create or replace function public.npfl_calendar_integrity(p_tournament_id text default 'npfl-2026-27')
returns jsonb language sql stable security definer set search_path=public as $$
with fixture_counts as (
  select round_number, count(*)::int as fixtures
  from matches where tournament_id=p_tournament_id group by round_number
), team_counts as (
  select team_id,
         count(*)::int as played,
         count(*) filter (where side='H')::int as home,
         count(*) filter (where side='A')::int as away
  from (
    select home_team_id team_id,'H' side from matches where tournament_id=p_tournament_id
    union all
    select away_team_id team_id,'A' side from matches where tournament_id=p_tournament_id
  ) q group by team_id
), duplicates as (
  select home_team_id,away_team_id,match_date,round_number,count(*)::int n
  from matches where tournament_id=p_tournament_id
  group by home_team_id,away_team_id,match_date,round_number having count(*)>1
)
select jsonb_build_object(
  'tournament_id',p_tournament_id,
  'fixture_count',(select count(*) from matches where tournament_id=p_tournament_id),
  'matchday_min',(select min(round_number) from matches where tournament_id=p_tournament_id),
  'matchday_max',(select max(round_number) from matches where tournament_id=p_tournament_id),
  'matchdays',coalesce((select jsonb_agg(jsonb_build_object('matchday',round_number,'fixtures',fixtures) order by round_number) from fixture_counts),'[]'::jsonb),
  'teams',coalesce((select jsonb_agg(jsonb_build_object('team_id',team_id,'played',played,'home',home,'away',away) order by team_id) from team_counts),'[]'::jsonb),
  'duplicate_count',(select count(*) from duplicates)
);$$;

grant execute on function public.npfl_calendar_integrity(text) to authenticated;
