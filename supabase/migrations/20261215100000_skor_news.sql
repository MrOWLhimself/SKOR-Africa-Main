-- v364 SKOR News: /news foundations, match slugs, data RPCs for widgets, Team of the Week drafts, news ad slots.
-- Reuses the existing tables (blog_posts, newsroom_authors, matches, match_events, match_lineup_players,
-- player_match_ratings, fan_motm_votes, page_views, commercial_* and ad_placements). Safe to re-run.

-- ---------------------------------------------------------------- helpers
create or replace function private.news_slugify(p text) returns text language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(replace(lower(coalesce(p, '')), '&', 'and'), '[^a-z0-9]+', '-', 'g'))
$$;

-- Readable name for an all-caps competition name: "COSIT FRESHERS CUP" -> "COSIT Freshers Cup".
create or replace function private.news_title_case(p text) returns text language plpgsql immutable set search_path = '' as $$
declare w text; out text[] := '{}'; common text[] := array['cup','the','of','and','for','in','on','league','games','open','super','inter','youth','women','men','boys','girls','city','state','campus','season','final','finals','fc','sc','fa'];
begin
  if p is null or p <> upper(p) or p !~ '[A-Z]' then return p; end if;
  foreach w in array regexp_split_to_array(trim(p), '\s+') loop
    if w ~ '[0-9]' or (length(regexp_replace(w, '[^A-Za-z]', '', 'g')) <= 5 and not (lower(regexp_replace(w, '[^A-Za-z]', '', 'g')) = any(common))) then out := out || w;
    elsif lower(w) in ('fc', 'sc', 'fa') then out := out || upper(w);
    else out := out || initcap(lower(w)); end if;
  end loop;
  return array_to_string(out, ' ');
end $$;

-- ---------------------------------------------------------------- redirect map
create table if not exists public.news_redirects (
  from_path text primary key,
  to_path text not null,
  reason text,
  hits bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.news_redirects enable row level security;
do $$ begin
  drop policy if exists news_redirects_read on public.news_redirects;
  create policy news_redirects_read on public.news_redirects for select using (true);
  drop policy if exists news_redirects_admin on public.news_redirects;
  create policy news_redirects_admin on public.news_redirects for all using (coalesce(public.is_admin(), false)) with check (coalesce(public.is_admin(), false));
end $$;
grant select on public.news_redirects to anon, authenticated;

-- Pattern redirects are served by .htaccess; this table records the exact ones (renamed article slugs, legacy pages).
insert into public.news_redirects (from_path, to_path, reason) values
  ('/newsroom', '/news', 'newsroom moved'), ('/blog', '/news', 'blog moved'), ('/reports', '/news/reports', 'reports moved'),
  ('/newsroom?edition=magazine', '/news/magazine', 'magazine edition'), ('/newsroom?edition=analysis', '/news/analysis', 'analysis edition')
on conflict (from_path) do nothing;

-- ---------------------------------------------------------------- article fields
alter table public.blog_posts
  add column if not exists is_pinned boolean not null default false,
  add column if not exists pinned_until timestamptz,
  add column if not exists priority text not null default 'normal',
  add column if not exists review_flag text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'blog_posts_priority_check') then
    alter table public.blog_posts add constraint blog_posts_priority_check check (priority in ('low', 'normal', 'high'));
  end if;
end $$;

create or replace function private.news_reserved_slugs() returns text[] language sql immutable set search_path = '' as $$
  select array['competition','tag','author','magazine','archive','reports','search','preview','rss','rss.xml','sitemap','sitemap.xml',
    'how-skor-ratings-work','latest','news','analysis','football','match-reports','campus-sports','campus-sport','grassroots','athletics',
    'features','interviews','clubs','data-and-records','basketball','transfers','women-s-sport','womens-sport','international','gatig','waug',
    'exclusives','women-who-play','team-of-the-week']
$$;

-- Reserved words can never be article slugs; renamed published slugs keep working through the redirect map;
-- SEO title and description fill themselves from the headline and standfirst when left empty.
create or replace function private.news_blog_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.slug is not null and lower(new.slug) = any(private.news_reserved_slugs()) then
    raise exception 'The web address "%" is reserved for a SKOR News page. Choose another slug.', new.slug using errcode = '23514';
  end if;
  if nullif(trim(coalesce(new.seo_title, '')), '') is null and new.title is not null then new.seo_title := left(trim(new.title), 60); end if;
  if nullif(trim(coalesce(new.seo_description, '')), '') is null then
    new.seo_description := left(trim(regexp_replace(coalesce(nullif(new.subtitle, ''), new.excerpt, ''), '\s+', ' ', 'g')), 155);
  end if;
  if tg_op = 'UPDATE' and old.slug is not null and new.slug is distinct from old.slug and lower(coalesce(old.status, '')) = 'published' then
    insert into public.news_redirects (from_path, to_path, reason) values ('/news/' || old.slug, '/news/' || new.slug, 'slug changed')
      on conflict (from_path) do update set to_path = excluded.to_path, reason = excluded.reason;
    update public.news_redirects set to_path = '/news/' || new.slug where to_path = '/news/' || old.slug;
    delete from public.news_redirects where from_path = '/news/' || new.slug;
  end if;
  return new;
end $$;
drop trigger if exists news_blog_guard on public.blog_posts;
create trigger news_blog_guard before insert or update on public.blog_posts for each row execute function private.news_blog_guard();

