-- Organiser "Match Day" screen: one call for a competition's day.
-- Returns the day's fixtures (plus anything live) with each team's lineup status and players serving a ban,
-- earlier matches still waiting to be finished or published, and the next match day if today is empty.
create or replace function public.skor_organizer_matchday(p_tournament text, p_day date default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d date := coalesce(p_day, (now() at time zone 'Africa/Lagos')::date); t public.tournaments;
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament;
  return jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'name', t.name, 'competition_id', t.competition_id),
    'day', d,
    'fixtures', coalesce((select jsonb_agg(f order by f->>'sort') from (
      select jsonb_build_object(
        'id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id,
        'home_score', m.home_score, 'away_score', m.away_score, 'status', m.status, 'period', m.match_period,
        'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.stage),
        'sort', case when lower(coalesce(m.status, '')) = 'live' then '0' else '1' end || coalesce(m.match_time, '99:99'),
        'lineups', (select jsonb_agg(jsonb_build_object('team_id', tm.team_id, 'team', tm.team_name,
              'status', coalesce((select upper(s.status) from public.match_lineup_submissions s where s.match_id = m.id and s.team_id = tm.team_id), 'MISSING')) order by tm.ord)
            from (values (1, m.home_team_id, m.home_team_name), (2, m.away_team_id, m.away_team_name)) tm(ord, team_id, team_name)),
        'bans', coalesce((select jsonb_agg(jsonb_build_object('team_id', dsc.team_id, 'player', coalesce(pp.full_name, 'Player'), 'reason', dsc.reason,
              'left', greatest(coalesce(dsc.matches_suspended, 1) - coalesce(dsc.matches_served, 0), 0)))
            from public.season_player_discipline dsc left join public.player_profiles pp on pp.id = dsc.player_profile_id
            where dsc.tournament_id = m.tournament_id and dsc.team_id in (m.home_team_id, m.away_team_id)
              and lower(coalesce(dsc.status, 'active')) in ('active', 'pending')
              and coalesce(dsc.matches_served, 0) < coalesce(dsc.matches_suspended, 1)
              and coalesce(dsc.source_match_id, '') <> m.id), '[]'::jsonb)
      ) f
      from public.matches m
      where m.tournament_id = p_tournament
        and (m.match_date = d or lower(coalesce(m.status, '')) = 'live')
        and lower(coalesce(m.status, '')) not in ('cancelled', 'canceled')
    ) z), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name,
          'home_score', m.home_score, 'away_score', m.away_score, 'date', m.match_date, 'status', m.status,
          'issue', case when lower(coalesce(m.status, '')) = 'live' then 'Still live: end the match'
                        when lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', '') then 'No result entered'
                        else 'Result waiting to be published' end) order by m.match_date desc)
      from public.matches m left join public.match_completion_reviews r on r.match_id = m.id
      where m.tournament_id = p_tournament and m.match_date between d - 7 and d - 1
        and (lower(coalesce(m.status, '')) in ('live', 'scheduled', 'upcoming', '')
             or (lower(coalesce(m.status, '')) = 'completed' and coalesce(m.home_score, -1) >= 0 and r.id is not null and lower(coalesce(r.review_status, '')) in ('pending', 'needs_review', 'blocked')))
      limit 10), '[]'::jsonb),
    'next_day', (select min(m.match_date) from public.matches m where m.tournament_id = p_tournament and m.match_date > d
                 and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', ''))
  );
end $$;

-- Organiser: remind a team's managers to submit their lineup (bell + phone alert). At most once an hour per team and match.
create or replace function public.skor_remind_lineup(p_match text, p_team text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches; team text; n int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null or p_team not in (m.home_team_id, m.away_team_id) then raise exception 'Team is not playing in this match'; end if;
  if auth.uid() is null or not private.can_manage_tournament(m.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  team := case when p_team = m.home_team_id then m.home_team_name else m.away_team_name end;
  n := private.skor_fan_notify(private.without_actor(private.team_manager_ids(p_team, m.tournament_id)), 'lineup_reminder',
    'Submit your lineup: ' || coalesce(team, 'your team'),
    coalesce(m.home_team_name, 'Home') || ' v ' || coalesce(m.away_team_name, 'Away') || coalesce(' · ' || m.match_time, '') || '. The organiser is waiting for your lineup.',
    '/squad?match=' || m.id || '&team=' || p_team || '&tournament=' || m.tournament_id,
    'lineup-reminder:' || m.id || ':' || p_team || ':' || to_char(now(), 'YYYYMMDDHH24'), 'match', m.id);
  return jsonb_build_object('sent', n);
end $$;

revoke all on function public.skor_organizer_matchday(text, date), public.skor_remind_lineup(text, text) from public, anon;
grant execute on function public.skor_organizer_matchday(text, date), public.skor_remind_lineup(text, text) to authenticated;
