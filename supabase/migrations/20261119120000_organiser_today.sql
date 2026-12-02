-- v312: organiser "Today" view. One call returns what needs the organiser's attention in a competition:
-- today's matches (with each team's lineup status), lineups and squads waiting for approval, players waiting for
-- approval, past matches with no result, unpaid cards and transfers waiting for approval. Safe to re-run.

create or replace function public.skor_org_today(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare d date := (now() at time zone 'Africa/Lagos')::date; done text[] := array['completed','finished','cancelled','canceled','postponed','abandoned','walkover'];
  has_cards boolean := to_regclass('public.card_fines') is not null; cards jsonb := jsonb_build_object('count', 0, 'amount', 0, 'items', '[]'::jsonb);
begin
  if not coalesce(private.can_manage_tournament(p_tournament_id), false) then raise exception 'Organiser access only' using errcode = '42501'; end if;
  if has_cards then
    execute $q$select jsonb_build_object('count', count(*), 'amount', coalesce(sum(amount), 0),
        'items', coalesce((select jsonb_agg(x) from (select f.player_name as player, (select t.name from public.teams t where t.id = f.team_id) as team, f.card_type as type, f.amount,
          (select m.match_date from public.matches m where m.id = f.match_id) as date from public.card_fines f where f.tournament_id = $1 and f.status = 'unpaid' order by f.created_at desc limit 6) x), '[]'::jsonb))
      from public.card_fines where tournament_id = $1 and status = 'unpaid'$q$ into cards using p_tournament_id;
  end if;
  return jsonb_build_object(
    'date', d,
    'today', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'time', m.match_time, 'venue', m.venue,
        'round', m.round_name, 'status', m.status, 'home_score', m.home_score, 'away_score', m.away_score,
        'home_lineup', coalesce((select s.status from public.match_lineup_submissions s where s.match_id = m.id and s.team_id = m.home_team_id), 'MISSING'),
        'away_lineup', coalesce((select s.status from public.match_lineup_submissions s where s.match_id = m.id and s.team_id = m.away_team_id), 'MISSING'))
      order by m.match_time nulls last, m.home_team_name) from public.matches m where m.tournament_id = p_tournament_id and m.match_date = d), '[]'::jsonb),
    'lineups', coalesce((select jsonb_agg(jsonb_build_object('match_id', m.id, 'match', m.home_team_name || ' vs ' || m.away_team_name, 'date', m.match_date, 'time', m.match_time,
        'team', coalesce((select t.name from public.teams t where t.id = s.team_id), 'Team'), 'submitted_at', s.submitted_at) order by m.match_date, m.match_time nulls last)
      from public.match_lineup_submissions s join public.matches m on m.id = s.match_id
      where m.tournament_id = p_tournament_id and s.status = 'SUBMITTED' and m.match_date >= d - 1 and lower(coalesce(m.status, '')) <> all (done)), '[]'::jsonb),
    'squads', coalesce((select jsonb_agg(jsonb_build_object('team', coalesce(r.team_name, r.display_name, r.club_name, 'Team'), 'players', r.submitted_players_count, 'submitted_at', r.players_submitted_at))
      from public.team_registrations r where r.tournament_id = p_tournament_id and lower(coalesce(r.squad_submission_status, '')) = 'submitted'), '[]'::jsonb),
    'players_pending', (select count(*) from public.tournament_players p where p.tournament_id = p_tournament_id
      and lower(coalesce(p.registration_status, '')) in ('pending','submitted','pending_approval') and lower(coalesce(p.status, '')) not in ('rejected','withdrawn','released')),
    'needs_result', jsonb_build_object(
      'count', (select count(*) from public.matches m where m.tournament_id = p_tournament_id and m.match_date < d and lower(coalesce(m.status, '')) <> all (done)),
      'items', coalesce((select jsonb_agg(x) from (select m.id, m.home_team_name as home, m.away_team_name as away, m.match_date as date from public.matches m
        where m.tournament_id = p_tournament_id and m.match_date < d and lower(coalesce(m.status, '')) <> all (done) order by m.match_date desc limit 5) x), '[]'::jsonb)),
    'cards', cards,
    'transfers', coalesce((select jsonb_agg(jsonb_build_object('player', o.player_name, 'from', (select c.name from public.clubs c where c.id = o.from_club_id),
        'to', (select c.name from public.clubs c where c.id = o.to_club_id), 'amount', o.amount, 'no_account', o.player_user_id is null))
      from public.tournament_transfer_offers o where o.tournament_id = p_tournament_id and o.status = 'player_accepted' and o.organizer_status = 'pending'), '[]'::jsonb),
    'upcoming', (select jsonb_build_object('date', min(m.match_date), 'count', count(*) filter (where m.match_date = (select min(x.match_date) from public.matches x where x.tournament_id = p_tournament_id and x.match_date > d)))
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date > d)
  );
end $$;
grant execute on function public.skor_org_today(text) to authenticated;
revoke execute on function public.skor_org_today(text) from public, anon;
