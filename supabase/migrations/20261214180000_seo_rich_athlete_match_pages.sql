-- AdSense / search quality: athlete and match pages were ~45-75 words of templated text and made up 80% of the
-- sitemap. This release:
--   1. Only lists (and lets search engines index) athlete pages with 3+ appearances or a real bio, and match pages
--      with 4+ recorded goals/cards or a newsroom story. Every page stays visible to visitors.
--   2. Writes a factual summary for the pages that remain, built only from the official records.

create or replace function private.seo_ordinal(n int) returns text language sql immutable set search_path = '' as $$
  select n::text || case when n % 100 between 11 and 13 then 'th' when n % 10 = 1 then 'st' when n % 10 = 2 then 'nd' when n % 10 = 3 then 'rd' else 'th' end
$$;

create or replace function private.seo_plural(n numeric, one text, many text) returns text language sql immutable set search_path = '' as $$
  select rtrim(to_char(n, 'FM999999990.##'), '.') || ' ' || case when n = 1 then one else many end
$$;

create or replace function private.seo_done_status(s text) returns boolean language sql immutable set search_path = '' as $$
  select lower(coalesce(s, '')) in ('completed','finished','full time','full-time','ft','ended','closed')
$$;

-- Same rule for the crawler page and the sitemap.
create or replace function private.seo_athlete_ok(p_profile_id text, p_bio text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(coalesce(tp.appearances, 0)) from public.tournament_players tp where tp.profile_id::text = p_profile_id), 0) >= 3
      or (length(coalesce(p_bio, '')) >= 160 and length(private.seo_txt(p_bio, 2000)) >= 160)
$$;

