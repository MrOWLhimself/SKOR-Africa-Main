-- v363: five more SKOR-brand palettes for share cards (pitch, midnight, lime_aqua, paper, forest_light). Safe to re-run.
create or replace function public.skor_card_templates_save(p_tournament_id text, p_templates jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v jsonb; k text;
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false)) then raise exception 'Only the organiser can change card designs'; end if;
  if not (coalesce(public.is_admin(), false) or exists (select 1 from public.share_card_settings where tournament_id = p_tournament_id and templates_enabled)) then
    raise exception 'Card designs are not switched on for this competition yet';
  end if;
  v := jsonb_build_object('defaults', '{}'::jsonb, 'taglines', '{}'::jsonb,
    'palette', case when p_templates->>'palette' in ('skor', 'pitch', 'midnight', 'lime_aqua', 'paper', 'forest_light', 'grey_lime', 'mono', 'comp_dark', 'comp_grey', 'comp_light') then p_templates->>'palette' else 'skor' end);
  foreach k in array array['full_time', 'half_time', 'matchday', 'results', 'fixtures', 'schedule', 'lineup', 'squad', 'table', 'groups', 'potm', 'goal', 'player_stats', 'milestone', 'leaders', 'match_stats', 'bracket', 'transfer', 'market_values'] loop
    if p_templates->'defaults'->>k ~ '^[a-z_]{2,30}$' then v := jsonb_set(v, array['defaults', k], to_jsonb(p_templates->'defaults'->>k)); end if;
    if nullif(trim(p_templates->'taglines'->>k), '') is not null then v := jsonb_set(v, array['taglines', k], to_jsonb(left(trim(p_templates->'taglines'->>k), 80))); end if;
  end loop;
  insert into public.share_card_settings (tournament_id, templates, updated_by, updated_at) values (p_tournament_id, v, auth.uid(), now())
  on conflict (tournament_id) do update set templates = excluded.templates, updated_by = excluded.updated_by, updated_at = now();
  return public.skor_card_templates(p_tournament_id);
end $function$;