-- ---------------------------------------------------------------- competitions and sections
alter table public.competitions
  add column if not exists display_name text,
  add column if not exists family_safe boolean not null default true;

create table if not exists public.news_sections (
  slug text primary key,
  label text not null,
  family_safe boolean not null default false,
  sort_order integer not null default 0
);
alter table public.news_sections enable row level security;
do $$ begin
  drop policy if exists news_sections_read on public.news_sections;
  create policy news_sections_read on public.news_sections for select using (true);
  drop policy if exists news_sections_admin on public.news_sections;
  create policy news_sections_admin on public.news_sections for all using (coalesce(public.is_admin(), false)) with check (coalesce(public.is_admin(), false));
end $$;
grant select on public.news_sections to anon, authenticated;
insert into public.news_sections (slug, label, family_safe, sort_order) values
  ('football', 'Football', false, 1), ('match-reports', 'Match reports', false, 2), ('campus-sports', 'Campus sport', true, 3),
  ('grassroots', 'Grassroots', true, 4), ('athletics', 'Athletics', true, 5), ('features', 'Features', false, 6), ('analysis', 'Analysis', false, 7),
  ('basketball', 'Basketball', false, 8), ('interviews', 'Interviews', false, 9), ('transfers', 'Transfers', false, 10),
  ('women-s-sport', 'Women''s sport', true, 11), ('international', 'International', false, 12), ('clubs', 'Clubs', false, 13),
  ('data-and-records', 'Data & records', false, 14), ('news', 'News', false, 15), ('gatig', 'GATIG', true, 16), ('waug', 'WAUG', true, 17)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- readable match addresses
