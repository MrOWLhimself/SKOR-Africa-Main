-- Readable page content for search and ad crawlers (seo-render.php). The app builds pages in the browser, so crawlers
-- that do not run JavaScript need the same facts as plain HTML: tables, results, scorers, lineups, stats, articles.
-- "indexable" is false for pages with nothing real on them yet, so they are kept out of search and the sitemap.
-- Public data only: names, teams, scores and stats. No contact details.

create or replace function private.seo_txt(v text, n int default 400)
returns text language sql immutable set search_path to '' as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(v, ''), '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g')), n)
$$;

create or replace function private.seo_match_rows(p_tournament text, p_done boolean, p_limit int)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(
           coalesce(to_char(m.match_date::date, 'Dy DD Mon YYYY'), 'Date to be confirmed'),
           coalesce(nullif(m.home_team_name, ''), 'To be decided'),
           case when p_done then coalesce(m.home_score, 0)::text || ' - ' || coalesce(m.away_score, 0)::text else coalesce(left(m.match_time, 5), 'vs') end,
           coalesce(nullif(m.away_team_name, ''), 'To be decided'),
           coalesce(nullif(m.round_name, ''), nullif(m.group_name, ''), ''),
           '/matches/' || m.id) order by case when p_done then m.match_date end desc nulls last, case when not p_done then m.match_date end asc nulls last, m.match_time), '[]'::jsonb)
  from (select * from public.matches mm
        where mm.tournament_id = p_tournament and mm.waug_event_id is null
          and (case when p_done then lower(coalesce(mm.status, '')) in ('completed','finished','full time','full-time','ft','ended','closed')
                    else lower(coalesce(mm.status, '')) in ('scheduled','upcoming','','open','not started') and mm.match_date >= current_date end)
        order by case when p_done then mm.match_date end desc nulls last, case when not p_done then mm.match_date end asc nulls last
        limit p_limit) m
$$;

