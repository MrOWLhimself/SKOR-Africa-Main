-- NPFL V5: source priority, external snapshots and Sofascore secondary-source registry.
-- Official NPFL data remains authoritative. Sofascore is reconciliation/gap-filling only.

alter table public.competition_source_documents
  add column if not exists source_priority integer not null default 100;

update public.competition_source_documents
set source_priority=10
where source_name ilike '%NPFL%' or source_name ilike '%Nigeria Premier%';

update public.competition_source_documents
set source_priority=50
where source_name='Sofascore';

create index if not exists idx_competition_source_documents_npfl_priority
  on public.competition_source_documents(competition_id,tournament_id,source_priority);

alter table public.competition_source_match_metadata
  add column if not exists source_priority integer not null default 100;
alter table public.competition_source_match_metadata
  add column if not exists verification_status text not null default 'UNVERIFIED';

create table if not exists public.competition_external_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.competition_sync_sources(id) on delete cascade,
  competition_id text not null,
  tournament_id text,
  season_id text,
  snapshot_type text not null,
  external_season_id text,
  payload jsonb not null default '{}'::jsonb,
  retrieved_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_competition_external_snapshots_source
  on public.competition_external_snapshots(source_id,retrieved_at desc);
create index if not exists idx_npfl_external_snapshots_type_time
  on public.competition_external_snapshots(snapshot_type,retrieved_at desc);

alter table public.competition_external_snapshots enable row level security;
drop policy if exists "admin read competition external snapshots" on public.competition_external_snapshots;
create policy "admin read competition external snapshots"
  on public.competition_external_snapshots for select to authenticated using (true);
grant select on public.competition_external_snapshots to authenticated;

insert into public.competition_sync_sources (
  name,slug,local_tournament_id,local_season_id,local_competition_id,
  source_type,adapter_key,base_url,fixtures_path,field_mapping,status_mapping,
  request_config,discovery_enabled,live_sync_enabled,require_preview_approval,
  schedule_minutes,status,updated_at
)
values (
  'NPFL Sofascore Secondary','npfl-sofascore-secondary','npfl-2026-27',
  'npfl-2026-27-season','npfl','CUSTOM_ADAPTER','sofascore_nextdata_secondary',
  'https://www.sofascore.com','/football/tournament/nigeria/professional-league/2060',
  '{}'::jsonb,'{}'::jsonb,
  jsonb_build_object('role','SECONDARY_REFERENCE','unique_tournament_id',2060,
    'current_season_id',100796,'source_priority',50,'authoritative',false),
  true,false,false,30,'ACTIVE',now()
)
on conflict (slug) do update set
  local_tournament_id=excluded.local_tournament_id,
  local_season_id=excluded.local_season_id,
  local_competition_id=excluded.local_competition_id,
  source_type=excluded.source_type,
  adapter_key=excluded.adapter_key,
  base_url=excluded.base_url,
  fixtures_path=excluded.fixtures_path,
  request_config=excluded.request_config,
  status='ACTIVE',updated_at=now();

insert into public.competition_source_documents (
  competition_id,tournament_id,season_id,source_name,document_type,source_url,
  source_label,status,source_priority,metadata,last_checked_at,updated_at
)
values (
  'npfl','npfl-2026-27','npfl-2026-27-season','Sofascore','SECONDARY_SOURCE_REGISTRY',
  'https://www.sofascore.com/football/tournament/nigeria/professional-league/2060',
  'Sofascore NPFL tournament reference','SECONDARY_SOURCE',50,
  jsonb_build_object('unique_tournament_id',2060,'current_season_id',100796,
    'role','SECONDARY_REFERENCE','authoritative',false),now(),now()
)
on conflict (competition_id,document_type,source_url) do update set
  tournament_id=excluded.tournament_id,
  season_id=excluded.season_id,
  source_name=excluded.source_name,
  source_label=excluded.source_label,
  status=excluded.status,
  source_priority=excluded.source_priority,
  metadata=excluded.metadata,
  last_checked_at=excluded.last_checked_at,
  updated_at=excluded.updated_at;

create or replace function public.prune_npfl_external_snapshots()
returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  delete from competition_external_snapshots
  where competition_id='npfl' and created_at < now() - interval '90 days';
  get diagnostics n=row_count;
  return n;
end $$;

create or replace view public.npfl_source_health as
select s.id,s.name,s.slug,s.status,s.last_sync_at,s.last_success_at,s.last_error,s.request_config,
       (select max(retrieved_at) from public.competition_external_snapshots x where x.source_id=s.id) as last_snapshot_at
from public.competition_sync_sources s
where s.local_competition_id='npfl';

grant select on public.npfl_source_health to anon,authenticated;