-- Kept in their own table so slugs never touch the matches row (verified matches are locked by triggers).
create table if not exists public.match_public_slugs (
  slug text primary key,
  match_id text not null references public.matches(id) on delete cascade,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists match_public_slugs_current on public.match_public_slugs (match_id) where is_current;
create index if not exists match_public_slugs_match on public.match_public_slugs (match_id);
alter table public.match_public_slugs enable row level security;
do $$ begin
  drop policy if exists match_public_slugs_read on public.match_public_slugs;
  create policy match_public_slugs_read on public.match_public_slugs for select using (true);
end $$;
grant select on public.match_public_slugs to anon, authenticated;

create or replace function private.match_slug_base(p_match_id text) returns text language plpgsql stable security definer set search_path = '' as $$
declare m record; edition text; round text; h text; a text;
begin
  select mm.*, t.name as tname, c.name as cname into m from public.matches mm
    left join public.tournaments t on t.id = mm.tournament_id left join public.competitions c on c.id = mm.competition_id where mm.id = p_match_id;
  if not found or nullif(trim(coalesce(m.home_team_name, '')), '') is null or nullif(trim(coalesce(m.away_team_name, '')), '') is null then return null; end if;
  edition := private.news_slugify(coalesce(m.tname, m.cname, m.event_name));
  round := private.news_slugify(coalesce(nullif(m.round_name, ''), case when m.matchweek is not null then 'matchday ' || m.matchweek end, nullif(m.group_name, ''), ''));
  h := regexp_replace(private.news_slugify(m.home_team_name), '-fc$', ''); a := regexp_replace(private.news_slugify(m.away_team_name), '-fc$', '');
  if h = '' or a = '' then return null; end if;
  return left(concat_ws('-', nullif(edition, ''), nullif(round, ''), h, 'vs', a, to_char(m.match_date, 'YYYY-MM-DD')), 160);
end $$;

create or replace function private.assign_match_slug(p_match_id text) returns text language plpgsql security definer set search_path = '' as $$
declare base text; s text; cur text;
begin
  base := private.match_slug_base(p_match_id);
  if base is null then return null; end if;
  select slug into cur from public.match_public_slugs where match_id = p_match_id and is_current;
  if cur is not null and (cur = base or cur = base || '-' || left(replace(p_match_id, '-', ''), 6)) then return cur; end if;
  s := base;
  if exists (select 1 from public.match_public_slugs where slug = s and match_id <> p_match_id) then s := base || '-' || left(replace(p_match_id, '-', ''), 6); end if;
  if exists (select 1 from public.match_public_slugs where slug = s and match_id <> p_match_id) then return cur; end if;
  update public.match_public_slugs set is_current = false where match_id = p_match_id and is_current and slug <> s;
  insert into public.match_public_slugs (slug, match_id, is_current) values (s, p_match_id, true)
    on conflict (slug) do update set is_current = true where public.match_public_slugs.match_id = p_match_id;
  return s;
end $$;

create or replace function private.match_slug_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin perform private.assign_match_slug(new.id); exception when others then null; end; -- an address must never block a match save
  return new;
end $$;
drop trigger if exists match_public_slug on public.matches;
create trigger match_public_slug after insert or update of home_team_name, away_team_name, match_date, round_name, matchweek, tournament_id on public.matches
  for each row execute function private.match_slug_trigger();

select private.assign_match_slug(id) from public.matches where not exists (select 1 from public.match_public_slugs s where s.match_id = matches.id) order by created_at;

create or replace function public.resolve_match_slug(p_slug text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('match_id', s.match_id, 'slug', (select c.slug from public.match_public_slugs c where c.match_id = s.match_id and c.is_current), 'current', s.is_current)
  from public.match_public_slugs s where s.slug = lower(p_slug) limit 1
$$;
grant execute on function public.resolve_match_slug(text) to anon, authenticated;

-- ---------------------------------------------------------------- story lists
create or replace function private.news_story_json(b public.blog_posts) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'title', b.title, 'subtitle', b.subtitle, 'excerpt', b.excerpt, 'cover_image', b.cover_image,
    'cover_image_url', b.cover_image_url, 'cover_image_alt', b.cover_image_alt, 'newsroom_section', b.newsroom_section, 'category', b.category,
    'source_type', b.source_type, 'author', b.author, 'author_name', b.author_name, 'author_slug', b.author_slug, 'reading_time', b.reading_time,
    'view_count', b.view_count, 'published_at', b.published_at, 'created_at', b.created_at, 'updated_at', b.updated_at, 'competition_id', b.competition_id,
    'match_id', b.match_id, 'tags', b.tags, 'priority', b.priority, 'is_pinned', b.is_pinned)
$$;

create or replace function public.news_tag_stories(p_slug text, p_limit integer default 24, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_slug text := private.news_slugify(p_slug); v jsonb;
begin
  with hits as (
    select b.id, coalesce(b.published_at, b.created_at) ts from public.blog_posts b
    where lower(b.status) = 'published' and b.slug is not null and (b.published_at is null or b.published_at <= now())
      and exists (select 1 from unnest(b.tags) t where private.news_slugify(t) = v_slug)),
  page as (select id, ts from hits order by ts desc limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0))
  select jsonb_build_object(
    'slug', v_slug,
    'tag', (select t from public.blog_posts b join hits h on h.id = b.id, unnest(b.tags) t where private.news_slugify(t) = v_slug limit 1),
    'total', (select count(*) from hits),
    'stories', coalesce((select jsonb_agg(private.news_story_json(b) order by pg.ts desc) from page pg join public.blog_posts b on b.id = pg.id), '[]'::jsonb),
    'club', (select jsonb_build_object('name', cl.name, 'slug', cl.slug, 'logo', cl.logo_url) from public.clubs cl
      where private.news_slugify(cl.name) = v_slug and coalesce(cl.is_public, true) and cl.slug is not null limit 1),
    'competition', (select jsonb_build_object('id', c.id, 'name', coalesce(c.display_name, private.news_title_case(c.name)), 'slug', c.slug, 'logo', c.logo_url)
      from public.competitions c where (private.news_slugify(c.name) = v_slug or private.news_slugify(c.display_name) = v_slug) and coalesce(c.is_public, true) limit 1)
  ) into v;
  return v;
end $$;
grant execute on function public.news_tag_stories(text, integer, integer) to anon, authenticated;

-- Most read: real page views of /news/<slug> (and old /blog/<slug>) over the last N days.
create or replace function public.news_most_read(p_days integer default 7, p_limit integer default 5) returns jsonb
language sql stable security definer set search_path = '' as $$
  with v as (
    select substring(page_path from '^/(?:news|blog)/([a-z0-9-]+)/?$') as slug, count(*) as n
    from public.page_views
    where created_at > now() - make_interval(days => least(greatest(p_days, 1), 31)) and page_path ~ '^/(news|blog)/[a-z0-9-]+/?$'
    group by 1),
  top as (select b.id, v.n from v join public.blog_posts b on b.slug = v.slug and lower(b.status) = 'published' order by v.n desc limit least(greatest(p_limit, 1), 20))
  select coalesce(jsonb_agg(private.news_story_json(b) || jsonb_build_object('views', top.n) order by top.n desc), '[]'::jsonb)
  from top join public.blog_posts b on b.id = top.id
$$;
grant execute on function public.news_most_read(integer, integer) to anon, authenticated;

-- ---------------------------------------------------------------- competition strip: table top 5 + top scorers
create or replace function public.news_competition_strip(p_competition_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t record; v_stage text; v_groups integer; standings jsonb; scorers jsonb;
begin
  select tt.id, tt.name into t from public.tournaments tt
   where tt.competition_id = p_competition_id and coalesce(tt.is_public, true)
   order by exists (select 1 from public.matches m where m.tournament_id = tt.id and m.match_date >= current_date - 30) desc, coalesce(tt.start_date, tt.created_at::date) desc nulls last limit 1;
  if t.id is null then return null; end if;
  select s.stage_id into v_stage from public.standings s where s.tournament_id = t.id order by s.updated_at desc nulls last limit 1;
  select count(distinct coalesce(s.group_name, '')) into v_groups from public.standings s where s.tournament_id = t.id and s.stage_id is not distinct from v_stage;
  if v_groups = 1 then
    select jsonb_agg(x order by rn) into standings from (
      select row_number() over (order by coalesce(s.rank_position, 999), s.points desc, s.goal_difference desc, s.goals_for desc) rn,
        s.team_id, s.team_name, s.played, s.won, s.drawn, s.lost, s.goal_difference gd, s.points, (select tm.logo_url from public.teams tm where tm.id = s.team_id) logo
      from public.standings s where s.tournament_id = t.id and s.stage_id is not distinct from v_stage order by rn limit 5) x;
  end if;
  select jsonb_agg(x order by x.goals desc, x.assists desc) into scorers from (
    select tp.id, tp.display_name name, coalesce(tp.goals, 0) goals, coalesce(tp.assists, 0) assists, tp.photo_url photo, tm.name team, tm.logo_url team_logo
    from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id
    where tp.tournament_id = t.id and coalesce(tp.goals, 0) > 0 order by tp.goals desc, tp.assists desc nulls last limit 5) x;
  return jsonb_build_object('tournament_id', t.id, 'tournament', t.name, 'standings', standings, 'scorers', scorers);
end $$;
grant execute on function public.news_competition_strip(text) to anon, authenticated;

-- ---------------------------------------------------------------- one call for every match widget in an article
create or replace function public.news_match_bundle(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m record; v jsonb;
begin
  select mm.*, t.name tname, t.players_on_field, c.id cid, c.name cname, c.display_name cdisplay, c.slug cslug, c.logo_url clogo,
    (select tm.logo_url from public.teams tm where tm.id = mm.home_team_id) hlogo, (select tm.logo_url from public.teams tm where tm.id = mm.away_team_id) alogo,
    (select tm.coach_name from public.teams tm where tm.id = mm.home_team_id) hcoach, (select tm.coach_name from public.teams tm where tm.id = mm.away_team_id) acoach,
    (select s.slug from public.match_public_slugs s where s.match_id = mm.id and s.is_current) mslug
  into m from public.matches mm left join public.tournaments t on t.id = mm.tournament_id left join public.competitions c on c.id = coalesce(mm.competition_id, t.competition_id)
  where mm.id = p_match_id and coalesce(mm.is_public, true);
  if not found then return null; end if;
  v := jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'slug', m.mslug, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id,
      'home_logo', m.hlogo, 'away_logo', m.alogo, 'home_score', m.home_score, 'away_score', m.away_score, 'home_pens', coalesce(m.home_penalty_score, m.home_score_pens),
      'away_pens', coalesce(m.away_penalty_score, m.away_score_pens), 'status', m.status, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue,
      'round', m.round_name, 'stage', m.stage, 'group', m.group_name, 'matchweek', m.matchweek, 'minute', m.match_minute, 'result_type', m.result_type,
      'tournament_id', m.tournament_id, 'tournament', m.tname, 'players_on_field', m.players_on_field, 'motm', m.man_of_match_name,
      'home_coach', m.hcoach, 'away_coach', m.acoach, 'fan_motm_closes_at', m.fan_motm_closes_at),
    'competition', jsonb_build_object('id', m.cid, 'name', coalesce(m.cdisplay, private.news_title_case(m.cname)), 'slug', m.cslug, 'logo', m.clogo),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'type', e.event_type, 'minute', e.minute, 'team_id', e.team_id, 'player', e.player_name,
        'player_id', e.player_id, 'related', e.related_player_name, 'period', e.period) order by e.minute nulls last, e.event_second nulls last, e.created_at)
      from public.match_events e where e.match_id = m.id and e.event_type in ('goal', 'penalty_goal', 'own_goal', 'yellow_card', 'red_card', 'second_yellow', 'second_yellow_red', 'substitution')
        and (e.status is null or lower(e.status) in ('approved', 'confirmed', 'verified', 'published'))
        and upper(coalesce(e.period, '')) not in ('PENALTIES', 'PENALTY_SHOOTOUT')), '[]'::jsonb),
    'lineups', coalesce((select jsonb_agg(jsonb_build_object('team_id', lp.team_id, 'name', lp.display_name, 'number', coalesce(lp.jersey_number, lp.registered_jersey_number),
        'position', lp.position, 'starting', coalesce(lp.is_starting, false), 'captain', coalesce(lp.is_captain, false), 'gk', coalesce(lp.is_goalkeeper, false),
        'in', lp.subbed_in_minute, 'out', lp.subbed_out_minute, 'tp_id', lp.tournament_player_id, 'photo', coalesce(lp.photo_url, tp.photo_url),
        'rating', (select round(r.final_rating, 1) from public.player_match_ratings r where r.match_id = m.id and r.tournament_player_id = lp.tournament_player_id and r.eligible and r.final_rating is not null limit 1))
        order by coalesce(lp.is_starting, false) desc, lp.order_index nulls last, lp.bench_order nulls last, lp.jersey_number nulls last)
      from public.match_lineup_players lp left join public.tournament_players tp on tp.id = lp.tournament_player_id where lp.match_id = m.id), '[]'::jsonb),
    'team_stats', coalesce((select jsonb_agg(jsonb_build_object('team_id', s.team_id, 'shots', s.shots, 'shots_on_target', s.shots_on_target, 'corners', s.corners,
        'fouls', s.fouls, 'yellow_cards', s.yellow_cards, 'red_cards', s.red_cards, 'saves', s.saves, 'possession', s.possession, 'offsides', s.offsides))
      from public.match_team_statistics_v2 s where s.match_id = m.id), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(x order by x.rating desc) from (
        select r.tournament_player_id tp_id, round(r.final_rating, 1) rating, r.team_id, tp.display_name name, tp.photo_url photo, tm.name team
        from public.player_match_ratings r join public.tournament_players tp on tp.id = r.tournament_player_id left join public.teams tm on tm.id = r.team_id
        where r.match_id = m.id and r.eligible and r.final_rating is not null order by r.final_rating desc limit 3) x), '[]'::jsonb),
    'fan', (select jsonb_build_object('player_id', f.player_id, 'votes', f.n, 'total', (select count(*) from public.fan_motm_votes z where z.match_id = m.id),
        'name', (select tp.display_name from public.tournament_players tp where tp.id = f.player_id), 'closes_at', m.fan_motm_closes_at,
        'closed', m.fan_motm_closes_at is not null and m.fan_motm_closes_at < now())
      from (select player_id, count(*) n from public.fan_motm_votes where match_id = m.id group by player_id order by count(*) desc limit 1) f),
    'standings', case when coalesce(m.stage_type, m.stage, '') ~* '(group|league)' or m.group_name is not null then coalesce((select jsonb_agg(x order by x.rn) from (
        select row_number() over (order by coalesce(s.rank_position, 999), s.points desc, s.goal_difference desc, s.goals_for desc) rn, s.team_id, s.team_name, s.played,
          s.won, s.drawn, s.lost, s.goal_difference gd, s.points, (select tm.logo_url from public.teams tm where tm.id = s.team_id) logo
        from public.standings s where s.tournament_id = m.tournament_id and (m.group_name is null or s.group_name is not distinct from m.group_name)
          and s.stage_id is not distinct from coalesce(m.stage_id, (select s2.stage_id from public.standings s2 where s2.tournament_id = m.tournament_id order by s2.updated_at desc nulls last limit 1))
        order by rn limit 8) x), null) end,
    'form', jsonb_build_object(
      'home', coalesce((select jsonb_agg(x order by x.d desc) from (select fm.id, fm.match_date d, fm.home_team_name home, fm.away_team_name away, fm.home_score hs, fm.away_score aws,
          case when (fm.home_team_id = m.home_team_id and fm.home_score > fm.away_score) or (fm.away_team_id = m.home_team_id and fm.away_score > fm.home_score) then 'W'
               when fm.home_score = fm.away_score then 'D' else 'L' end r
        from public.matches fm where fm.tournament_id = m.tournament_id and fm.id <> m.id and lower(coalesce(fm.status, '')) in ('completed', 'finished') and fm.match_date <= m.match_date
          and (fm.home_team_id = m.home_team_id or fm.away_team_id = m.home_team_id) order by fm.match_date desc, fm.match_time desc nulls last limit 5) x), '[]'::jsonb),
      'away', coalesce((select jsonb_agg(x order by x.d desc) from (select fm.id, fm.match_date d, fm.home_team_name home, fm.away_team_name away, fm.home_score hs, fm.away_score aws,
          case when (fm.home_team_id = m.away_team_id and fm.home_score > fm.away_score) or (fm.away_team_id = m.away_team_id and fm.away_score > fm.home_score) then 'W'
               when fm.home_score = fm.away_score then 'D' else 'L' end r
        from public.matches fm where fm.tournament_id = m.tournament_id and fm.id <> m.id and lower(coalesce(fm.status, '')) in ('completed', 'finished') and fm.match_date <= m.match_date
          and (fm.home_team_id = m.away_team_id or fm.away_team_id = m.away_team_id) order by fm.match_date desc, fm.match_time desc nulls last limit 5) x), '[]'::jsonb)),
    'bracket', case when coalesce(m.stage_type, m.stage, '') ~* 'knock' or m.round_name ~* '(final|semi|quarter|round of|play-?off)' then coalesce((select jsonb_agg(x order by x.d, x.t) from (
        select km.id, km.round_name round, km.home_team_name home, km.away_team_name away, km.home_score hs, km.away_score aws, km.status, km.match_date d, km.match_time t,
          (select s.slug from public.match_public_slugs s where s.match_id = km.id and s.is_current) slug
        from public.matches km where km.tournament_id = m.tournament_id and (coalesce(km.stage_type, km.stage, '') ~* 'knock' or km.round_name ~* '(final|semi|quarter|round of|play-?off)')
          and km.match_date >= m.match_date and coalesce(km.is_public, true) order by km.match_date, km.match_time nulls last limit 15) x), null) end
  );
  return v;