create or replace function private.seo_match_ok(p_match_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m where m.id = p_match_id and m.waug_event_id is null and private.seo_done_status(m.status))
     and ((select count(*) from public.match_events e where e.match_id = p_match_id
            and lower(coalesce(e.status, 'approved')) not in ('void','rejected','deleted')
            and e.event_type in ('goal','own_goal','penalty_goal','yellow_card','red_card','second_yellow_red')) >= 4
          or exists (select 1 from public.blog_posts b where b.match_id = p_match_id and lower(coalesce(b.status, '')) = 'published'))
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Athlete page
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.seo_athlete_content(v text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pp record; s record; best record; sections jsonb := '[]'::jsonb; paras text[] := '{}'; tmp jsonb; n int;
  pos text; teams text; per_game numeric; involve int;
begin
  select * into pp from public.player_profiles where (public_slug = v or id::text = v or v = any(previous_slugs)) and coalesce(is_public, true) limit 1;
  if not found then return jsonb_build_object('found', false, 'indexable', false); end if;

  select coalesce(sum(coalesce(tp.appearances,0)),0)::int apps, coalesce(sum(coalesce(tp.goals,0)),0)::int goals,
         coalesce(sum(coalesce(tp.assists,0)),0)::int assists, coalesce(sum(coalesce(tp.yellow_cards,0)),0)::int yellows,
         coalesce(sum(coalesce(tp.red_cards,0)),0)::int reds, coalesce(sum(coalesce(tp.motm_awards,0)),0)::int motm,
         coalesce(sum(coalesce(tp.clean_sheets,0)),0)::int clean, count(distinct tp.tournament_id)::int comps,
         string_agg(distinct tm.name, ', ') team_names, min(tt.start_date) first_start, max(tt.start_date) last_start
    into s
    from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.tournaments tt on tt.id = tp.tournament_id
   where tp.profile_id::text = pp.id::text and lower(coalesce(tp.status, 'active')) not in ('withdrawn','rejected');

  pos := lower(nullif(trim(pp.primary_position), ''));
  teams := s.team_names;

  -- Overview
  paras := paras || concat_ws(' ',
    format('%s is %s%s%s on SKOR Africa.', pp.full_name,
      case when pos is null then 'a player' when pos ~ '^[aeiou]' then 'an ' || pos else 'a ' || pos end,
      coalesce(' from ' || nullif(pp.nationality, ''), ''),
      case when s.comps > 0 then ' with an official competition record' else '' end),
    case when s.apps > 0 then format('The record covers %s across %s%s%s.', private.seo_plural(s.apps, 'official appearance', 'official appearances'),
      private.seo_plural(s.comps, 'competition', 'competitions'), coalesce(', playing for ' || teams, ''),
      case when s.first_start is not null and extract(year from s.first_start) <> extract(year from s.last_start)
           then format(' between %s and %s', extract(year from s.first_start), extract(year from s.last_start)) else '' end) end);

  -- Output
  if s.apps > 0 then
    per_game := round(s.goals::numeric / s.apps, 2);
    if s.goals + s.assists > 0 then
      involve := ceil(s.apps::numeric / (s.goals + s.assists));
      paras := paras || concat_ws(' ',
        case when s.goals > 0 and s.assists > 0 then format('%s has scored %s and provided %s in those matches, %s goals per game.', pp.full_name,
               private.seo_plural(s.goals, 'goal', 'goals'), private.seo_plural(s.assists, 'assist', 'assists'), trim(to_char(per_game, 'FM990.00')))
             when s.goals > 0 then format('%s has scored %s in those matches, %s goals per game.', pp.full_name, private.seo_plural(s.goals, 'goal', 'goals'), trim(to_char(per_game, 'FM990.00')))
             else format('%s has provided %s in those matches.', pp.full_name, private.seo_plural(s.assists, 'assist', 'assists')) end,
        case when involve <= 1 then 'That is at least one goal or assist in every match on average.'
             else format('That is a goal or assist every %s matches on average.', involve) end);
    elsif pos ~ 'goal|keeper|gk' and s.clean > 0 then
      paras := paras || format('As a goalkeeper, %s has kept %s in %s.', pp.full_name, private.seo_plural(s.clean, 'clean sheet', 'clean sheets'), private.seo_plural(s.apps, 'appearance', 'appearances'));
    else
      paras := paras || format('%s has not scored or assisted in the recorded matches so far; the record lists appearances and discipline below.', pp.full_name);
    end if;
    paras := paras || (case when s.yellows + s.reds = 0 then format('%s has not been booked in any recorded match.', pp.full_name)
      when s.reds = 0 then format('Discipline: %s and no red cards.', private.seo_plural(s.yellows, 'yellow card', 'yellow cards'))
      when s.yellows = 0 then format('Discipline: %s and no yellow cards.', private.seo_plural(s.reds, 'red card', 'red cards'))
      else format('Discipline: %s and %s.', private.seo_plural(s.yellows, 'yellow card', 'yellow cards'), private.seo_plural(s.reds, 'red card', 'red cards')) end
      || case when s.motm > 0 then format(' %s has won %s.', pp.full_name, private.seo_plural(s.motm, 'man of the match award', 'man of the match awards')) else '' end);
  end if;

  -- Best campaign
  select tt.name comp, tm.name team, coalesce(tp.appearances,0) apps, coalesce(tp.goals,0) goals, coalesce(tp.assists,0) assists into best
    from public.tournament_players tp left join public.tournaments tt on tt.id = tp.tournament_id left join public.teams tm on tm.id = tp.team_id
   where tp.profile_id::text = pp.id::text and coalesce(tp.appearances,0) > 0
   order by coalesce(tp.goals,0) + coalesce(tp.assists,0) desc, tp.appearances desc nulls last limit 1;
  if found and s.comps > 1 and best.goals + best.assists > 0 then
    paras := paras || format('The most productive campaign so far was %s with %s: %s and %s in %s.', best.comp, coalesce(best.team, 'their team'),
      private.seo_plural(best.goals, 'goal', 'goals'), private.seo_plural(best.assists, 'assist', 'assists'), private.seo_plural(best.apps, 'appearance', 'appearances'));
  end if;

  if length(private.seo_txt(pp.bio, 2000)) > 0 then paras := paras || private.seo_txt(pp.bio, 1500); end if;
  sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Career summary', 'paragraphs', to_jsonb(paras)));

  -- Competition record
  select coalesce(jsonb_agg(jsonb_build_array(coalesce(tt.name, 'Competition'), coalesce(tm.name, ''), coalesce(tp.appearances,0), coalesce(tp.goals,0), coalesce(tp.assists,0), coalesce(tp.yellow_cards,0), coalesce(tp.red_cards,0)) order by tt.start_date desc nulls last), '[]'::jsonb) into tmp
  from public.tournament_players tp left join public.tournaments tt on tt.id = tp.tournament_id left join public.teams tm on tm.id = tp.team_id
  where tp.profile_id::text = pp.id::text and lower(coalesce(tp.status, 'active')) not in ('withdrawn','rejected');
  if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Competition record', 'table', jsonb_build_object('head', jsonb_build_array('Competition','Team','Apps','Goals','Assists','Yellow','Red'), 'rows', tmp))); end if;

  -- Goals by match
  select coalesce(jsonb_agg(jsonb_build_array(x.d, x.fixture, x.mins, '/matches/' || x.id) order by x.match_date desc nulls last), '[]'::jsonb), count(*) into tmp, n
  from (select m.id, m.match_date, coalesce(to_char(m.match_date::date, 'DD Mon YYYY'), '') d,
               m.home_team_name || ' ' || coalesce(m.home_score,0) || '-' || coalesce(m.away_score,0) || ' ' || m.away_team_name fixture,
               coalesce(string_agg(e.minute::text || '''' || case when e.event_type = 'penalty_goal' then ' (pen)' else '' end, ', ' order by e.minute) filter (where e.minute is not null),
                        private.seo_plural(count(*), 'goal', 'goals') || ', minutes not recorded') mins
          from public.match_events e join public.matches m on m.id = e.match_id
         where e.event_type in ('goal','penalty_goal') and lower(coalesce(e.status, 'approved')) not in ('void','rejected','deleted')
           and (e.profile_id::text = pp.id::text or e.player_id in (select tp.id from public.tournament_players tp where tp.profile_id::text = pp.id::text))
         group by m.id, m.match_date, m.home_team_name, m.home_score, m.away_score, m.away_team_name
         order by m.match_date desc nulls last limit 15) x;
  if n > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Goals by match', 'table', jsonb_build_object('head', jsonb_build_array('Date','Match','Goal minutes'), 'rows', tmp))); end if;

  -- Clubs and competitions
  select coalesce(jsonb_agg(distinct jsonb_build_object('label', cb.name, 'href', '/club/' || cb.slug)), '[]'::jsonb) into tmp
  from public.tournament_players tp join public.teams tm on tm.id = tp.team_id join public.clubs cb on cb.id = tm.club_id and coalesce(cb.is_public, true) and cb.slug is not null
  where tp.profile_id::text = pp.id::text;
  if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Clubs', 'links', tmp)); end if;
  select coalesce(jsonb_agg(distinct jsonb_build_object('label', coalesce(cc.name, tt.name), 'href', '/competition/' || coalesce(cc.slug, tt.slug, tt.id))), '[]'::jsonb) into tmp
  from public.tournament_players tp join public.tournaments tt on tt.id = tp.tournament_id left join public.competitions cc on cc.id = tt.competition_id
  where tp.profile_id::text = pp.id::text and coalesce(tt.is_public, true);
  if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Competitions', 'links', tmp)); end if;

  -- In the news (full name, at least two words, to avoid false matches)
  if pp.full_name ~ '\S+\s+\S+' then
    select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb) into tmp
    from (select title, slug, published_at from public.blog_posts where lower(coalesce(status, '')) = 'published' and slug is not null
            and content ilike '%' || pp.full_name || '%' order by published_at desc nulls last limit 6) x;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'In the news', 'links', tmp)); end if;
  end if;

  return jsonb_build_object('found', true, 'indexable', private.seo_athlete_ok(pp.id::text, pp.bio),
    'title', pp.full_name || ': stats and profile', 'h1', pp.full_name,
    'intro', paras[1], 'sections', sections);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Match page
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.seo_match_content(v text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m record; e record; sh record; sa record; cl record; sections jsonb := '[]'::jsonb; paras text[] := '{}'; tmp jsonb;
  done boolean; comp text; hs int; aws int; ht_h int := 0; ht_a int := 0; goals_n int := 0; timed boolean := true;
  home_goals text[] := '{}'; away_goals text[] := '{}'; first_goal text; yellows int := 0; reds text[] := '{}';
  h2h record; lbl text; credit_home boolean;
begin
  select mm.*, tt.name tname, tt.slug tslug, cc.name cname, cc.slug cslug into m
  from public.matches mm left join public.tournaments tt on tt.id = mm.tournament_id left join public.competitions cc on cc.id = tt.competition_id
  where mm.id = v and mm.waug_event_id is null;
  if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
  done := private.seo_done_status(m.status);
  comp := coalesce(m.cname, m.tname, 'the competition');
  hs := coalesce(m.home_score, 0); aws := coalesce(m.away_score, 0);

  for e in select * from public.match_events x where x.match_id = m.id and lower(coalesce(x.status, 'approved')) not in ('void','rejected','deleted')
             and x.event_type in ('goal','own_goal','penalty_goal','yellow_card','red_card','second_yellow_red') order by x.minute nulls last, x.created_at loop
    if e.event_type in ('goal','penalty_goal','own_goal') then
      goals_n := goals_n + 1;
      -- An own goal is logged against the player's team and counts for the opponent.
      credit_home := (e.team_id = m.home_team_id) <> (e.event_type = 'own_goal');
      lbl := coalesce(nullif(e.player_name, 'Unknown'), 'unrecorded scorer') || coalesce(' ' || e.minute::text || '''', '')
             || case e.event_type when 'penalty_goal' then ' pen' when 'own_goal' then ' og' else '' end;
      if credit_home then home_goals := home_goals || lbl; else away_goals := away_goals || lbl; end if;
      if e.minute is null then timed := false;
      elsif e.minute <= 45 then if credit_home then ht_h := ht_h + 1; else ht_a := ht_a + 1; end if; end if;
      if first_goal is null then first_goal := format('%s opened the scoring for %s%s.', coalesce(nullif(e.player_name, 'Unknown'), 'An unrecorded player'),
          case when credit_home then m.home_team_name else m.away_team_name end,
          coalesce(' in the ' || private.seo_ordinal(e.minute) || ' minute', '')); end if;
    elsif e.event_type = 'yellow_card' then yellows := yellows + 1;
    else reds := reds || (coalesce(e.player_name, 'a player') || ' (' || case when e.team_id = m.home_team_id then m.home_team_name else m.away_team_name end || coalesce(', ' || e.minute::text || '''', '') || ')');
    end if;
  end loop;

  if done then
    paras := paras || format('%s %s-%s %s. Full-time result in %s%s, played on %s%s.', m.home_team_name, hs, aws, m.away_team_name, comp,
      coalesce(', ' || nullif(m.round_name, ''), ''), coalesce(to_char(m.match_date::date, 'FMDay FMDD FMMonth YYYY'), 'a date to be confirmed'), coalesce(' at ' || nullif(m.venue, ''), ''));
    paras := paras || concat_ws(' ',
      case when hs > aws then format('%s beat %s by %s%s.', m.home_team_name, m.away_team_name, private.seo_plural(hs - aws, 'goal', 'goals'), case when aws = 0 then ' and kept a clean sheet' else '' end)
           when aws > hs then format('%s won away at %s by %s%s.', m.away_team_name, m.home_team_name, private.seo_plural(aws - hs, 'goal', 'goals'), case when hs = 0 then ' without conceding' else '' end)
           when hs = 0 then format('%s and %s played out a goalless draw.', m.home_team_name, m.away_team_name)
           else format('%s and %s drew %s-%s.', m.home_team_name, m.away_team_name, hs, aws) end,
      first_goal,
      case when timed and goals_n = hs + aws and goals_n > 0 then format('It was %s-%s at half-time.', ht_h, ht_a) end);
    if goals_n > 0 then
      paras := paras || concat_ws(' ',
        case when cardinality(home_goals) > 0 then format('%s scorers: %s.', m.home_team_name, array_to_string(home_goals, ', ')) end,
        case when cardinality(away_goals) > 0 then format('%s scorers: %s.', m.away_team_name, array_to_string(away_goals, ', ')) end);
    end if;
    if yellows > 0 or cardinality(reds) > 0 then
      paras := paras || concat_ws(' ',
        format('The match produced %s%s.', private.seo_plural(yellows, 'yellow card', 'yellow cards'),
               case when cardinality(reds) > 0 then ' and ' || private.seo_plural(cardinality(reds), 'red card', 'red cards') else '' end),
        case when cardinality(reds) > 0 then 'Sent off: ' || array_to_string(reds, '; ') || '.' end);
    end if;
  else
    paras := paras || format('%s v %s in %s%s, %s%s.', m.home_team_name, m.away_team_name, comp, coalesce(', ' || nullif(m.round_name, ''), ''),
      coalesce(to_char(m.match_date::date, 'FMDay FMDD FMMonth YYYY'), 'date to be confirmed'), coalesce(' at ' || left(m.match_time, 5), ''));
  end if;

  -- Table context (latest standings row for each team in this competition)
  select * into sh from public.standings x where x.tournament_id = m.tournament_id and x.team_id = m.home_team_id order by (x.stage_id is not null) desc, x.updated_at desc nulls last limit 1;
  select * into sa from public.standings x where x.tournament_id = m.tournament_id and x.team_id = m.away_team_id order by (x.stage_id is not null) desc, x.updated_at desc nulls last limit 1;
  if sh.team_id is not null and sa.team_id is not null then
    paras := paras || format('In the current %s table%s, %s have %s from %s and %s have %s from %s.', comp,
      case when sh.group_name ~* '^(league|table|overall)?\s*$' or sh.group_name is null then '' else ' (' || sh.group_name || ')' end,
      m.home_team_name, private.seo_plural(coalesce(sh.points,0), 'point', 'points'), private.seo_plural(coalesce(sh.played,0), 'game', 'games'),
      m.away_team_name, private.seo_plural(coalesce(sa.points,0), 'point', 'points'), private.seo_plural(coalesce(sa.played,0), 'game', 'games'));
  end if;

  -- Head to head on SKOR
  select count(*)::int n,
         count(*) filter (where (x.home_team_name = m.home_team_name and x.home_score > x.away_score) or (x.away_team_name = m.home_team_name and x.away_score > x.home_score))::int hw,
         count(*) filter (where (x.home_team_name = m.away_team_name and x.home_score > x.away_score) or (x.away_team_name = m.away_team_name and x.away_score > x.home_score))::int aw
    into h2h
    from public.matches x
   where x.id <> m.id and private.seo_done_status(x.status) and x.waug_event_id is null
     and ((x.home_team_name = m.home_team_name and x.away_team_name = m.away_team_name) or (x.home_team_name = m.away_team_name and x.away_team_name = m.home_team_name));
  if h2h.n > 0 then
    paras := paras || format('The teams have met %s on SKOR: %s %s, %s %s, %s.', private.seo_plural(h2h.n, 'other time', 'other times'),
      m.home_team_name, private.seo_plural(h2h.hw, 'win', 'wins'), m.away_team_name, private.seo_plural(h2h.aw, 'win', 'wins'), private.seo_plural(h2h.n - h2h.hw - h2h.aw, 'draw', 'draws'));
  end if;

  sections := sections || jsonb_build_array(jsonb_build_object('h2', case when done then 'Match report' else 'Preview' end, 'paragraphs', to_jsonb(paras)));

  select coalesce(jsonb_agg(jsonb_build_array(coalesce(x.minute::text || '''', ''), coalesce(x.player_name, 'Unknown'),
           case when x.team_id = m.home_team_id then m.home_team_name else m.away_team_name end,
           replace(initcap(replace(x.event_type, '_', ' ')), 'Penalty Goal', 'Penalty')) order by x.minute nulls last), '[]'::jsonb) into tmp
  from public.match_events x where x.match_id = m.id and lower(coalesce(x.status, 'approved')) not in ('void','rejected','deleted')
    and x.event_type in ('goal','own_goal','penalty_goal','yellow_card','red_card','second_yellow_red');
  if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Goals and cards', 'table', jsonb_build_object('head', jsonb_build_array('Minute','Player','Team','Event'), 'rows', tmp))); end if;

  for cl in select lp.team_id, string_agg(coalesce(lp.jersey_number::int::text || '. ', '') || lp.display_name, ', ' order by lp.jersey_number nulls last) filter (where lp.is_starting) xi,
                   string_agg(lp.display_name, ', ' order by lp.jersey_number nulls last) filter (where not lp.is_starting) subs
            from public.match_lineup_players lp join public.match_lineup_submissions s on s.id::text = lp.lineup_id
            where lp.match_id = m.id and upper(s.status) in ('APPROVED','LOCKED','MATCH_STARTED','FINALIZED') group by lp.team_id loop
    sections := sections || jsonb_build_array(jsonb_build_object('h2', (case when cl.team_id = m.home_team_id then m.home_team_name else m.away_team_name end) || ' lineup',
      'paragraphs', jsonb_build_array('Starting XI: ' || coalesce(cl.xi, 'not published'), 'Substitutes: ' || coalesce(cl.subs, 'none listed'))));
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('label', b.title, 'href', '/blog/' || b.slug) order by b.published_at desc), '[]'::jsonb) into tmp
  from public.blog_posts b where b.match_id = m.id and lower(coalesce(b.status, '')) = 'published' and b.slug is not null;
  if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Stories about this match', 'links', tmp)); end if;

  if nullif(m.round_name, '') is not null then
    select coalesce(jsonb_agg(jsonb_build_object('label', x.home_team_name || ' ' || coalesce(x.home_score,0) || '-' || coalesce(x.away_score,0) || ' ' || x.away_team_name, 'href', '/matches/' || x.id) order by x.match_date), '[]'::jsonb) into tmp
    from (select * from public.matches x where x.tournament_id = m.tournament_id and x.round_name = m.round_name and x.id <> m.id and private.seo_done_status(x.status) order by x.match_date limit 12) x;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Other ' || m.round_name || ' results', 'links', tmp)); end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('label', cb.name, 'href', '/club/' || cb.slug)), '[]'::jsonb) into tmp
  from public.teams t join public.clubs cb on cb.id = t.club_id and coalesce(cb.is_public, true) and cb.slug is not null where t.id in (m.home_team_id, m.away_team_id);
  sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Competition and clubs',
    'links', jsonb_build_array(jsonb_build_object('label', comp || ' table, results and fixtures', 'href', '/competition/' || coalesce(m.cslug, m.tslug, m.tournament_id))) || tmp));

  return jsonb_build_object('found', true, 'indexable', private.seo_match_ok(m.id),
    'title', m.home_team_name || ' ' || case when done or lower(coalesce(m.status,'')) = 'live' then hs || '-' || aws else 'vs' end || ' ' || m.away_team_name || ' | ' || comp,
    'h1', m.home_team_name || ' vs ' || m.away_team_name,
    'intro', paras[1], 'sections', sections);
