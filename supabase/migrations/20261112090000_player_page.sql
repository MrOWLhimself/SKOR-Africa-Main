-- One player page for everyone: profile, totals, form, scout snapshot, seasons, recent matches and honours.
-- p_ref: profile id, public slug or unique code. Private profiles are visible to the owner and admins only.
-- Contact details (phone, email, agent contact) are never returned.
create or replace function public.skor_player_page(p_ref text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare p public.player_profiles; owner boolean; res jsonb;
begin
  select * into p from public.player_profiles
  where id::text = p_ref or public_slug = p_ref or unique_code = p_ref
  order by (id::text = p_ref) desc limit 1;
  if p.id is null then raise exception 'Player not found'; end if;
  owner := auth.uid() is not null and (p.user_id::text = auth.uid()::text or private.current_user_is_admin());
  if coalesce(p.is_public, true) = false and not owner then raise exception 'This profile is private'; end if;

  with rec as (
    select r.*, m.match_date, m.home_team_id, m.away_team_id, m.home_team_name, m.away_team_name, m.home_score, m.away_score, m.status,
      coalesce(m.round_name, m.stage, m.group_name) round_label, t.name tournament_name,
      case when r.team_id = m.home_team_id then m.home_score else m.away_score end gf,
      case when r.team_id = m.home_team_id then m.away_score else m.home_score end ga,
      case when r.team_id = m.home_team_id then m.away_team_name else m.home_team_name end opponent,
      coalesce((select tm.name from public.teams tm where tm.id = r.team_id), case when r.team_id = m.home_team_id then m.home_team_name else m.away_team_name end) team_name
    from public.player_match_records r
    join public.matches m on m.id = r.match_id
    left join public.tournaments t on t.id = r.tournament_id
    where r.profile_id::text = p.id::text
      and coalesce(r.appearance_confirmed, r.appearance, true)
      and lower(coalesce(m.status, '')) in ('completed', 'finished', 'ft', 'full time', 'ended')
  ), tot as (
    select count(distinct match_id) apps, coalesce(sum(goals), 0) g, coalesce(sum(assists), 0) a, coalesce(sum(yellow_cards), 0) y, coalesce(sum(red_cards), 0) rc,
      coalesce(sum(minutes_played), 0) mins, round(avg(rating) filter (where rating is not null), 2) rating,
      count(*) filter (where coalesce(player_of_match, false)) motm, count(*) filter (where gf > ga) w, count(*) filter (where gf = ga) d, count(*) filter (where gf < ga) l,
      count(*) filter (where coalesce(clean_sheet, false)) cs, coalesce(sum(goalkeeper_saves), 0) saves,
      count(*) filter (where coalesce(is_starter, false)) starts,
      count(*) filter (where coalesce(passes_attempted, 0) > 0 or coalesce(tackles_attempted, 0) > 0 or coalesce(shots, 0) > 0) detailed
    from rec
  )
  select jsonb_build_object(
    'profile', jsonb_build_object('id', p.id, 'name', p.full_name, 'nickname', p.nickname, 'position', p.primary_position, 'position2', p.secondary_position,
      'nationality', p.nationality, 'flag', p.nationality_flag, 'age', p.age, 'height', p.height, 'weight', p.weight, 'foot', p.preferred_foot,
      'number', coalesce(p.jersey_number::text, (select tp.jersey_number::text from public.tournament_players tp where tp.profile_id::text = p.id::text order by tp.created_at desc nulls last limit 1)),
      'photo', p.photo_url, 'cover', p.cover_url, 'bio', p.bio, 'availability', p.availability, 'slug', coalesce(p.public_slug, p.id::text),
      'verified', lower(coalesce(p.verification_status, '')) in ('verified', 'approved'), 'claimed', p.user_id is not null, 'is_owner', owner,
      'open_to_trials', p.open_to_trials, 'sport_person_id', p.sport_person_id, 'open_to_transfer', p.open_to_transfer,
      'socials', jsonb_strip_nulls(jsonb_build_object('instagram', coalesce(p.instagram_url, p.instagram), 'tiktok', coalesce(p.tiktok_url, p.tiktok), 'twitter', p.twitter, 'youtube', p.youtube_url)),
      'team', coalesce((select team_name from rec order by match_date desc nulls last limit 1), p.current_team),
      'competition', (select tournament_name from rec order by match_date desc nulls last limit 1)),
    'totals', (select to_jsonb(tot) from tot),
    'form', coalesce((select jsonb_agg(jsonb_build_object('rating', rating, 'res', case when gf > ga then 'W' when gf = ga then 'D' else 'L' end, 'opponent', opponent, 'date', match_date) order by match_date)
              from (select * from rec order by match_date desc nulls last limit 5) z), '[]'::jsonb),
    'seasons', coalesce((select jsonb_agg(s order by s->>'last' desc) from (
        select jsonb_build_object('tournament_id', tournament_id, 'tournament', max(tournament_name), 'team', max(team_name), 'apps', count(distinct match_id),
          'g', coalesce(sum(goals), 0), 'a', coalesce(sum(assists), 0), 'rating', round(avg(rating) filter (where rating is not null), 1), 'last', max(match_date)) s
        from rec group by tournament_id) q), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('match_id', match_id, 'date', match_date, 'opponent', opponent, 'gf', gf, 'ga', ga,
              'res', case when gf > ga then 'W' when gf = ga then 'D' else 'L' end, 'g', goals, 'a', assists, 'y', yellow_cards, 'r', red_cards,
              'rating', rating, 'motm', coalesce(player_of_match, false), 'round', round_label, 'tournament', tournament_name) order by match_date desc)
              from (select * from rec order by match_date desc nulls last limit 10) z), '[]'::jsonb),
    'honours', coalesce((select jsonb_agg(h) from (
        select jsonb_build_object('type', 'award', 'label', initcap(replace(a.award_type, '_', ' ')), 'count', count(*), 'tournament', max(t.name)) h
        from public.match_player_awards a left join public.tournaments t on t.id = a.tournament_id
        where a.profile_id::text = p.id::text group by a.award_type
        union all
        select jsonb_build_object('type', 'top_scorer', 'label', 'Top scorer', 'count', mine.g, 'tournament', mine.tournament_name)
        from (select tournament_id, max(tournament_name) tournament_name, sum(goals) g from rec group by tournament_id) mine
        where mine.g >= 3 and mine.g >= all (
          select sum(r2.goals) from public.player_match_records r2 where r2.tournament_id = mine.tournament_id and r2.profile_id is not null group by r2.profile_id)
      ) hh), '[]'::jsonb),
    'coverage', jsonb_build_object('detailed_matches', (select detailed from tot),
      'note', case when (select detailed from tot) = 0 then 'Ratings come from goals, assists, cards and results. Tackles, passes and saves are not recorded in these competitions.'
                   else 'Some matches include detailed stats (shots, passes, tackles).' end)
  ) into res;
  return res;
end $$;
grant execute on function public.skor_player_page(text) to anon, authenticated;
