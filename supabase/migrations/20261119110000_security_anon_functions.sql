-- v312: security pass on database functions anyone (even logged-out visitors) could call.
-- Findings (19 Nov 2026): 501 functions callable by anon. Every table has row-level security and no table accepts
-- anonymous writes except the public demo-request form (intended). Of the functions:
--  * 51 are trigger functions: they cannot be called directly, but are tidied up here.
--  * ~330 check who is calling (login, organiser, club, association, newsroom role, institution permission...).
--  * ~150 only read public data (fixtures, tables, stats, public pages).
--  * Token / code based public pages (sponsor report, prediction share, player pass, outside-match confirm) are by design.
--  * Public counters (page views, sponsor impressions/clicks, ad events, card views, newsletter, contact form,
--    document verification) are by design.
--  * 9 functions changed data with NO caller check and are only meant to be used inside the database:
--    knockout auto-seeding, fan profile creation, NPFL data maintenance (2), GATIG history and medal snapshots,
--    season records, and creating sport people / organisations (anyone could create identity records with an
--    email or phone, or look up whether one exists). These are closed to visitors and logged-in users below.
--    They keep working because the database functions that use them run with owner rights.
-- Safe to re-run.

do $$
declare f record; n int := 0;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.prokind = 'f' and p.proname in (
      'auto_seed_group_knockout','ensure_fan_profile','npfl_backfill_source_match_metadata','prune_npfl_external_snapshots',
      'refresh_gatig_history','refresh_season_records','snapshot_gatig_medal_table_v1','resolve_or_create_sport_person','resolve_or_create_sport_organization')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    n := n + 1;
  end loop;
  raise notice 'internal-only functions closed: %', n;

  n := 0;
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.prokind = 'f' and p.prorettype = 'pg_catalog.trigger'::regtype
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    n := n + 1;
  end loop;
  raise notice 'trigger functions tidied: %', n;
end $$;

-- Check: functions logged-out visitors can still call (was 501).
select count(*) as anon_callable_functions from pg_proc p join pg_namespace s on s.oid = p.pronamespace
where s.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute');
