-- v302: data for the Part 2 card designs (lineups, match squads, team schedules). Public, non-sensitive fields only
-- (names, shirt numbers, positions, photos; no contact details).

create or replace function public.skor_card_extras(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', tm.id, 'name', tm.name, 'logo', tm.logo_url) order by tm.name)
      from public.teams tm where tm.id in (select home_team_id from public.matches where tournament_id = p_tournament_id union select away_team_id from public.matches where tournament_id = p_tournament_id
        union select team_id from public.tournament_players where tournament_id = p_tournament_id)), '[]'::jsonb),
    'squads', coalesce((select jsonb_object_agg(x.team_id, x.players) from (
      select tp.team_id, jsonb_agg(jsonb_build_object('name', tp.display_name, 'number', tp.jersey_number, 'position', tp.position, 'photo', tp.photo_url)
        order by tp.jersey_number nulls last, tp.display_name) players
      from public.tournament_players tp where tp.tournament_id = p_tournament_id and tp.team_id is not null
        and coalesce(tp.status, 'active') not in ('removed', 'rejected', 'transferred', 'withdrawn') and tp.transferred_out_at is null
      group by tp.team_id) x), '{}'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue,
        'round', coalesce(m.round_name, m.group_name, m.stage),
        'home_logo', (select tm.logo_url from public.teams tm where tm.id = m.home_team_id), 'away_logo', (select tm.logo_url from public.teams tm where tm.id = m.away_team_id))
        order by m.match_date nulls last, m.match_time nulls last)
      from public.matches m where m.tournament_id = p_tournament_id and coalesce(m.is_public, true) and lower(coalesce(m.status, '')) <> 'cancelled'), '[]'::jsonb),
    'lineups', coalesce((select jsonb_agg(jsonb_build_object('match_id', l.match_id, 'team_id', l.team_id, 'players', l.players)) from (
      select lp.match_id, lp.team_id, jsonb_agg(jsonb_build_object('name', lp.display_name, 'number', coalesce(lp.jersey_number, lp.registered_jersey_number), 'position', lp.position,
          'starting', coalesce(lp.is_starting, false), 'captain', coalesce(lp.is_captain, false), 'gk', coalesce(lp.is_goalkeeper, false))
        order by coalesce(lp.is_starting, false) desc, lp.order_index nulls last, lp.bench_order nulls last, lp.jersey_number nulls last) players
      from public.match_lineup_players lp join public.matches m on m.id = lp.match_id
      where m.tournament_id = p_tournament_id and m.match_date between current_date - 14 and current_date + 14
      group by lp.match_id, lp.team_id) l), '[]'::jsonb));
$$;
grant execute on function public.skor_card_extras(text) to anon, authenticated;

-- Default designs and taglines for the new card types.
create or replace function public.skor_card_templates_save(p_tournament_id text, p_templates jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v jsonb; k text;
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.skor_can_manage_tournament(p_tournament_id), false)) then raise exception 'Only the organiser can change card designs'; end if;
  if not (coalesce(public.is_admin(), false) or exists (select 1 from public.share_card_settings where tournament_id = p_tournament_id and templates_enabled)) then
    raise exception 'Card designs are not switched on for this competition yet';
  end if;
  v := jsonb_build_object('defaults', '{}'::jsonb, 'taglines', '{}'::jsonb,
    'palette', case when p_templates->>'palette' in ('skor', 'grey_lime', 'mono', 'comp_dark', 'comp_grey', 'comp_light') then p_templates->>'palette' else 'skor' end);
  foreach k in array array['full_time', 'half_time', 'matchday', 'results', 'fixtures', 'schedule', 'lineup', 'squad', 'table', 'groups', 'potm', 'goal', 'player_stats', 'milestone', 'leaders', 'match_stats', 'bracket'] loop
    if p_templates->'defaults'->>k ~ '^[a-z_]{2,30}$' then v := jsonb_set(v, array['defaults', k], to_jsonb(p_templates->'defaults'->>k)); end if;
    if nullif(trim(p_templates->'taglines'->>k), '') is not null then v := jsonb_set(v, array['taglines', k], to_jsonb(left(trim(p_templates->'taglines'->>k), 80))); end if;
  end loop;
  insert into public.share_card_settings (tournament_id, templates, updated_by, updated_at) values (p_tournament_id, v, auth.uid(), now())
  on conflict (tournament_id) do update set templates = excluded.templates, updated_by = excluded.updated_by, updated_at = now();
  return public.skor_card_templates(p_tournament_id);
end $$;

