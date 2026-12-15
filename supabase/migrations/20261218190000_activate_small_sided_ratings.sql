-- Phase 5 activation: 3s, 4s, 5s, 6s and futsal competitions are rated with
-- "SKOR Football Rating · Small-sided" (version 31), approved by the owner after the before/after report.
--
-- * Only football_formats.rating_configuration_id changes. The active default (v3) is not edited and
--   stays the configuration for 11s, 7s, 8s, 9s and every legacy competition.
-- * No stored rating changes here: there are no completed matches in non-legacy 3s-6s/futsal
--   competitions, and the only 5s competition (San Siro) is flagged legacy. New matches in these
--   formats pick the small-sided configuration when their ratings are calculated.
-- * The configuration keeps active = false so it can never become the default for other formats.
--
-- Rollback: update public.football_formats set rating_configuration_id = null
--             where code in ('3s','4s','5s','6s','futsal');
--           and add an audit_logs row FORMAT_RATING_SET with the reason.

do $$
declare cfg uuid; before jsonb; n int;
begin
  select id into cfg from public.rating_configurations
   where sport = 'football' and version = 31 and name = 'SKOR Football Rating · Small-sided' and status <> 'RETIRED';
  if cfg is null then raise exception 'Small-sided rating configuration not found'; end if;

  select jsonb_object_agg(code, rating_configuration_id) into before
    from public.football_formats where code in ('3s','4s','5s','6s','futsal');

  update public.football_formats set rating_configuration_id = cfg
   where code in ('3s','4s','5s','6s','futsal');
  get diagnostics n = row_count;
  if n <> 5 then raise exception 'Expected 5 formats, updated %', n; end if;

  insert into public.audit_logs (action_type, entity_type, entity_id, performed_by_role, old_value, new_value, summary)
  values ('FORMAT_RATING_SET', 'football_formats', '3s,4s,5s,6s,futsal', 'super_admin', before,
    jsonb_build_object('rating_configuration_id', cfg, 'codes', array['3s','4s','5s','6s','futsal']),
    'Small-sided rating activated for 3s, 4s, 5s, 6s and futsal after the owner approved the before/after report. v3 unchanged; legacy competitions unchanged.');
end $$;
