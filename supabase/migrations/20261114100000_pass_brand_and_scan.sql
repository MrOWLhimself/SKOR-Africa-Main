-- Competition card branding + smart pass scan.
-- 1) private.pass_brand(tournament): the competition's colour and logo, from (in order) the competition registry,
--    the competition, then the tournament. pass_person() now returns it as 'brand', so every pass carries it.
-- 2) public.skor_pass_scan(code): what the QR on a pass/card opens.
--    Everyone: player, team, competition, registered or pending, and performance in that competition.
--    Gate officials (organiser, moderator, match manager) for a match of the player's team today/yesterday/tomorrow or live:
--    also the full eligibility check per match and whether the player is already checked in, so they can check in from the page.
--    Suspension and other eligibility reasons are only shown to officials.
create or replace function private.pass_brand(p_tournament text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'color', coalesce(nullif(r.primary_color, ''), nullif(c.accent_color, ''), nullif(t.accent_color, '')),
    'color2', nullif(r.secondary_color, ''),
    'logo', coalesce(nullif(t.logo_url, ''), nullif(c.logo_url, ''), nullif(r.logo_url, '')))
  from public.tournaments t
  left join public.competitions c on c.id::text = t.competition_id::text
  left join lateral (select * from public.competition_registry r where r.source_id = t.competition_id::text order by (r.primary_color is not null) desc limit 1) r on true
  where t.id = p_tournament;
$$;

create or replace function private.pass_person(p_tp public.tournament_players) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id', p_tp.id, 'name', p_tp.display_name, 'photo_url', p_tp.photo_url, 'jersey', p_tp.jersey_number, 'position', p_tp.position,
    'team_id', p_tp.team_id, 'team', t.name, 'team_logo', t.logo_url, 'tournament_id', p_tp.tournament_id, 'competition', tr.name,
    'competition_logo', coalesce(tr.logo_url, private.pass_brand(tr.id)->>'logo'),
    'competition_slug', tr.slug, 'pass_code', p_tp.pass_code, 'brand', private.pass_brand(tr.id))
  from public.tournaments tr left join public.teams t on t.id = p_tp.team_id where tr.id = p_tp.tournament_id;
$function$;

create or replace function public.skor_pass_scan(p_code text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare tp public.tournament_players; v jsonb; today date := (now() at time zone 'Africa/Lagos')::date; gate jsonb; prof record;
begin
  select * into tp from public.tournament_players
   where pass_code = upper(coalesce(substring(p_code from '(?i)/pass/([A-Z0-9]{6,16})'), trim(coalesce(p_code, ''))));
  if tp.id is null then return jsonb_build_object('found', false); end if;
  v := private.pass_verdict(tp, null);
  select pp.id, coalesce(pp.public_slug, pp.id::text) slug, coalesce(pp.is_public, true) is_public into prof from public.player_profiles pp where pp.id::text = tp.profile_id::text;

  if auth.uid() is not null then
    select jsonb_agg(jsonb_build_object('match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time,
             'status', m.status, 'side', case when tp.team_id = m.home_team_id then 'home' else 'away' end,
             'check', private.pass_verdict(tp, m),
             'already', (select jsonb_build_object('status', c.entry_status, 'at', c.checked_in_at, 'reason', c.denial_reason)
                         from public.match_checkins c where c.match_id = m.id and c.player_id = tp.id order by c.updated_at desc nulls last limit 1))
           order by (lower(coalesce(m.status, '')) in ('live', '1st half', '2nd half', 'half time', 'extra time', 'penalties')) desc, m.match_date, m.match_time) into gate
    from public.matches m
    where m.tournament_id = tp.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)
      and (m.match_date between today - 1 and today + 1 or lower(coalesce(m.status, '')) in ('live', '1st half', '2nd half', 'half time', 'extra time', 'penalties'))
      and lower(coalesce(m.status, '')) not in ('cancelled', 'postponed', 'abandoned')
      and private.can_run_gate(m);
  end if;

  return jsonb_build_object(
    'found', true,
    'player', private.pass_person(tp) - 'pass_code',
    'profile_slug', case when prof.is_public then prof.slug end,
    'registered', not exists (select 1 from jsonb_array_elements_text(v->'reasons') r where r ilike 'Registration not approved%'),
    'stats', (select jsonb_build_object('apps', count(distinct r.match_id), 'goals', coalesce(sum(r.goals), 0), 'assists', coalesce(sum(r.assists), 0),
                'yellow', coalesce(sum(r.yellow_cards), 0), 'red', coalesce(sum(r.red_cards), 0), 'motm', count(*) filter (where coalesce(r.player_of_match, false)),
                'clean_sheets', count(*) filter (where coalesce(r.clean_sheet, false)), 'minutes', coalesce(sum(r.minutes_played), 0),
                'rating', round(avg(r.rating) filter (where r.rating is not null), 1))
              from public.player_match_records r join public.matches m on m.id = r.match_id
              where r.tournament_player_id = tp.id and coalesce(r.appearance_confirmed, r.appearance, true)
                and lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended')),
    'recent', coalesce((select jsonb_agg(x order by x->>'date' desc) from (
                select jsonb_build_object('match_id', m.id, 'date', m.match_date,
                  'opponent', case when r.team_id = m.home_team_id then m.away_team_name else m.home_team_name end,
                  'gf', case when r.team_id = m.home_team_id then m.home_score else m.away_score end,
                  'ga', case when r.team_id = m.home_team_id then m.away_score else m.home_score end,
                  'g', r.goals, 'a', r.assists, 'motm', coalesce(r.player_of_match, false), 'rating', r.rating) x
                from public.player_match_records r join public.matches m on m.id = r.match_id
                where r.tournament_player_id = tp.id and coalesce(r.appearance_confirmed, r.appearance, true)
                  and lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended')
                order by m.match_date desc nulls last limit 5) z), '[]'::jsonb),
    'official', gate is not null,
    'gate', coalesce(gate, '[]'::jsonb),
    'eligibility', case when gate is not null then v end,
    'checked_at', now());
end $$;
grant execute on function public.skor_pass_scan(text) to anon, authenticated;
revoke execute on function private.pass_brand(text) from public, anon, authenticated;