-- Saved cards can now be lineups, squads and team schedules.
alter table public.share_cards drop constraint if exists share_cards_kind_check;
alter table public.share_cards add constraint share_cards_kind_check check (kind in ('fixtures', 'fixture', 'result', 'motm', 'top_scorers', 'table', 'award', 'player',
  'player_match', 'milestone', 'team_of_week', 'recap_player', 'recap_club', 'lineup', 'squad', 'schedule'));

-- ---------- v304: player cards, match stats, leaders, brackets ----------
-- Every player who played in a match, with the stats SKOR recorded (nulls are left out of the cards).
create or replace function public.skor_card_match_players(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by (x->>'rating')::numeric desc nulls last, (x->>'goals')::int desc, (x->>'assists')::int desc), '[]'::jsonb) from (
    select jsonb_build_object('player_id', r.tournament_player_id, 'name', coalesce(tp.display_name, r.player_name), 'team_id', r.team_id, 'team', tm.name, 'team_logo', tm.logo_url,
      'photo', coalesce(tp.photo_url, pp.photo_url), 'number', tp.jersey_number, 'position', coalesce(r.position_played, tp.position),
      'opponent', case when r.team_id = m.home_team_id then m.away_team_name else m.home_team_name end,
      'opponent_logo', (select o.logo_url from public.teams o where o.id = case when r.team_id = m.home_team_id then m.away_team_id else m.home_team_id end),
      'goals', coalesce(r.goals, 0), 'assists', coalesce(r.assists, 0), 'minutes', r.minutes_played, 'rating', r.rating, 'saves', r.goalkeeper_saves,
      'shots', r.shots, 'shots_on_target', r.shots_on_target, 'passes_completed', r.passes_completed, 'passes_attempted', r.passes_attempted, 'pass_accuracy', r.pass_accuracy,
      'key_passes', r.key_passes, 'big_chances_created', r.big_chances_created, 'dribbles_completed', r.dribbles_completed, 'tackles_won', r.tackles_won,
      'interceptions', r.interceptions, 'clearances', r.clearances, 'blocks', r.blocks, 'recoveries', r.recoveries, 'aerial_duels_won', r.aerial_duels_won, 'aerial_duels', r.aerial_duels,
      'yellow_cards', r.yellow_cards, 'red_cards', r.red_cards, 'clean_sheet', coalesce(r.clean_sheet, false), 'motm', coalesce(r.player_of_match, false),
      'season_goals', coalesce(tp.goals, 0), 'appearances', tp.appearances) x
    from public.player_match_records r join public.matches m on m.id = r.match_id
    left join public.tournament_players tp on tp.id = r.tournament_player_id
    left join public.player_profiles pp on pp.id = coalesce(r.profile_id, tp.profile_id)
    left join public.teams tm on tm.id = r.team_id
    where r.match_id = p_match_id and coalesce(m.is_public, true)
      and (coalesce(r.minutes_played, 0) > 0 or coalesce(r.is_starter, false) or coalesce(r.goals, 0) > 0 or coalesce(r.assists, 0) > 0 or coalesce(r.player_of_match, false))) y;
$$;
grant execute on function public.skor_card_match_players(text) to anon, authenticated;

-- Competition leaders for the stat leader and ladder cards.
create or replace function public.skor_card_leaders(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_object_agg(k, coalesce(v, '[]'::jsonb)) from (
    select k, (select jsonb_agg(row_to_json(z)::jsonb) from (
        select tp.id player_id, tp.display_name name, tm.name team, tp.team_id, tm.logo_url team_logo, coalesce(tp.photo_url, pp.photo_url) photo, tp.position, tp.appearances,
          case k when 'goals' then tp.goals when 'assists' then tp.assists when 'motm' then tp.motm_awards else tp.clean_sheets end value
        from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.player_profiles pp on pp.id = tp.profile_id
        where tp.tournament_id = p_tournament_id
          and coalesce(case k when 'goals' then tp.goals when 'assists' then tp.assists when 'motm' then tp.motm_awards else tp.clean_sheets end, 0) > 0
        order by value desc, tp.appearances asc nulls last, tp.display_name limit 8) z) v
    from unnest(array['goals', 'assists', 'motm', 'clean_sheets']) k) s;
$$;
grant execute on function public.skor_card_leaders(text) to anon, authenticated;

alter table public.share_cards drop constraint if exists share_cards_kind_check;
alter table public.share_cards add constraint share_cards_kind_check check (kind in ('fixtures', 'fixture', 'result', 'motm', 'top_scorers', 'table', 'award', 'player',
  'player_match', 'milestone', 'team_of_week', 'recap_player', 'recap_club', 'lineup', 'squad', 'schedule', 'goal', 'match_stats', 'bracket'));
