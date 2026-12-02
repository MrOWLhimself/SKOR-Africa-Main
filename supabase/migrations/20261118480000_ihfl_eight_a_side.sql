-- v305: IHFL Season 6 is 8-a-side: 7 outfield players + 1 goalkeeper (not 6 + keeper).
-- Lineups need 8 starters including a goalkeeper; the matchday squad is 8 to 16 (up to 8 substitutes).
-- Fantasy and Team of the Week follow automatically (8-a-side formations 3-3-1, 3-2-2, 2-3-2, 3-1-3).
update public.tournaments set players_on_field = 8, min_players_per_team = greatest(coalesce(min_players_per_team, 0), 8),
  matchday_lineup_rules = coalesce(matchday_lineup_rules, '{}'::jsonb) || jsonb_build_object('starting_players_required', 8, 'minimum_matchday_squad_size', 8,
    'maximum_matchday_squad_size', 16, 'maximum_substitutes', 8, 'goalkeeper_required', true),
  updated_at = now()
where id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87';
