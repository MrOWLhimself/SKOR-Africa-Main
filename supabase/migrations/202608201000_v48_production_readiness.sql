create table if not exists public.production_readiness_runs(
 id uuid primary key default gen_random_uuid(),
 run_type text not null default 'audit',
 status text not null default 'completed',
 score integer,
 summary jsonb not null default '{}'::jsonb,
 checks jsonb not null default '[]'::jsonb,
 triggered_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists production_readiness_runs_created_idx on public.production_readiness_runs(created_at desc);
alter table public.production_readiness_runs enable row level security;
revoke all on public.production_readiness_runs from anon,authenticated;
grant all on public.production_readiness_runs to service_role;

create table if not exists public.production_readiness_simulations(
 id uuid primary key default gen_random_uuid(),
 simulation_type text not null,
 input jsonb not null default '{}'::jsonb,
 output jsonb not null default '{}'::jsonb,
 status text not null default 'completed',
 triggered_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists production_readiness_simulations_created_idx on public.production_readiness_simulations(created_at desc);
alter table public.production_readiness_simulations enable row level security;
revoke all on public.production_readiness_simulations from anon,authenticated;
grant all on public.production_readiness_simulations to service_role;

create or replace function public.production_readiness_db_snapshot()
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
 result jsonb := '{}'::jsonb;
 rls_missing jsonb;
 policy_missing jsonb;
 duplicate_players bigint := 0;
 duplicate_clubs bigint := 0;
 orphan_profiles bigint := 0;
 orphan_matches bigint := 0;
begin
 select coalesce(jsonb_agg(x.relname order by x.relname),'[]'::jsonb)
 into rls_missing
 from (
   select c.relname
   from pg_class c
   join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public'
     and c.relkind='r'
     and c.relname in (
       'player_profiles','players','clubs','teams','matches','match_events',
       'payments','contact_submissions','media_assets','media_upload_sessions',
       'platform_security_events','game_accreditation_cards',
       'game_accreditation_entitlements','match_result_revisions'
     )
     and not c.relrowsecurity
 ) x;

 select coalesce(jsonb_agg(x.tablename order by x.tablename),'[]'::jsonb)
 into policy_missing
 from (
   select c.relname as tablename
   from pg_class c
   join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public'
     and c.relkind='r'
     and c.relrowsecurity
     and c.relname in (
       'player_profiles','players','clubs','teams','matches','match_events',
       'payments','contact_submissions','media_assets','media_upload_sessions',
       'platform_security_events','game_accreditation_cards',
       'game_accreditation_entitlements','match_result_revisions'
     )
     and not exists(select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname)
 ) x;

 if to_regclass('public.player_profiles') is not null then
   execute $q$
     select count(*) from (
       select lower(trim(coalesce(full_name,''))) n, coalesce(date_of_birth::text,'') dob, count(*)
       from public.player_profiles
       where coalesce(full_name,'') <> ''
       group by 1,2 having count(*) > 1
     ) d
   $q$ into duplicate_players;
 end if;

 if to_regclass('public.clubs') is not null then
   execute $q$
     select count(*) from (
       select lower(trim(coalesce(name,''))) n, coalesce(country_code,''), count(*)
       from public.clubs
       where coalesce(name,'') <> ''
       group by 1,2 having count(*) > 1
     ) d
   $q$ into duplicate_clubs;
 end if;

 if to_regclass('public.player_profiles') is not null and to_regclass('public.players') is not null then
   execute $q$
     select count(*)
     from public.player_profiles pp
     where pp.player_id is not null
       and not exists(select 1 from public.players p where p.id::text=pp.player_id::text)
   $q$ into orphan_profiles;
 end if;

 if to_regclass('public.matches') is not null then
   execute $q$
     select count(*)
     from public.matches m
     where coalesce(m.home_team_name,'')=''
        or coalesce(m.away_team_name,'')=''
   $q$ into orphan_matches;
 end if;

 result := jsonb_build_object(
   'rls_missing', rls_missing,
   'policy_missing', policy_missing,
   'duplicate_player_groups', duplicate_players,
   'duplicate_club_groups', duplicate_clubs,
   'orphan_player_profiles', orphan_profiles,
   'matches_missing_team_names', orphan_matches,
   'generated_at', now()
 );
 return result;
end $$;

revoke all on function public.production_readiness_db_snapshot() from public,anon,authenticated;
grant execute on function public.production_readiness_db_snapshot() to service_role;
