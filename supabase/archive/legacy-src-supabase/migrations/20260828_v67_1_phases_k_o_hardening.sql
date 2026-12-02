-- SKOR Africa V67.1: Phases K-O production hardening
-- Performance, external sync health, realtime/offline support, SEO data and homepage canonical snapshot.

begin;

-- K/O: one canonical public homepage payload instead of 10+ browser queries and 5,000-row count downloads.
create or replace function public.get_public_homepage_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_id text;
  v_result jsonb;
begin
  select id::text into v_tournament_id
  from public.tournaments
  where coalesce(is_public, true)
  order by
    case lower(coalesce(status,'')) when 'live' then 0 when 'open' then 1 when 'scheduled' then 2 else 3 end,
    start_date desc nulls last,
    updated_at desc nulls last
  limit 1;

  select jsonb_build_object(
    'generated_at', now(),
    'counts', jsonb_build_object(
      'tournaments', (select count(*) from public.tournaments where coalesce(is_public,true)),
      'teams', (select count(*) from public.teams),
      'players', (select count(*) from public.player_profiles where coalesce(is_public,true)),
      'clubs', (select count(*) from public.clubs),
      'matches', (select count(*) from public.matches)
    ),
    'competitions', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.competitions where coalesce(is_public,true)
      order by updated_at desc nulls last limit 6
    ) x), '[]'::jsonb),
    'tournaments', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.tournaments where coalesce(is_public,true)
      order by start_date desc nulls last, updated_at desc nulls last limit 12
    ) x), '[]'::jsonb),
    'live_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) = 'live'
      order by match_date asc nulls last, match_time asc nulls last limit 20
    ) x), '[]'::jsonb),
    'completed_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) in ('completed','ended','finished','ft','full time')
      order by match_date desc nulls last, updated_at desc nulls last limit 8
    ) x), '[]'::jsonb),
    'upcoming_matches', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.matches where lower(coalesce(status,'')) in ('scheduled','upcoming')
      order by match_date asc nulls last, match_time asc nulls last limit 8
    ) x), '[]'::jsonb),
    'top_players', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.player_profiles where coalesce(is_public,true)
      order by coalesce(career_goals,0) desc, coalesce(career_appearances,0) desc, full_name asc limit 8
    ) x), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.clubs order by updated_at desc nulls last limit 8
    ) x), '[]'::jsonb),
    'standings', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.standings
      where tournament_id::text = v_tournament_id
      order by rank_position asc nulls last, points desc, goal_difference desc limit 8
    ) x), '[]'::jsonb),
    'news', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select * from public.blog_posts where lower(coalesce(status,'')) = 'published'
      order by published_at desc nulls last, updated_at desc nulls last limit 8
    ) x), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_public_homepage_snapshot() to anon, authenticated;

-- L: source health is explicit and queryable for every external provider.
alter table public.competition_sync_sources add column if not exists last_attempt_at timestamptz;
alter table public.competition_sync_sources add column if not exists last_failure_at timestamptz;
alter table public.competition_sync_sources add column if not exists consecutive_failures integer not null default 0;
alter table public.competition_sync_sources add column if not exists health_status text not null default 'UNKNOWN';

create or replace function public.mark_competition_sync_source_result(
  p_source_id text,
  p_success boolean,
  p_error text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_row public.competition_sync_sources%rowtype;
begin
  update public.competition_sync_sources
  set last_attempt_at = now(),
      last_sync_at = now(),
      last_success_at = case when p_success then now() else last_success_at end,
      last_failure_at = case when p_success then last_failure_at else now() end,
      consecutive_failures = case when p_success then 0 else coalesce(consecutive_failures,0) + 1 end,
      health_status = case
        when p_success then 'HEALTHY'
        when coalesce(consecutive_failures,0) + 1 >= 3 then 'DOWN'
        else 'DEGRADED'
      end,
      status = case when p_success then 'ACTIVE' when coalesce(consecutive_failures,0) + 1 >= 3 then 'ERROR' else status end,
      last_error = case when p_success then null else left(coalesce(p_error,'Unknown provider error'),2000) end
  where id::text = p_source_id
  returning * into v_row;

  if not found then raise exception 'Sync source not found'; end if;

  if not p_success and v_row.consecutive_failures >= 3 then
    insert into public.competition_sync_issues(source_id,severity,issue_code,entity_type,message,payload)
    select v_row.id,'BLOCKING','PROVIDER_REPEATED_FAILURE','COMPETITION',
      'External provider has failed repeatedly',
      jsonb_build_object('consecutive_failures',v_row.consecutive_failures,'last_error',v_row.last_error,'last_failure_at',v_row.last_failure_at)
    where not exists (
      select 1 from public.competition_sync_issues i
      where i.source_id=v_row.id and i.issue_code='PROVIDER_REPEATED_FAILURE'
        and coalesce(i.status,'OPEN')='OPEN'
    );
  end if;

  return jsonb_build_object('source_id',v_row.id,'health_status',v_row.health_status,'consecutive_failures',v_row.consecutive_failures,'last_success_at',v_row.last_success_at,'last_error',v_row.last_error);
end;
$$;

create or replace view public.competition_sync_health as
select
  id, name, slug, source_type, adapter_key, status, health_status,
  last_attempt_at, last_sync_at, last_success_at, last_failure_at,
  consecutive_failures, last_error, next_sync_at,
  case
    when health_status='DOWN' then 'critical'
    when health_status='DEGRADED' then 'warning'
    when last_success_at is null then 'unknown'
    when now()-last_success_at > interval '24 hours' then 'stale'
    else 'healthy'
  end as effective_health
from public.competition_sync_sources;

grant select on public.competition_sync_health to authenticated;

-- K/L: indexes for hot public and sync queries. These are deliberately non-unique;
-- identity reconciliation remains in the sync layer so an existing dirty dataset cannot block deployment.
create index if not exists idx_matches_public_status_date on public.matches(status, match_date, match_time);
create index if not exists idx_matches_tournament_series on public.matches(tournament_id, series_id) where series_id is not null;
create index if not exists idx_sync_runs_source_started on public.competition_sync_runs(source_id, started_at desc);
create index if not exists idx_sync_issues_source_open on public.competition_sync_issues(source_id, issue_code) where coalesce(status,'OPEN')='OPEN';
create index if not exists idx_player_profiles_public_goals on public.player_profiles(is_public, career_goals desc);
create index if not exists idx_blog_posts_public_date on public.blog_posts(status, published_at desc);

commit;
