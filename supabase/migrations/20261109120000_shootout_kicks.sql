-- Penalty shootout kick by kick. The shootout dialog already collects each taker and whether they scored, but only
-- the totals (home_penalty_score / away_penalty_score) were saved. Kicks are kept on the match (not as match_events)
-- so they never count as goals in player or team stats.
alter table public.matches add column if not exists penalty_kicks jsonb;

create or replace function public.skor_save_shootout_kicks(p_match text, p_home jsonb, p_away jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare clean jsonb;
begin
  if auth.uid() is null or not private.can_manage_match(p_match) then raise exception 'Only the match organiser can record the shootout'; end if;
  select jsonb_build_object(
    'home', coalesce((select jsonb_agg(jsonb_build_object('n', ord, 'name', left(btrim(coalesce(k->>'taker_name', '')), 60), 'scored', coalesce((k->>'scored')::boolean, false)) order by ord)
                      from jsonb_array_elements(coalesce(p_home, '[]')) with ordinality e(k, ord) where ord <= 30), '[]'),
    'away', coalesce((select jsonb_agg(jsonb_build_object('n', ord, 'name', left(btrim(coalesce(k->>'taker_name', '')), 60), 'scored', coalesce((k->>'scored')::boolean, false)) order by ord)
                      from jsonb_array_elements(coalesce(p_away, '[]')) with ordinality e(k, ord) where ord <= 30), '[]'),
    'saved_at', now()) into clean;
  update public.matches set penalty_kicks = clean where id = p_match;
  return clean;
end $$;

create or replace function public.skor_shootout_kicks(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select penalty_kicks from public.matches where id = p_match
$$;

revoke all on function public.skor_save_shootout_kicks(text, jsonb, jsonb) from public, anon;
grant execute on function public.skor_save_shootout_kicks(text, jsonb, jsonb) to authenticated;
grant execute on function public.skor_shootout_kicks(text) to anon, authenticated;
