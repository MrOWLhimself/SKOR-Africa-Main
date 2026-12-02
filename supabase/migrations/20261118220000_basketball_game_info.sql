-- Basketball report details: game number, crew chief, umpires, table officials, coaches and captains.
-- Shown on the FIBA box score report. Requires 20261118210000_basketball_stat_console.sql.

alter table public.basketball_matches add column if not exists game_info jsonb not null default '{}'::jsonb;

create or replace function private.bbx_clean_text(v jsonb) returns text language sql immutable set search_path to '' as $$
  select nullif(left(regexp_replace(trim(coalesce(v #>> '{}', '')), '\s+', ' ', 'g'), 120), '')
$$;

-- p_info: {game_no, crew_chief, umpire_1, umpire_2, commissioner, scorer, timekeeper, shot_clock_operator,
--          home: {coach, assistants, captain_id}, away: {coach, assistants, captain_id}}
create or replace function public.skor_bbx_game_info(p_match_id text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches; info jsonb := '{}'::jsonb; k text; side text; t jsonb; team text; cap text;
begin
  m := private.bb_guard(p_match_id);
  perform private.bb_quarter(m);
  foreach k in array array['game_no', 'crew_chief', 'umpire_1', 'umpire_2', 'commissioner', 'scorer', 'assistant_scorer', 'timekeeper', 'shot_clock_operator'] loop
    info := info || jsonb_build_object(k, private.bbx_clean_text(p_info -> k));
  end loop;
  foreach side in array array['home', 'away'] loop
    t := coalesce(p_info -> side, '{}'::jsonb);
    team := case when side = 'home' then m.home_team_id else m.away_team_id end;
    cap := nullif(t ->> 'captain_id', '');
    if cap is not null and not exists (select 1 from public.tournament_players where id = cap and team_id = team) then
      raise exception 'The captain must be in the team''s squad';
    end if;
    info := info || jsonb_build_object(side, jsonb_build_object('coach', private.bbx_clean_text(t -> 'coach'),
      'assistants', private.bbx_clean_text(t -> 'assistants'), 'captain_id', cap));
  end loop;
  update public.basketball_matches set game_info = info, updated_at = now() where match_id = m.id;
  return public.skor_bbx_feed(m.id);
end $$;

-- Feed now carries the report details, competition name/logo and the real start / finish times.
create or replace function public.skor_bbx_feed(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
      'home_team_name', m.home_team_name, 'away_team_name', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'tournament_id', m.tournament_id, 'venue', m.venue, 'match_date', m.match_date, 'match_time', m.match_time,
      'started_at', m.actual_kickoff_at, 'finished_at', m.actual_full_time_at, 'round', m.round_name),
    'competition', (select jsonb_build_object('name', t.name, 'logo_url', t.logo_url) from public.tournaments t where t.id = m.tournament_id),
    'info', coalesce(bm.game_info, '{}'::jsonb),
    'config', jsonb_build_object('quarters', coalesce(bm.num_quarters, 4), 'quarter_minutes', coalesce(bm.quarter_length_minutes, 10),
      'ot_minutes', coalesce(bm.overtime_length_minutes, 5), 'fouls_to_bonus', coalesce(bm.fouls_to_bonus, 5), 'started', bm.console_started_at is not null),
    'clock', jsonb_build_object('period', coalesce(bm.current_quarter, 1), 'seconds', case when bm.id is null then null else private.bbx_clock_now(bm) end,
      'running', coalesce(bm.clock_running, false), 'server_now', now()),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'seq', e.seq, 'type', e.event_type, 'team_id', e.team_id,
        'player_id', e.player_id, 'period', e.quarter, 'clock', e.clock_seconds, 'made', e.made, 'points', e.points,
        'x', e.shot_x, 'y', e.shot_y, 'zone', e.shot_zone, 'tags', e.tags, 'assist_id', e.assisting_player_id,
        'opp_id', e.opposing_player_id, 'foul_type', e.foul_type, 'in_id', e.player_in_id, 'out_id', e.player_out_id,
        'meta', e.meta, 'at', e.created_at) order by coalesce(e.seq, 0), e.created_at)
      from public.basketball_events e where e.match_id = m.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'shirt', tp.jersey_number,
        'team_id', tp.team_id, 'position', tp.position) order by tp.jersey_number nulls last, tp.display_name)
      from public.tournament_players tp where tp.team_id in (m.home_team_id, m.away_team_id)
        and lower(coalesce(tp.status, '')) not in ('withdrawn', 'rejected', 'released')), '[]'::jsonb))
  from public.matches m left join public.basketball_matches bm on bm.match_id = m.id
  where m.id = p_match_id
$$;

revoke all on function public.skor_bbx_game_info(text, jsonb) from public, anon;
grant execute on function public.skor_bbx_game_info(text, jsonb) to authenticated;
grant execute on function public.skor_bbx_feed(text) to anon, authenticated;
