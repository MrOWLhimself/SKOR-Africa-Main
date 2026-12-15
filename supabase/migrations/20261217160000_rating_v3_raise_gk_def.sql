-- v3 draft (inactive): raise keeper/defender weights so more keepers and defenders can win Player of the Round.
-- GK clean sheet 0.60 -> 0.80, DEF clean sheet 0.40 -> 0.50, GK saves 0.08 -> 0.10.
-- Refuses to run if v3 has been activated (the active configuration is never edited).
-- Down: set the three rules back to 0.60/0.60, 0.40/0.40 and 0.08.
do $$
declare v_cfg uuid; v_before jsonb; v_after jsonb;
begin
  select id into v_cfg from public.rating_configurations
  where name = 'SKOR Football Rating v3' and status = 'DRAFT' and not active;
  if v_cfg is null then raise exception 'v3 draft not found or already active; not changing it'; end if;

  select jsonb_agg(jsonb_build_object('stat', stat_code, 'pos', position_group, 'weight', weight, 'cap', cap_positive) order by stat_code, position_group)
    into v_before from public.rating_rules
  where rating_configuration_id = v_cfg and position_group in ('GOALKEEPER','DEFENDER') and stat_code in ('clean_sheet_basic','goalkeeper_saves');

  update public.rating_rules set weight = 0.80, cap_positive = 0.80, updated_at = now()
  where rating_configuration_id = v_cfg and stat_code = 'clean_sheet_basic' and position_group = 'GOALKEEPER';
  update public.rating_rules set weight = 0.50, cap_positive = 0.50, updated_at = now()
  where rating_configuration_id = v_cfg and stat_code = 'clean_sheet_basic' and position_group = 'DEFENDER';
  update public.rating_rules set weight = 0.10, updated_at = now()
  where rating_configuration_id = v_cfg and stat_code = 'goalkeeper_saves' and position_group = 'GOALKEEPER';

  select jsonb_agg(jsonb_build_object('stat', stat_code, 'pos', position_group, 'weight', weight, 'cap', cap_positive) order by stat_code, position_group)
    into v_after from public.rating_rules
  where rating_configuration_id = v_cfg and position_group in ('GOALKEEPER','DEFENDER') and stat_code in ('clean_sheet_basic','goalkeeper_saves');

  insert into public.rating_configuration_audit (configuration_id, action, actor_id, before_value, after_value)
  values (v_cfg, 'RULES_UPDATED', null, v_before,
          v_after || jsonb_build_array(jsonb_build_object('reason', 'Raise keeper/defender weights after before/after report (owner asked to raise weights before activation)')));
end $$;