end $$;

-- Route athlete and match crawler pages to the new builders.
do $$
declare d text := pg_get_functiondef('public.seo_page_content'::regproc);
begin
  if position('private.seo_athlete_content' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, 'if tmp is not null then return tmp; end if;', ''))) / length('if tmp is not null then return tmp; end if;') <> 1 then
    raise exception 'seo_page_content: anchor not found exactly once';
  end if;
  execute replace(d, 'if tmp is not null then return tmp; end if;',
    'if tmp is not null then return tmp; end if;
  if k in (''players'', ''athlete'') and v is not null then return private.seo_athlete_content(v); end if;
  if k in (''matches'', ''match-centre'') and v is not null then return private.seo_match_content(v); end if;');
end $$;

-- Sitemap: same rules. Coaches need a real bio (their pages are otherwise a few lines).
create or replace function public.seo_sitemap_lists()
returns jsonb language sql stable security definer set search_path = '' as $function$
  select jsonb_build_object(
    'venues', (select coalesce(jsonb_agg(jsonb_build_object('key', ve.slug, 'updated_at', ve.updated_at)), '[]'::jsonb)
               from public.venues ve where (select count(*) from public.matches m where m.venue_id = ve.id) >= 3),
    'coaches', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(c.slug, c.id), 'updated_at', c.updated_at)), '[]'::jsonb)
                from public.coach_profiles c where c.is_public and c.user_id is not null and length(coalesce(c.bio, '')) >= 160),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(p.public_slug, p.id::text), 'updated_at', p.updated_at)), '[]'::jsonb)
                from public.player_profiles p
                left join (select tp.profile_id::text pid, sum(coalesce(tp.appearances, 0)) apps from public.tournament_players tp
                           where tp.profile_id is not null group by 1) a on a.pid = p.id::text
                where p.is_public and (coalesce(a.apps, 0) >= 3 or (length(coalesce(p.bio, '')) >= 160 and length(private.seo_txt(p.bio, 2000)) >= 160))),
    'clubs', (select coalesce(jsonb_agg(jsonb_build_object('key', c.slug, 'updated_at', c.updated_at)), '[]'::jsonb)
              from public.clubs c where c.is_public and c.slug is not null and (
                exists (select 1 from public.matches m join public.teams t on t.id in (m.home_team_id, m.away_team_id) and t.club_id = c.id
                        where m.waug_event_id is null and private.seo_done_status(m.status))
                or (select count(distinct tp.display_name) from public.tournament_players tp join public.teams t on t.id = tp.team_id and t.club_id = c.id) >= 11)),
    'competitions', (select coalesce(jsonb_agg(jsonb_build_object('key', c.slug, 'updated_at', c.updated_at)), '[]'::jsonb)
                     from public.competitions c where c.is_public and c.slug is not null
                       and exists (select 1 from public.tournaments t join public.teams tm on tm.tournament_id = t.id where t.competition_id = c.id)),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('key', b.slug, 'updated_at', coalesce(b.updated_at, b.published_at))), '[]'::jsonb)
              from public.blog_posts b where lower(coalesce(b.status, '')) = 'published' and b.slug is not null
                and coalesce(array_length(regexp_split_to_array(private.seo_txt(b.content, 100000), '\s+'), 1), 0) >= 150),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object('key', m.id, 'updated_at', m.updated_at)), '[]'::jsonb)
                from public.matches m join public.tournaments t on t.id = m.tournament_id
                where m.waug_event_id is null and coalesce(t.is_public, true) and private.seo_match_ok(m.id))
  )
$function$;
