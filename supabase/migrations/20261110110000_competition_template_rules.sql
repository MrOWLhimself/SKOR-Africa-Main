-- Setup wizard templates: apply the match rules chosen in the wizard to the new tournament.
-- p_rules: { half_minutes, periods, win, draw, loss, yellow_ban_after, reset_yellows_before_ko, ko_draw }
-- Discipline columns are applied only when they exist, so this works on every schema version.
create or replace function public.skor_apply_competition_template(p_tournament text, p_rules jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tournaments; half int; periods int; applied text[] := '{}'; col text; has_row boolean;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then raise exception 'Tournament not found'; end if;
  half := least(greatest(coalesce((p_rules->>'half_minutes')::int, 45), 5), 60);
  periods := least(greatest(coalesce((p_rules->>'periods')::int, 2), 1), 4);
  update public.tournaments set
    period_duration_minutes = half,
    regulation_periods = periods,
    victory_points = coalesce((p_rules->>'win')::int, victory_points, 3),
    draw_points = coalesce((p_rules->>'draw')::int, draw_points, 1),
    defeat_points = coalesce((p_rules->>'loss')::int, defeat_points, 0),
    qualification_rules = coalesce(qualification_rules, '{}'::jsonb) || jsonb_build_object('match_rules', p_rules)
  where id = p_tournament;
  applied := applied || array['match_length', 'points'];

  -- Discipline (season level): reset yellows before knockout, and the yellow-card ban threshold if the column exists.
  if t.season_id is not null and to_regclass('public.season_discipline_rules') is not null then
    select exists (select 1 from public.season_discipline_rules where season_id = t.season_id) into has_row;
    if not has_row then
      begin
        insert into public.season_discipline_rules (season_id) values (t.season_id);
      exception when others then has_row := null; end;
    end if;
    if has_row is not null then
      if p_rules ? 'reset_yellows_before_ko' then
        update public.season_discipline_rules set reset_yellows_after_stage = coalesce((p_rules->>'reset_yellows_before_ko')::boolean, false) where season_id = t.season_id;
        applied := applied || 'reset_yellows';
      end if;
      select column_name into col from information_schema.columns
        where table_schema = 'public' and table_name = 'season_discipline_rules'
          and column_name in ('yellow_card_threshold', 'yellow_threshold', 'yellows_for_suspension', 'yellow_accumulation_threshold', 'yellow_cards_for_ban')
        limit 1;
      if col is not null and p_rules ? 'yellow_ban_after' then
        execute format('update public.season_discipline_rules set %I = $1 where season_id = $2', col)
          using least(greatest((p_rules->>'yellow_ban_after')::int, 1), 10), t.season_id;
        applied := applied || 'yellow_threshold';
      end if;
    end if;
  end if;
  return jsonb_build_object('applied', applied);
end $$;

revoke all on function public.skor_apply_competition_template(text, jsonb) from public, anon;
grant execute on function public.skor_apply_competition_template(text, jsonb) to authenticated;
