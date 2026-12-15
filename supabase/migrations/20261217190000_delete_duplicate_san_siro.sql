-- Remove the duplicate "SAN SIRO TOURNAMENT" (slug san-siro-tournament, Ikorudu), created by
-- mistake alongside the real one (san-siro-tournament-ffcc). It has no teams, matches or players.
-- Its join page showed "This competition is not open for teams yet" and confused registrants.
-- Approved by the platform owner on 2026-12-15.
--
-- Deleting the competition cascades to its season, tournament and stage; the wizard session
-- link is set to null. The directory row (competition_registry) has no foreign key, so it is
-- deleted explicitly. Every removed row is stored in audit_logs.old_value first.
--
-- Rollback: re-insert the rows from the audit row's old_value (competition, then season,
-- tournament, stages, registry), then set competitions.current_season_id and
-- seasons.tournament_id back as stored.

do $$
declare
  v_comp   constant text := '4da971ca-879e-45c8-a5a7-369d0b4cffd9';
  v_snap   jsonb;
begin
  if exists (select 1 from public.matches where tournament_id::text = '337e81b6-07ed-4b46-8073-39ea5ff384dc')
     or exists (select 1 from public.teams where tournament_id::text = '337e81b6-07ed-4b46-8073-39ea5ff384dc') then
    raise exception 'Duplicate San Siro now has teams or matches; not deleting';
  end if;

  select jsonb_build_object(
    'competition', (select to_jsonb(c) from public.competitions c where c.id::text = v_comp),
    'seasons',     (select jsonb_agg(to_jsonb(s)) from public.seasons s where s.competition_id::text = v_comp),
    'tournaments', (select jsonb_agg(to_jsonb(t)) from public.tournaments t where t.competition_id::text = v_comp),
    'stages',      (select jsonb_agg(to_jsonb(g)) from public.competition_stages g where g.competition_id::text = v_comp),
    'registry',    (select jsonb_agg(to_jsonb(r)) from public.competition_registry r
                     where r.source_type = 'competition' and r.source_id::text = v_comp)
  ) into v_snap;

  if v_snap->'competition' is null or v_snap->'competition' = 'null'::jsonb then
    raise notice 'Duplicate San Siro already gone';
    return;
  end if;

  insert into public.audit_logs (action_type, entity_type, entity_id, competition_id, tournament_id,
                                 performed_by_role, old_value, new_value, summary)
  values ('COMPETITION_DUPLICATE_DELETED', 'competition', v_comp, v_comp,
          '337e81b6-07ed-4b46-8073-39ea5ff384dc', 'system_migration', v_snap, null,
          'Deleted empty duplicate of SAN SIRO TOURNAMENT (slug san-siro-tournament) at the owner''s request; the real competition is san-siro-tournament-ffcc.');

  delete from public.competition_registry where source_type = 'competition' and source_id::text = v_comp;
  delete from public.competitions where id::text = v_comp;
end $$;
