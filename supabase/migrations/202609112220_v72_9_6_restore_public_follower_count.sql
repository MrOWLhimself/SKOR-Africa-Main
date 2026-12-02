create or replace function public.get_public_tournament_follower_count(
  p_competition_id text,
  p_tournament_id text,
  p_game_id uuid
)
returns table (follower_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_competition_id), '') is null
     and nullif(btrim(p_tournament_id), '') is null
     and p_game_id is null then
    raise exception 'Competition, tournament, or game ID is required';
  end if;

  return query
  select count(*)::bigint
  from public.tournament_followers f
  where (p_competition_id is null or f.competition_id = p_competition_id)
    and (p_tournament_id is null or f.tournament_id = p_tournament_id)
    and (p_game_id is null or f.game_id = p_game_id);
end;
$$;

revoke all on function public.get_public_tournament_follower_count(text, text, uuid) from public;
grant execute on function public.get_public_tournament_follower_count(text, text, uuid) to anon, authenticated, service_role;