end $$;
grant execute on function public.news_match_bundle(text) to anon, authenticated;

-- Player card: competition season numbers and the last five SKOR ratings.
create or replace function public.news_player_card(p_tournament_player_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', tp.id, 'name', tp.display_name, 'photo', tp.photo_url, 'position', tp.position, 'number', tp.jersey_number,
    'team', tm.name, 'team_logo', tm.logo_url, 'goals', coalesce(tp.goals, 0), 'assists', coalesce(tp.assists, 0), 'appearances', coalesce(tp.appearances, 0),
    'clean_sheets', coalesce(tp.clean_sheets, 0), 'saves', coalesce(tp.goalkeeper_saves, 0), 'motm', coalesce(tp.motm_awards, 0), 'avg_rating', round(tp.avg_rating, 2),
    'tournament', t.name,
    'trend', coalesce((select jsonb_agg(x order by x.d) from (select m.match_date d, round(r.final_rating, 1) rating, case when m.home_team_id = tp.team_id then m.away_team_name else m.home_team_name end opp
      from public.player_match_ratings r join public.matches m on m.id = r.match_id where r.tournament_player_id = tp.id and r.eligible and r.final_rating is not null
      order by m.match_date desc limit 5) x), '[]'::jsonb))
  from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id left join public.tournaments t on t.id = tp.tournament_id
  where tp.id = p_tournament_player_id
