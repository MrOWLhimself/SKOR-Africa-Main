-- Remove everything left behind by the deleted duplicate SAN SIRO TOURNAMENT
-- (competition 4da971ca…, tournament 337e81b6…, season 60342390…, slug san-siro-tournament).
-- Requested by the platform owner on 2026-12-15 ("remove the second san siro completely").
-- Rows are stored in audit_logs.old_value before deletion so this can be reversed.
-- Kept on purpose: visitor analytics (page_views, analytics_events, analytics_anonymous_daily),
-- which are visit history, and competitions.subdomain 'san-siro-tournament', which belongs to
-- the real competition (san-siro-tournament-ffcc).
--
-- Rollback: re-insert each row from the audit row's old_value into its table.

do $$
declare
  ids  constant text[] := array['4da971ca-879e-45c8-a5a7-369d0b4cffd9','337e81b6-07ed-4b46-8073-39ea5ff384dc','60342390-e1e2-4826-9969-be0c07bebe30'];
  paths constant text[] := array['/competition/san-siro-tournament','/join/competition/san-siro-tournament'];
  v_snap jsonb;
begin
  select jsonb_build_object(
    'tournament_stages', (select jsonb_agg(to_jsonb(x)) from public.tournament_stages x
                           where x.tournament_id::text = any(ids) or x.competition_id::text = any(ids) or x.season_id::text = any(ids)),
    'competition_access', (select jsonb_agg(to_jsonb(x)) from public.competition_access x where x.competition_id::text = any(ids)),
    'sport_engine_bindings', (select jsonb_agg(to_jsonb(x)) from public.sport_engine_bindings x
                           where x.context_id::text = any(ids) or x.competition_id::text = any(ids) or x.tournament_id::text = any(ids)),
    'app_notifications', (select jsonb_agg(to_jsonb(x)) from public.app_notifications x
                           where x.entity_id::text = any(ids) or x.action_url = any(paths)),
    'social_share_events', (select jsonb_agg(to_jsonb(x)) from public.social_share_events x
                           where x.entity_id::text = any(ids) or x.canonical_path = any(paths)),
    'competition_wizard_sessions', (select jsonb_agg(to_jsonb(x)) from public.competition_wizard_sessions x
                           where x.id::text = '7b7bcbb0-b413-4183-b125-35731629f2e4' and x.competition_id is null)
  ) into v_snap;

  if (select count(*) from jsonb_each(v_snap) where jsonb_typeof(value) = 'array') = 0 then
    raise notice 'Nothing left to clean up';
    return;
  end if;

  insert into public.audit_logs (action_type, entity_type, entity_id, competition_id, tournament_id,
                                 performed_by_role, old_value, new_value, summary)
  values ('COMPETITION_DUPLICATE_LEFTOVERS_DELETED', 'competition', ids[1], ids[1], ids[2],
          'system_migration', v_snap, null,
          'Removed rows left behind by the deleted duplicate SAN SIRO TOURNAMENT (slug san-siro-tournament) at the owner''s request.');

  delete from public.tournament_stages
   where tournament_id::text = any(ids) or competition_id::text = any(ids) or season_id::text = any(ids);
  delete from public.competition_access where competition_id::text = any(ids);
  delete from public.sport_engine_bindings
   where context_id::text = any(ids) or competition_id::text = any(ids) or tournament_id::text = any(ids);
  delete from public.app_notifications where entity_id::text = any(ids) or action_url = any(paths);
  delete from public.social_share_events where entity_id::text = any(ids) or canonical_path = any(paths);
  delete from public.competition_wizard_sessions
   where id::text = '7b7bcbb0-b413-4183-b125-35731629f2e4' and competition_id is null;
end $$;