create or replace function public.seo_page_content(p_path text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  path text := lower(regexp_replace(coalesce(p_path, '/'), '/+$', ''));
  seg text[]; k text; v text;
  c record; t record; m record; pp record; cl record; b record;
  sections jsonb := '[]'::jsonb; n_done int := 0; n_teams int := 0; n_apps int := 0; words int := 0;
  tid text; tmp jsonb;
begin
  if path = '' then path := '/'; end if;
  seg := string_to_array(trim(both '/' from path), '/');
  k := seg[1]; v := seg[2];

  -- Competition or tournament ----------------------------------------------------------------
  if k in ('competition', 'competitions', 'tournament') and v is not null and coalesce(seg[3], '') = '' then
    select * into c from public.competitions where (slug = v or id = v) and coalesce(is_public, true) limit 1;
    if found then
      select id into tid from public.tournaments where competition_id = c.id and coalesce(is_public, true)
        order by (lower(coalesce(status, '')) in ('live','open','active','in_progress')) desc, start_date desc nulls last limit 1;
    else
      select * into t from public.tournaments where (slug = v or id = v) and coalesce(is_public, true) limit 1;
      if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
      tid := t.id;
      select * into c from public.competitions where id = t.competition_id;
    end if;
    select * into t from public.tournaments where id = tid;
    if tid is null then
      return jsonb_build_object('found', true, 'indexable', length(private.seo_txt(c.description, 2000)) >= 200,
        'title', c.name, 'h1', c.name, 'intro', private.seo_txt(c.description, 1500), 'sections', '[]'::jsonb);
    end if;
    select count(*) into n_teams from public.teams where tournament_id = tid;
    select count(*) into n_done from public.matches where tournament_id = tid and lower(coalesce(status, '')) in ('completed','finished','full time','full-time','ft','ended','closed');

    -- Table, one per group, using the current stage rows when they exist.
    for m in
      with rows as (
        select s.*, row_number() over (partition by s.team_id order by (s.stage_id is not null) desc, s.updated_at desc nulls last) rn
        from public.standings s where s.tournament_id = tid)
      select g, jsonb_agg(jsonb_build_array(pos, team_name, played, won, drawn, lost, goal_difference, points) order by pos) r
      from (select coalesce(nullif(group_name, ''), 'League table') g, team_name, played, won, drawn, lost, goal_difference, points,
                   row_number() over (partition by coalesce(nullif(group_name, ''), 'League table')
                     order by coalesce(rank_position, 999), points desc nulls last, goal_difference desc nulls last, goals_for desc nulls last, team_name) pos
            from rows where rn = 1) z group by g order by g
    loop
      sections := sections || jsonb_build_array(jsonb_build_object('h2', case when m.g = 'League table' then 'Standings' else m.g || ' standings' end,
        'table', jsonb_build_object('head', jsonb_build_array('#','Team','P','W','D','L','GD','Pts'), 'rows', m.r)));
    end loop;

    tmp := private.seo_match_rows(tid, true, 12);
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Latest results', 'table', jsonb_build_object('head', jsonb_build_array('Date','Home','Score','Away','Round'), 'rows', tmp))); end if;
    tmp := private.seo_match_rows(tid, false, 12);
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Upcoming fixtures', 'table', jsonb_build_object('head', jsonb_build_array('Date','Home','Time','Away','Round'), 'rows', tmp))); end if;

    select coalesce(jsonb_agg(jsonb_build_array(x.display_name, x.team, x.goals, x.assists) order by x.goals desc, x.assists desc, x.display_name), '[]'::jsonb) into tmp
    from (select tp.display_name, tm.name team, coalesce(tp.goals, 0) goals, coalesce(tp.assists, 0) assists
          from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id
          where tp.tournament_id = tid and coalesce(tp.goals, 0) > 0 order by tp.goals desc, tp.assists desc limit 15) x;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Top scorers', 'table', jsonb_build_object('head', jsonb_build_array('Player','Team','Goals','Assists'), 'rows', tmp))); end if;

    select coalesce(jsonb_agg(jsonb_build_object('label', tm.name, 'href', case when cb.slug is not null then '/clubs/' || cb.slug end) order by tm.name), '[]'::jsonb) into tmp
    from public.teams tm left join public.clubs cb on cb.id = tm.club_id and coalesce(cb.is_public, true) where tm.tournament_id = tid;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Teams (' || n_teams || ')', 'links', tmp)); end if;

    return jsonb_build_object('found', true, 'indexable', n_teams > 0 and (n_done > 0 or jsonb_array_length(private.seo_match_rows(tid, false, 1)) > 0),
      'title', case when c.name is null or t.name ilike c.name || '%' then t.name when t.name is null then c.name else c.name || ' ' || t.name end || ': table, results and fixtures',
      'h1', coalesce(c.name, t.name),
      'intro', concat_ws(' ',
        nullif(private.seo_txt(coalesce(c.description, t.description), 900), ''),
        format('%s is a %s competition%s with %s teams.', coalesce(t.name, c.name), lower(coalesce(c.sport, t.sport, 'football')),
               coalesce(' based in ' || nullif(c.location_city, ''), ''), n_teams),
        case when n_done > 0 then format('%s matches have been played so far. The table, results, fixtures and top scorers below update from the official match records.', n_done)
             else 'Fixtures, results and the table appear here as the season is played.' end),
      'sections', sections);
  end if;

  -- Match ------------------------------------------------------------------------------------
  if k in ('matches', 'match-centre') and v is not null then
    select mm.*, tt.name tname, tt.slug tslug, cc.name cname, cc.slug cslug into m
    from public.matches mm left join public.tournaments tt on tt.id = mm.tournament_id left join public.competitions cc on cc.id = tt.competition_id
    where mm.id = v and mm.waug_event_id is null;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    select coalesce(jsonb_agg(jsonb_build_array(coalesce(e.minute::text || '''', ''), coalesce(e.player_name, 'Unknown'),
             case when e.team_id = m.home_team_id then m.home_team_name else m.away_team_name end,
             replace(initcap(replace(e.event_type, '_', ' ')), 'Penalty Goal', 'Penalty')) order by e.minute nulls last), '[]'::jsonb) into tmp
    from public.match_events e where e.match_id = m.id and lower(coalesce(e.status, 'approved')) not in ('void','rejected','deleted')
      and e.event_type in ('goal','own_goal','penalty_goal','yellow_card','red_card','second_yellow_red');
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Goals and cards', 'table', jsonb_build_object('head', jsonb_build_array('Minute','Player','Team','Event'), 'rows', tmp))); end if;
    for cl in select lp.team_id, string_agg(coalesce(lp.jersey_number::int::text || '. ', '') || lp.display_name, ', ' order by lp.jersey_number nulls last) filter (where lp.is_starting) xi,
                     string_agg(lp.display_name, ', ' order by lp.jersey_number nulls last) filter (where not lp.is_starting) subs
              from public.match_lineup_players lp join public.match_lineup_submissions s on s.id::text = lp.lineup_id
              where lp.match_id = m.id and upper(s.status) in ('APPROVED','LOCKED','MATCH_STARTED','FINALIZED') group by lp.team_id loop
      sections := sections || jsonb_build_array(jsonb_build_object('h2', (case when cl.team_id = m.home_team_id then m.home_team_name else m.away_team_name end) || ' lineup',
        'paragraphs', jsonb_build_array('Starting XI: ' || coalesce(cl.xi, 'not published'), 'Substitutes: ' || coalesce(cl.subs, 'none listed'))));
    end loop;
    sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Competition', 'links', jsonb_build_array(jsonb_build_object('label', coalesce(m.cname, m.tname, 'Competition'), 'href', '/competition/' || coalesce(m.cslug, m.tslug, m.tournament_id)))));
    return jsonb_build_object('found', true,
      'indexable', lower(coalesce(m.status, '')) in ('completed','finished','full time','full-time','ft','ended','closed','live') or jsonb_array_length(sections) > 2,
      'title', m.home_team_name || ' ' || case when m.home_score is not null and lower(coalesce(m.status,'')) not in ('scheduled','upcoming','') then m.home_score || '-' || m.away_score else 'vs' end || ' ' || m.away_team_name || coalesce(' | ' || coalesce(m.cname, m.tname), ''),
      'h1', m.home_team_name || ' vs ' || m.away_team_name,
      'intro', case
        when lower(coalesce(m.status,'')) in ('completed','finished','full time','full-time','ft','ended','closed') then
          format('%s %s-%s %s. Full-time result in %s%s, played on %s%s.', m.home_team_name, coalesce(m.home_score,0), coalesce(m.away_score,0), m.away_team_name,
                 coalesce(m.cname, m.tname, 'the competition'), coalesce(', ' || nullif(m.round_name, ''), ''), coalesce(to_char(m.match_date::date, 'FMDay DD Month YYYY'), 'a date to be confirmed'), coalesce(' at ' || nullif(m.venue, ''), ''))
        when lower(coalesce(m.status,'')) = 'live' then format('%s v %s is live now in %s. Score: %s-%s.', m.home_team_name, m.away_team_name, coalesce(m.cname, m.tname, 'the competition'), coalesce(m.home_score,0), coalesce(m.away_score,0))
        else format('%s v %s in %s%s, %s%s.', m.home_team_name, m.away_team_name, coalesce(m.cname, m.tname, 'the competition'), coalesce(', ' || nullif(m.round_name, ''), ''),
                    coalesce(to_char(m.match_date::date, 'FMDay DD Month YYYY'), 'date to be confirmed'), coalesce(' at ' || left(m.match_time, 5), '')) end,
      'sections', sections);
  end if;

  -- Player -------------------------------------------------------------------------------------
  if k in ('players', 'athlete') and v is not null then
    select * into pp from public.player_profiles where (public_slug = v or id::text = v) and coalesce(is_public, true) limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    select coalesce(sum(coalesce(appearances, 0)), 0) into n_apps from public.tournament_players where profile_id::text = pp.id::text;
    select coalesce(jsonb_agg(jsonb_build_array(coalesce(tt.name, 'Competition'), coalesce(tm.name, ''), coalesce(tp.appearances,0), coalesce(tp.goals,0), coalesce(tp.assists,0), coalesce(tp.yellow_cards,0), coalesce(tp.red_cards,0)) order by tt.start_date desc nulls last), '[]'::jsonb) into tmp
    from public.tournament_players tp left join public.tournaments tt on tt.id = tp.tournament_id left join public.teams tm on tm.id = tp.team_id
    where tp.profile_id::text = pp.id::text and lower(coalesce(tp.status, 'active')) not in ('withdrawn','rejected');
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Competition record', 'table', jsonb_build_object('head', jsonb_build_array('Competition','Team','Apps','Goals','Assists','Yellow','Red'), 'rows', tmp))); end if;
    return jsonb_build_object('found', true, 'indexable', n_apps > 0 or length(private.seo_txt(pp.bio, 2000)) >= 160,
      'title', pp.full_name || ': stats and profile', 'h1', pp.full_name,
      'intro', concat_ws(' ', format('%s%s%s on SKOR Africa.', pp.full_name, coalesce(', ' || lower(nullif(pp.primary_position, '')), ''), coalesce(' from ' || nullif(pp.nationality, ''), '')),
        case when n_apps > 0 then format('%s official appearances recorded across SKOR competitions.', n_apps) end, nullif(private.seo_txt(pp.bio, 900), '')),
      'sections', sections);
  end if;

  -- Club ---------------------------------------------------------------------------------------
  if k in ('clubs', 'club') and v is not null and coalesce(seg[3], '') = '' then
    select * into cl from public.clubs where (slug = v or id::text = v) and coalesce(is_public, true) limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    select coalesce(jsonb_agg(jsonb_build_array(coalesce(to_char(x.match_date::date, 'DD Mon YYYY'), ''), x.home_team_name, coalesce(x.home_score,0) || ' - ' || coalesce(x.away_score,0), x.away_team_name, '/matches/' || x.id) order by x.match_date desc), '[]'::jsonb) into tmp
    from (select mm.* from public.matches mm join public.teams tm on tm.id in (mm.home_team_id, mm.away_team_id) and tm.club_id = cl.id
          where mm.waug_event_id is null and lower(coalesce(mm.status,'')) in ('completed','finished','full time','full-time','ft','ended','closed')
          order by mm.match_date desc nulls last limit 12) x;
    n_done := jsonb_array_length(tmp);
    if n_done > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Recent results', 'table', jsonb_build_object('head', jsonb_build_array('Date','Home','Score','Away'), 'rows', tmp))); end if;
    select coalesce(jsonb_agg(jsonb_build_array(coalesce(x.jersey_number::text, ''), x.display_name, coalesce(x.position, ''), coalesce(x.goals, 0)) order by x.jersey_number nulls last, x.display_name), '[]'::jsonb), count(*) into tmp, n_teams
    from (select distinct on (tp.display_name) tp.* from public.tournament_players tp join public.teams tm on tm.id = tp.team_id and tm.club_id = cl.id
          join public.tournaments tt on tt.id = tp.tournament_id where lower(coalesce(tp.status, 'active')) not in ('withdrawn','rejected')
          order by tp.display_name, tt.start_date desc nulls last) x;
    if n_teams > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Squad', 'table', jsonb_build_object('head', jsonb_build_array('No.','Player','Position','Goals'), 'rows', tmp))); end if;
    return jsonb_build_object('found', true, 'indexable', n_done > 0 or n_teams >= 11,
      'title', cl.name || ': squad, results and fixtures', 'h1', cl.name,
      'intro', concat_ws(' ', format('%s is a %s club%s%s.', cl.name, lower(coalesce(cl.sport, 'football')), coalesce(' from ' || nullif(cl.city, ''), ''), coalesce(', founded in ' || cl.founded_year, '')),
        nullif(private.seo_txt(cl.description, 900), ''), coalesce('Home ground: ' || nullif(cl.home_ground, '') || '.', '')),
      'sections', sections);
  end if;

  -- Article ------------------------------------------------------------------------------------
  if k = 'blog' and v is not null then
    select * into b from public.blog_posts where slug = v and lower(coalesce(status, '')) = 'published' limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    words := coalesce(array_length(regexp_split_to_array(private.seo_txt(b.content, 100000), '\s+'), 1), 0);
    return jsonb_build_object('found', true, 'indexable', words >= 150, 'article', true,
      'title', b.title, 'h1', b.title,
      'intro', concat_ws(' · ', nullif(b.author_name, ''), to_char(b.published_at, 'DD Mon YYYY'), nullif(b.category, '')),
      'body', private.seo_txt(b.content, 60000), 'source_url', b.source_url, 'sections', '[]'::jsonb);
  end if;

  -- Competitions directory ---------------------------------------------------------------------
  if path = '/competitions' or path = '/' then
    select coalesce(jsonb_agg(jsonb_build_object('label', x.name || coalesce(' (' || x.location_city || ')', ''), 'href', '/competition/' || coalesce(x.slug, x.id)) order by x.name), '[]'::jsonb) into tmp
    from public.competitions x where coalesce(x.is_public, true) and exists (select 1 from public.tournaments tt join public.teams tm on tm.tournament_id = tt.id where tt.competition_id = x.id);
    sections := jsonb_build_array(jsonb_build_object('h2', 'Competitions on SKOR Africa', 'links', tmp));
    select coalesce(jsonb_agg(jsonb_build_array(x.d, x.home_team_name, x.sc, x.away_team_name, x.comp, '/matches/' || x.id) order by x.match_date desc), '[]'::jsonb) into tmp
    from (select mm.id, mm.match_date, to_char(mm.match_date::date, 'DD Mon') d, mm.home_team_name, mm.away_team_name, coalesce(mm.home_score,0) || ' - ' || coalesce(mm.away_score,0) sc, coalesce(cc.name, tt.name) comp
          from public.matches mm join public.tournaments tt on tt.id = mm.tournament_id left join public.competitions cc on cc.id = tt.competition_id
          where mm.waug_event_id is null and lower(coalesce(mm.status,'')) in ('completed','finished','full time','full-time','ft','ended','closed') and coalesce(tt.is_public, true)
          order by mm.match_date desc nulls last limit 15) x;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Latest results', 'table', jsonb_build_object('head', jsonb_build_array('Date','Home','Score','Away','Competition'), 'rows', tmp))); end if;
    select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb) into tmp
    from (select title, slug, published_at from public.blog_posts where lower(coalesce(status,'')) = 'published' and slug is not null order by published_at desc nulls last limit 10) x;
    if jsonb_array_length(tmp) > 0 then sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Latest stories', 'links', tmp)); end if;
    return jsonb_build_object('found', true, 'indexable', true, 'sections', sections);
  end if;

  return jsonb_build_object('found', false, 'indexable', null);
end $$;

revoke all on function public.seo_page_content(text) from public;
grant execute on function public.seo_page_content(text) to anon, authenticated;