$$;
grant execute on function public.news_player_card(text) to anon, authenticated;

-- Top scorers for a competition's current edition (the Golden Boot widget).
create or replace function public.news_top_scorers(p_competition_id text, p_limit integer default 5) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.news_competition_strip(p_competition_id) -> 'scorers'
$$;
grant execute on function public.news_top_scorers(text, integer) to anon, authenticated;

-- Rating explainer: the active rating model and its rules.
create or replace function public.news_rating_model() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', rc.name, 'version', rc.version, 'baseline', rc.baseline_rating, 'min', rc.minimum_rating, 'max', rc.maximum_rating,
    'description', rc.description, 'rules', coalesce((select jsonb_agg(jsonb_build_object('code', r.stat_code, 'label', r.label, 'weight', r.weight, 'position', r.position_group,
      'cap_positive', r.cap_positive, 'cap_negative', r.cap_negative) order by r.sort_order) from public.rating_rules r where r.rating_configuration_id = rc.id and r.enabled), '[]'::jsonb))
  from public.rating_configurations rc where rc.active and rc.sport = 'football' order by rc.version desc limit 1
$$;
grant execute on function public.news_rating_model() to anon, authenticated;

-- ---------------------------------------------------------------- Team of the Week from SKOR ratings
create or replace function public.news_totw_build(p_competition_id text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare n integer; shape integer[]; pool jsonb; picked jsonb := '[]'::jsonb; used text[] := '{}'; need integer; i integer; r jsonb;
  groups text[] := array['GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD']; v_matches integer;
begin
  select coalesce(max(t.players_on_field), 11) into n from public.tournaments t where t.competition_id = p_competition_id;
  shape := case when n <= 5 then array[1, 2, 1, 1] when n <= 7 then array[1, 2, 3, 1] when n <= 9 then array[1, 3, 3, 1] else array[1, 4, 3, 3] end;
  with rated as (
    select pr.tournament_player_id tp_id, pr.match_id, pr.final_rating, pr.position_group, tp.display_name, tp.photo_url, tp.position, tm.name team, tm.logo_url team_logo
    from public.player_match_ratings pr join public.matches m on m.id = pr.match_id
      join public.tournament_players tp on tp.id = pr.tournament_player_id left join public.teams tm on tm.id = pr.team_id
    where coalesce(m.competition_id, (select t.competition_id from public.tournaments t where t.id = m.tournament_id)) = p_competition_id
      and m.match_date between p_from and p_to and pr.eligible and pr.final_rating is not null)
  select jsonb_agg(to_jsonb(x) order by x.rating desc, x.apps desc) into pool from (
    select tp_id, max(display_name) name, max(team) team, max(team_logo) team_logo, max(photo_url) photo,
      coalesce(max(position_group), case when max(position) ~* 'keep|gk' then 'GOALKEEPER' when max(position) ~* 'def|back' then 'DEFENDER' when max(position) ~* 'mid' then 'MIDFIELDER' else 'FORWARD' end) pos,
      round(avg(final_rating), 1) rating, count(*) apps
    from rated group by tp_id) x;
  select count(distinct pr.match_id) into v_matches from public.player_match_ratings pr join public.matches m on m.id = pr.match_id
   where coalesce(m.competition_id, (select t.competition_id from public.tournaments t where t.id = m.tournament_id)) = p_competition_id
     and m.match_date between p_from and p_to and pr.eligible and pr.final_rating is not null;
  if pool is null or coalesce(v_matches, 0) = 0 then return null; end if;
  for i in 1..4 loop
    need := shape[i];
    for r in select e from jsonb_array_elements(pool) e where e ->> 'pos' = groups[i] and not ((e ->> 'tp_id') = any(used)) limit need loop
      picked := picked || (r || jsonb_build_object('slot', groups[i])); used := used || (r ->> 'tp_id'); need := need - 1;
    end loop;
    if need > 0 and groups[i] <> 'GOALKEEPER' then
      for r in select e from jsonb_array_elements(pool) e where e ->> 'pos' <> 'GOALKEEPER' and not ((e ->> 'tp_id') = any(used)) limit need loop
        picked := picked || (r || jsonb_build_object('slot', groups[i])); used := used || (r ->> 'tp_id');
      end loop;
    end if;
  end loop;
  return jsonb_build_object('formation', array_to_string(shape[2:4], '-'), 'players_on_field', n, 'from', p_from, 'to', p_to, 'matches', v_matches, 'players', picked);
end $$;
grant execute on function public.news_totw_build(text, date, date) to anon, authenticated;

-- Every Monday: one draft "<Competition> Team of the Week" story per competition that played rated matches last week.
create or replace function private.news_create_totw_drafts() returns integer language plpgsql security definer set search_path = '' as $$
declare c record; wk date := (date_trunc('week', now() at time zone 'Africa/Lagos')::date - 7); made integer := 0; key text; nm text; slug text; label text;
begin
  for c in
    select comp.id, comp.name, comp.display_name, comp.slug from public.competitions comp
    where exists (select 1 from public.player_match_ratings pr join public.matches m on m.id = pr.match_id
                  where coalesce(m.competition_id, (select t.competition_id from public.tournaments t where t.id = m.tournament_id)) = comp.id
                    and m.match_date between wk and wk + 6 and pr.eligible group by m.competition_id having count(distinct pr.match_id) >= 2)
  loop
    key := 'totw:' || c.id || ':' || wk;
    continue when exists (select 1 from public.blog_posts where source_url = key);
    nm := coalesce(c.display_name, private.news_title_case(c.name));
    label := to_char(wk, 'FMDD Mon') || ' – ' || to_char(wk + 6, 'FMDD Mon YYYY');
    slug := private.news_slugify(nm || ' team of the week ' || to_char(wk, 'YYYY-MM-DD'));
    begin
    insert into public.blog_posts (title, slug, subtitle, excerpt, content, status, newsroom_section, category, source_type, source_url, competition_id, tags,
      author, author_slug, review_flag, priority)
    values (nm || ' Team of the Week: ' || label, slug,
      'The best-rated players in ' || nm || ' between ' || label || ', picked by SKOR Ratings.',
      'The best-rated players in ' || nm || ' between ' || label || ', picked by SKOR Ratings.',
      '<p>These are the highest-rated players in ' || nm || ' from the matches played between ' || label || '. Every player is picked on their SKOR Rating, built from the official match record.</p>'
        || '<p>[team-of-week competition=' || c.id || ' from=' || wk || ' to=' || (wk + 6) || ']</p>'
        || '<p><a href="/news/how-skor-ratings-work">How SKOR Ratings work</a></p>',
      'Draft', 'Football', 'Team of the Week', 'totw_auto', key, c.id, array[nm, 'Team of the Week'],
      'SKOR Africa Newsroom', 'skor-africa-newsroom', 'Team of the Week draft: check the XI, then publish.', 'normal');
    made := made + 1;
    exception when others then raise notice 'TOTW draft for % skipped: %', c.id, sqlerrm;
    end;
  end loop;
  return made;
end $$;

do $$ begin
  perform cron.unschedule('news-totw-drafts') where exists (select 1 from cron.job where jobname = 'news-totw-drafts');
  perform cron.schedule('news-totw-drafts', '20 5 * * 1', 'select private.news_create_totw_drafts()');
exception when others then raise notice 'cron not scheduled: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------- ads: news slots, family-safe guard, AdSense settings
alter table public.commercial_campaigns add column if not exists ad_category text not null default 'general';

insert into public.commercial_placements (placement_key, name, owner_type, owner_id, scope_type, format, availability_status, qualification_rule_version, qualification_rules,
  min_sponsorship_tier, surface, description, inventory_class, base_price_minor, currency, max_active_campaigns, rotation_mode, platform_priority_boost, organizer_sellable,
  desktop_width, desktop_height, mobile_width, mobile_height, max_file_mb)
select k, n, 'platform', 'skor', 'platform', f, 'available', 'viewable_v1', '{"min_visible_ms":1000,"min_visible_ratio":0.5,"exclude_known_bots":true,"session_dedupe_minutes":30}'::jsonb,
  'associate', 'news', d, 'platform_only', 5000000, 'NGN', 6, 'weighted', 100, false, dw, dh, mw, mh, 1
from (values
  ('news_header_leaderboard', 'News · header leaderboard', 'leaderboard', 'Under the sticky header on every /news page.', 728, 90, 320, 100),
  ('news_rail_top', 'News · right rail top', 'rectangle', 'Right column, top. Desktop only.', 300, 250, 0, 0),
  ('news_rail_sticky', 'News · right rail sticky', 'skyscraper', 'Right column, sticky while scrolling. Desktop only.', 300, 600, 0, 0),
  ('news_left_rail', 'News · article left rail', 'rectangle', 'Article left rail under Latest stories. Desktop only.', 300, 250, 0, 0),
  ('news_article_after_lead', 'News · after the lead', 'rectangle', 'In the article after the first or second paragraph.', 300, 250, 300, 250),
  ('news_article_mid_1', 'News · in-article 1', 'rectangle', 'In the article, four to five paragraphs after the lead ad.', 300, 250, 300, 250),
  ('news_article_mid_2', 'News · in-article 2', 'rectangle', 'In the article, four to five paragraphs after in-article 1.', 300, 250, 300, 250),
  ('news_article_end', 'News · article end', 'leaderboard', 'After the article body, before tags.', 728, 90, 300, 250),
  ('news_hub_between_blocks', 'News · hub between blocks', 'billboard', 'On /news between competition blocks.', 970, 250, 300, 250),
  ('news_feed_native', 'News · native card', 'native', 'A sponsored card inside story grids, every eighth card.', 640, 360, 640, 360),
  ('news_mobile_anchor', 'News · mobile anchor', 'anchor', 'Fixed bar at the bottom of phone screens. Off by default.', 0, 0, 320, 50)
) as s(k, n, f, d, dw, dh, mw, mh)
where not exists (select 1 from public.commercial_placements p where p.placement_key = s.k);

insert into public.ad_placements (placement_key, name, page_group, format, adsense_slot_id, is_enabled, config)
select k, n, 'news', f, null, k <> 'news_mobile_anchor', jsonb_build_object('reserve_desktop', rd, 'reserve_mobile', rm)
from (values
  ('news_header_leaderboard', 'News · header leaderboard', 'leaderboard', 90, 100), ('news_rail_top', 'News · right rail top', 'rectangle', 250, 0),
  ('news_rail_sticky', 'News · right rail sticky', 'skyscraper', 600, 0), ('news_left_rail', 'News · article left rail', 'rectangle', 250, 0),
  ('news_article_after_lead', 'News · after the lead', 'rectangle', 250, 250), ('news_article_mid_1', 'News · in-article 1', 'inline', 250, 250),
  ('news_article_mid_2', 'News · in-article 2', 'inline', 250, 250), ('news_article_end', 'News · article end', 'leaderboard', 90, 250),
  ('news_hub_between_blocks', 'News · hub between blocks', 'leaderboard', 250, 250), ('news_feed_native', 'News · native card', 'inline', 0, 0),
  ('news_mobile_anchor', 'News · mobile anchor', 'banner', 0, 50)
) as s(k, n, f, rd, rm)
on conflict (placement_key) do nothing;

-- Placed units only: Auto ads off so the layout stays under SKOR's control.
update public.site_settings set value = 'false', updated_at = now() where key = 'adsense_auto_ads' and value <> 'false';
insert into public.site_settings (key, value, label, description)
select k, '', l, d from (values
  ('social_tiktok_url', 'TikTok profile URL', 'Shown in the SKOR News footer once set.'),
  ('whatsapp_channel_url', 'WhatsApp channel URL', 'Join prompt after articles and footer icon once set.')
) s(k, l, d) where not exists (select 1 from public.site_settings x where x.key = s.k);

-- Betting, alcohol and adult campaigns can only run on news pages that are not family-safe.
create or replace function private.news_ad_policy_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare cat text; surface text; safe boolean; sections jsonb;
begin
  select p.surface into surface from public.commercial_placements p where p.id = new.placement_id;
  if surface is distinct from 'news' then return new; end if;
  select lower(coalesce(c.ad_category, 'general')), c.targeting -> 'news_sections' into cat, sections from public.commercial_campaigns c where c.id = new.campaign_id;
  if cat not in ('betting', 'gambling', 'alcohol', 'adult') then return new; end if;
  if new.competition_id is not null then
    select family_safe into safe from public.competitions where id = new.competition_id;
    if coalesce(safe, true) then raise exception 'A % campaign cannot target a family-safe competition.', cat using errcode = '23514'; end if;
    return new;
  end if;
  if sections is null or jsonb_typeof(sections) <> 'array' or jsonb_array_length(sections) = 0 then
    raise exception 'A % campaign must target specific news sections or a competition that is not family-safe.', cat using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements_text(sections) s join public.news_sections ns on ns.slug = s where ns.family_safe) then
    raise exception 'A % campaign cannot target a family-safe news section.', cat using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists news_ad_policy_guard on public.commercial_campaign_placements;
create trigger news_ad_policy_guard before insert or update on public.commercial_campaign_placements for each row execute function private.news_ad_policy_guard();

-- Daily delivery report for /admin/ads (qualified impressions, clicks, CTR by placement).
create or replace function public.news_ad_report(p_from date default (current_date - 30), p_to date default current_date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Admins only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x.day desc, x.campaign, x.placement) from (
    select (e.occurred_at at time zone 'Africa/Lagos')::date as day, c.name campaign, s.brand_name advertiser, p.placement_key placement,
      coalesce(e.metadata ->> 'device', 'unknown') device,
      count(*) filter (where e.event_type = 'qualified_impression' and e.qualified) impressions,
      count(*) filter (where e.event_type = 'click') clicks
    from public.commercial_ad_events e
    join public.commercial_campaign_placements cp on cp.id = e.campaign_placement_id
    join public.commercial_campaigns c on c.id = cp.campaign_id
    left join public.commercial_sponsors s on s.id = c.sponsor_id
    join public.commercial_placements p on p.id = cp.placement_id
    where (e.occurred_at at time zone 'Africa/Lagos')::date between p_from and p_to and not coalesce(e.is_bot, false)
    group by 1, 2, 3, 4, 5) x), '[]'::jsonb);
end $$;
grant execute on function public.news_ad_report(date, date) to authenticated;

-- ---------------------------------------------------------------- links built in the database move to /news
do $$ declare f record; def text; begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname in ('queue_story_social', 'seo_athlete_content', 'seo_match_content', 'public_institution_page', 'publish_institution_story', 'seo_page_content')
      and (p.prosrc like '%/blog/%' or p.prosrc like '%/newsroom%')
  loop
    def := pg_get_functiondef(f.oid);
    def := replace(replace(def, '/blog/', '/news/'), '/newsroom', '/news');
    execute def;
  end loop;
end $$;

-- ---------------------------------------------------------------- fan Player of the Match vote stays open 48 hours after full time
do $$ declare def text; begin
  select pg_get_functiondef('private.trg_open_fan_motm'::regproc) into def;
  if position('interval ''2 hours''' in def) > 0 then
    execute replace(def, 'interval ''2 hours''', 'interval ''48 hours''');
  end if;
end $$;

-- Fan vote alert: voting now stays open 48 hours.
CREATE OR REPLACE FUNCTION private.trg_alert_fan_motm_open()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare users uuid[];
begin
  if new.fan_motm_closes_at is null or old.fan_motm_closes_at is not null or new.fan_motm_closes_at <= now() then return null; end if;
  select coalesce(array_agg(distinct u) filter (where u is not null), '{}') into users from (
    select private.as_uuid(f.user_id) u from public.fan_predictions f where f.match_id = new.id
    union select c.user_id from public.fan_match_checkins c where c.match_id = new.id
    union select b.user_id from public.banter_messages b where b.match_id = new.id and b.status = 'visible') z;
  perform private.skor_fan_notify(users, 'fan_motm_open', 'Vote Fan Man of the Match',
    coalesce(new.home_team_name, '') || ' ' || coalesce(new.home_score::text, '') || '-' || coalesce(new.away_score::text, '') || ' ' || coalesce(new.away_team_name, '') || '. Who was the best player? Voting closes in 48 hours.',
    '/matches/' || new.id || '?view=result&tab=fan', 'fan-motm-open:' || new.id, 'match', new.id);
  return null;
end $function$;
