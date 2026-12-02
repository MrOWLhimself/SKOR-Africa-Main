-- SKOR Newsroom desk: canonical sections, bylines and author pages, newsroom staff roles
-- (writer / editor / publisher), guarded save RPC, scheduled publishing, breaking news,
-- live blogs, corrections, image alt/credit, match links, and richer crawler content.

-- 1. New story fields -----------------------------------------------------------------
alter table public.blog_posts
  add column if not exists cover_image_alt text,
  add column if not exists cover_image_credit text,
  add column if not exists is_breaking boolean not null default false,
  add column if not exists breaking_until timestamptz,
  add column if not exists is_live_blog boolean not null default false,
  add column if not exists live_blog_ended_at timestamptz,
  add column if not exists correction_note text,
  add column if not exists corrected_at timestamptz,
  add column if not exists author_slug text,
  add column if not exists match_id text;
create index if not exists idx_blog_posts_match on public.blog_posts (match_id) where match_id is not null;
create index if not exists idx_blog_posts_author_slug on public.blog_posts (author_slug, published_at desc) where author_slug is not null;
create index if not exists idx_blog_posts_breaking on public.blog_posts (is_breaking, published_at desc) where is_breaking;

-- 2. Canonical sections ----------------------------------------------------------------
create or replace function private.newsroom_section(p_section text, p_category text, p_source text)
returns text language sql immutable set search_path to '' as $$
  select case
    when lower(coalesce(p_source, '')) in ('verified_match_news','verified_match_data','official_data')
      or concat_ws(' ', p_section, p_category) ~* 'match report' then 'Match Reports'
    when p_section in ('News','Football','Campus Sports','Grassroots','Basketball','Athletics','Features','Interviews','Clubs',
      'Data & Records','GATIG','WAUG','International','Transfers','Women''s Sport') then p_section
    when concat_ws(' ', p_section, p_category) ~* 'gatig' then 'GATIG'
    when concat_ws(' ', p_section, p_category) ~* 'waug' then 'WAUG'
    when concat_ws(' ', p_section, p_category) ~* '(campus|university|varsity|nuga)' then 'Campus Sports'
    when concat_ws(' ', p_section, p_category) ~* 'grassroots' then 'Grassroots'
    when concat_ws(' ', p_section, p_category) ~* 'basketball' then 'Basketball'
    when concat_ws(' ', p_section, p_category) ~* 'athletics' then 'Athletics'
    when concat_ws(' ', p_section, p_category) ~* 'interview' then 'Interviews'
    when concat_ws(' ', p_section, p_category) ~* '(feature|spotlight|athlete stor|profile)' then 'Features'
    when concat_ws(' ', p_section, p_category) ~* 'club' then 'Clubs'
    when concat_ws(' ', p_section, p_category) ~* '(data|record|stat)' then 'Data & Records'
    when concat_ws(' ', p_section, p_category) ~* 'international' then 'International'
    when concat_ws(' ', p_section, p_category) ~* 'transfer' then 'Transfers'
    when concat_ws(' ', p_section, p_category) ~* 'women' then 'Women''s Sport'
    when concat_ws(' ', p_section, p_category) ~* 'football' then 'Football'
    else 'News' end
$$;
create or replace function private.newsroom_slugify(p text) returns text
language sql immutable set search_path to '' as $$
  select trim(both '-' from regexp_replace(replace(lower(coalesce(p, '')), '&', 'and'), '[^a-z0-9]+', '-', 'g'))
$$;
grant execute on function private.newsroom_section(text, text, text), private.newsroom_slugify(text) to anon, authenticated;

-- 3. Authors and staff -----------------------------------------------------------------
create table if not exists public.newsroom_authors (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  display_name text not null check (length(trim(display_name)) between 2 and 80),
  role_title text,
  bio text check (bio is null or length(bio) <= 1200),
  photo_url text,
  x_handle text,
  user_id text,
  is_house boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.newsroom_authors enable row level security;
drop policy if exists newsroom_authors_public_read on public.newsroom_authors;
create policy newsroom_authors_public_read on public.newsroom_authors for select using (is_active);
grant select on public.newsroom_authors to anon, authenticated;

insert into public.newsroom_authors (slug, display_name, role_title, bio, is_house)
values ('skor-africa-newsroom', 'SKOR Africa Newsroom', 'Newsroom',
  'The SKOR Africa Newsroom covers African sport from campus and grassroots competitions to national leagues, with match reports built from official SKOR match records.', true)
on conflict (slug) do nothing;

create table if not exists public.newsroom_staff (
  user_id text primary key,
  role text not null check (role in ('writer','editor','publisher')),
  author_slug text references public.newsroom_authors(slug) on delete set null,
  added_by text,
  created_at timestamptz not null default now()
);
alter table public.newsroom_staff enable row level security;
drop policy if exists newsroom_staff_self_read on public.newsroom_staff;
create policy newsroom_staff_self_read on public.newsroom_staff for select using (user_id = auth.uid()::text or private.current_user_is_admin());

create or replace function private.newsroom_role() returns text
language sql stable security definer set search_path to '' as $$
  select case when auth.uid() is null then null
              when private.current_user_is_admin() then 'publisher'
              else (select s.role from public.newsroom_staff s where s.user_id = auth.uid()::text) end
$$;
grant execute on function private.newsroom_role() to anon, authenticated;

create or replace function public.newsroom_my_role() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('role', private.newsroom_role(),
    'author_slug', (select s.author_slug from public.newsroom_staff s where s.user_id = auth.uid()::text))
$$;
revoke all on function public.newsroom_my_role() from public;
grant execute on function public.newsroom_my_role() to authenticated;

create or replace function public.newsroom_staff_list() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(private.newsroom_role(), '') <> 'publisher' then raise exception 'Publisher access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'role', s.role, 'author_slug', s.author_slug,
        'email', u.email, 'name', u.full_name, 'created_at', s.created_at) order by s.created_at)
      from public.newsroom_staff s left join public.app_users u on u.id = s.user_id), '[]'::jsonb),
    'authors', coalesce((select jsonb_agg(to_jsonb(a) order by a.is_house desc, a.display_name) from public.newsroom_authors a), '[]'::jsonb));
end $$;
revoke all on function public.newsroom_staff_list() from public;
grant execute on function public.newsroom_staff_list() to authenticated;

create or replace function public.newsroom_staff_set(p_email text, p_role text, p_author_slug text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid text;
begin
  if coalesce(private.newsroom_role(), '') <> 'publisher' then raise exception 'Publisher access required' using errcode = '42501'; end if;
  select id into uid from public.app_users where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if uid is null then raise exception 'No SKOR account uses that email. Ask them to sign up first.'; end if;
  if p_role is null or p_role = '' then
    delete from public.newsroom_staff where user_id = uid;
    return jsonb_build_object('removed', true);
  end if;
  if p_role not in ('writer','editor','publisher') then raise exception 'Role must be writer, editor or publisher'; end if;
  insert into public.newsroom_staff (user_id, role, author_slug, added_by)
  values (uid, p_role, nullif(p_author_slug, ''), auth.uid()::text)
  on conflict (user_id) do update set role = excluded.role, author_slug = coalesce(excluded.author_slug, public.newsroom_staff.author_slug);
  return jsonb_build_object('user_id', uid, 'role', p_role);
end $$;
revoke all on function public.newsroom_staff_set(text, text, text) from public;
grant execute on function public.newsroom_staff_set(text, text, text) to authenticated;

create or replace function public.newsroom_author_save(p_data jsonb) returns public.newsroom_authors
language plpgsql security definer set search_path to '' as $$
declare r text := private.newsroom_role(); s text; mine text; res public.newsroom_authors;
begin
  if r is null then raise exception 'Newsroom access required' using errcode = '42501'; end if;
  s := nullif(private.newsroom_slugify(coalesce(nullif(p_data->>'slug', ''), p_data->>'display_name')), '');
  if s is null then raise exception 'Author name is required'; end if;
  select author_slug into mine from public.newsroom_staff where user_id = auth.uid()::text;
  if r <> 'publisher' and s is distinct from mine then raise exception 'You can only edit your own author profile' using errcode = '42501'; end if;
  insert into public.newsroom_authors as a (slug, display_name, role_title, bio, photo_url, x_handle, user_id, is_active)
  values (s, trim(p_data->>'display_name'), nullif(trim(p_data->>'role_title'), ''), nullif(trim(p_data->>'bio'), ''),
          nullif(trim(p_data->>'photo_url'), ''), nullif(trim(both '@' from coalesce(p_data->>'x_handle', '')), ''),
          nullif(p_data->>'user_id', ''), coalesce((p_data->>'is_active')::boolean, true))
  on conflict (slug) do update set display_name = excluded.display_name, role_title = excluded.role_title, bio = excluded.bio,
    photo_url = excluded.photo_url, x_handle = excluded.x_handle, user_id = coalesce(excluded.user_id, a.user_id),
    is_active = case when r = 'publisher' then excluded.is_active else a.is_active end, updated_at = now()
  returning * into res;
  update public.blog_posts set author = res.display_name, author_name = res.display_name
   where author_slug = res.slug and author is distinct from res.display_name and not coalesce(private.is_waug_game(game_id), false);
  return res;
end $$;
revoke all on function public.newsroom_author_save(jsonb) from public;
grant execute on function public.newsroom_author_save(jsonb) to authenticated;

-- 4. Guarded save / delete -------------------------------------------------------------
create or replace function public.newsroom_save_post(p_id text, p_post jsonb) returns public.blog_posts
language plpgsql security definer set search_path to '' as $$
declare
  r text := private.newsroom_role(); uid text := auth.uid()::text;
  cur public.blog_posts; rec public.blog_posts; res public.blog_posts;
  d jsonb := coalesce(p_post, '{}'::jsonb); st text; pub timestamptz; old_st text; a public.newsroom_authors;
  allowed text[] := array['title','subtitle','slug','excerpt','content','cover_image','cover_image_url','cover_image_alt','cover_image_credit',
    'category','status','tags','author_slug','seo_title','seo_description','seo_keywords','published_at','competition_id','tournament_id',
    'player_id','club_id','match_id','newsroom_section','source_type','source_name','source_url','is_featured','is_trending','featured_rank',
    'is_breaking','breaking_until','is_live_blog','live_blog_ended_at','correction_note','youtube_url','youtube_video_id',
    'featured_competition','featured_player','featured_club'];
begin
  if r is null then raise exception 'Newsroom access required' using errcode = '42501'; end if;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into d from jsonb_each(d) e(k, v) where k = any(allowed);
  if r = 'writer' then d := d - 'is_featured' - 'is_trending' - 'featured_rank' - 'is_breaking' - 'breaking_until'; end if;
  if nullif(trim(coalesce(d->>'title', '')), '') is null and p_id is null then raise exception 'A title is required'; end if;

  if p_id is not null then
    select * into cur from public.blog_posts where id = p_id for update;
    if not found then raise exception 'Story not found'; end if;
    old_st := initcap(lower(coalesce(cur.status, 'Draft')));
    if r = 'writer' and (cur.created_by is distinct from auth.uid() and cur.author_id is distinct from uid) then
      raise exception 'Writers can only edit their own stories' using errcode = '42501'; end if;
    if r = 'writer' and old_st not in ('Draft','Review') then
      raise exception 'This story is with the editors. Ask an editor to make changes.' using errcode = '42501'; end if;
  else
    insert into public.blog_posts (title, slug, status, created_by, author_id, author, author_name, author_slug)
    values (trim(d->>'title'), 'draft-' || replace(gen_random_uuid()::text, '-', ''), 'Draft', auth.uid(), uid,
            'SKOR Africa Newsroom', 'SKOR Africa Newsroom', 'skor-africa-newsroom')
    returning * into cur;
    old_st := 'Draft';
    if r = 'writer' or not (d ? 'author_slug') then
      d := d || jsonb_build_object('author_slug', coalesce((select author_slug from public.newsroom_staff where user_id = uid), 'skor-africa-newsroom'));
    end if;
  end if;

  st := initcap(lower(coalesce(nullif(d->>'status', ''), old_st)));
  if st not in ('Draft','Review','Scheduled','Published','Archived') then raise exception 'Unknown status %', st; end if;
  if r = 'writer' and st not in ('Draft','Review') then raise exception 'Writers submit stories for review. An editor publishes them.' using errcode = '42501'; end if;
  pub := coalesce(nullif(d->>'published_at', '')::timestamptz, cur.published_at);
  if st = 'Published' and pub is not null and pub > now() + interval '2 minutes' then st := 'Scheduled'; end if;
  if st = 'Published' then pub := coalesce(case when old_st = 'Published' then pub end, least(coalesce(pub, now()), now())); end if;
  if st = 'Scheduled' and (pub is null or pub <= now()) then raise exception 'Pick a future date and time to schedule this story'; end if;
  if st in ('Draft','Review') and old_st <> 'Published' then pub := nullif(d->>'published_at', '')::timestamptz; end if;
  d := d || jsonb_build_object('status', st, 'published_at', pub);
  if d ? 'newsroom_section' or p_id is null then
    d := d || jsonb_build_object('newsroom_section', private.newsroom_section(d->>'newsroom_section', coalesce(d->>'category', cur.category), coalesce(d->>'source_type', cur.source_type)));
  end if;
  if d ? 'slug' then d := d || jsonb_build_object('slug', coalesce(nullif(private.newsroom_slugify(d->>'slug'), ''), cur.slug)); end if;
  if d ? 'correction_note' and coalesce(d->>'correction_note', '') is distinct from coalesce(cur.correction_note, '') then
    d := d || jsonb_build_object('corrected_at', case when coalesce(d->>'correction_note', '') = '' then null else now() end); end if;

  rec := jsonb_populate_record(cur, d);
  if rec.author_slug is distinct from cur.author_slug or p_id is null then
    select * into a from public.newsroom_authors where slug = rec.author_slug;
    if found then rec.author := a.display_name; rec.author_name := a.display_name;
    else rec.author_slug := 'skor-africa-newsroom'; rec.author := 'SKOR Africa Newsroom'; rec.author_name := 'SKOR Africa Newsroom'; end if;
  end if;
  rec.reading_time := greatest(1, ceil(coalesce(array_length(regexp_split_to_array(trim(regexp_replace(coalesce(rec.content, ''), '<[^>]+>', ' ', 'g')), '\s+'), 1), 0) / 220.0)::int);

  update public.blog_posts set
    title = rec.title, subtitle = rec.subtitle, slug = rec.slug, excerpt = rec.excerpt, content = rec.content,
    cover_image = rec.cover_image, cover_image_url = coalesce(rec.cover_image_url, rec.cover_image),
    cover_image_alt = rec.cover_image_alt, cover_image_credit = rec.cover_image_credit,
    category = rec.category, status = rec.status, tags = rec.tags, author = rec.author, author_name = rec.author_name, author_slug = rec.author_slug,
    seo_title = rec.seo_title, seo_description = rec.seo_description, seo_keywords = rec.seo_keywords, reading_time = rec.reading_time,
    published_at = rec.published_at, competition_id = rec.competition_id, tournament_id = rec.tournament_id, player_id = rec.player_id,
    club_id = rec.club_id, match_id = rec.match_id, newsroom_section = rec.newsroom_section, source_type = coalesce(rec.source_type, 'skor_original'),
    source_name = rec.source_name, source_url = rec.source_url, is_featured = coalesce(rec.is_featured, false), is_trending = coalesce(rec.is_trending, false),
    featured_rank = rec.featured_rank, is_breaking = coalesce(rec.is_breaking, false), breaking_until = rec.breaking_until,
    is_live_blog = coalesce(rec.is_live_blog, false), live_blog_ended_at = rec.live_blog_ended_at,
    correction_note = rec.correction_note, corrected_at = rec.corrected_at, youtube_url = rec.youtube_url, youtube_video_id = rec.youtube_video_id,
    featured_competition = rec.featured_competition, featured_player = rec.featured_player, featured_club = rec.featured_club,
    newsroom_reviewed_by = case when r <> 'writer' and old_st = 'Review' and rec.status in ('Published','Scheduled') then auth.uid() else newsroom_reviewed_by end,
    newsroom_reviewed_at = case when r <> 'writer' and old_st = 'Review' and rec.status in ('Published','Scheduled') then now() else newsroom_reviewed_at end
  where id = cur.id returning * into res;
  return res;
exception when unique_violation then
  raise exception 'That URL slug is already in use. Change the slug and try again.';
end $$;
revoke all on function public.newsroom_save_post(text, jsonb) from public;
grant execute on function public.newsroom_save_post(text, jsonb) to authenticated;

create or replace function public.newsroom_delete_post(p_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(private.newsroom_role(), '') <> 'publisher' then raise exception 'Only a publisher can delete stories' using errcode = '42501'; end if;
  delete from public.blog_posts where id = p_id;
  return jsonb_build_object('deleted', found);
end $$;
revoke all on function public.newsroom_delete_post(text) from public;
grant execute on function public.newsroom_delete_post(text) to authenticated;

-- Staff can read every story (drafts included) for the desk.
drop policy if exists blog_posts_staff_read on public.blog_posts;
create policy blog_posts_staff_read on public.blog_posts for select to authenticated using (private.newsroom_role() is not null);

-- 5. Live blogs ------------------------------------------------------------------------
create table if not exists public.blog_live_updates (
  id uuid primary key default gen_random_uuid(),
  post_id text not null references public.blog_posts(id) on delete cascade,
  headline text check (headline is null or length(headline) <= 160),
  body text not null check (length(trim(body)) between 1 and 4000),
  minute_label text check (minute_label is null or length(minute_label) <= 12),
  kind text not null default 'update' check (kind in ('update','goal','card','sub','key','whistle')),
  is_pinned boolean not null default false,
  image_url text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_blog_live_updates_post on public.blog_live_updates (post_id, created_at desc);
alter table public.blog_live_updates enable row level security;
drop policy if exists blog_live_updates_read on public.blog_live_updates;
create policy blog_live_updates_read on public.blog_live_updates for select using (
  exists (select 1 from public.blog_posts b where b.id = post_id and lower(coalesce(b.status, '')) = 'published') or private.newsroom_role() is not null);
grant select on public.blog_live_updates to anon, authenticated;

create or replace function public.newsroom_live_update(p_post_id text, p_data jsonb, p_id uuid default null, p_delete boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r text := private.newsroom_role(); res public.blog_live_updates;
begin
  if r is null then raise exception 'Newsroom access required' using errcode = '42501'; end if;
  if p_delete then delete from public.blog_live_updates where id = p_id and post_id = p_post_id; return jsonb_build_object('deleted', found); end if;
  if p_id is null then
    insert into public.blog_live_updates (post_id, headline, body, minute_label, kind, is_pinned, image_url, created_by)
    values (p_post_id, nullif(trim(p_data->>'headline'), ''), trim(p_data->>'body'), nullif(trim(p_data->>'minute_label'), ''),
            coalesce(nullif(p_data->>'kind', ''), 'update'), coalesce((p_data->>'is_pinned')::boolean, false), nullif(p_data->>'image_url', ''), auth.uid()::text)
    returning * into res;
  else
    update public.blog_live_updates set headline = nullif(trim(p_data->>'headline'), ''), body = trim(p_data->>'body'),
      minute_label = nullif(trim(p_data->>'minute_label'), ''), kind = coalesce(nullif(p_data->>'kind', ''), kind),
      is_pinned = coalesce((p_data->>'is_pinned')::boolean, is_pinned), image_url = nullif(p_data->>'image_url', ''), updated_at = now()
    where id = p_id and post_id = p_post_id returning * into res;
  end if;
  update public.blog_posts set updated_at = now() where id = p_post_id and not coalesce(private.is_waug_game(game_id), false);
  return to_jsonb(res);
end $$;
revoke all on function public.newsroom_live_update(text, jsonb, uuid, boolean) from public;
grant execute on function public.newsroom_live_update(text, jsonb, uuid, boolean) to authenticated;

-- 6. Scheduled publishing and breaking expiry ------------------------------------------
create or replace function private.newsroom_publish_due() returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  update public.blog_posts set status = 'Published'
   where lower(coalesce(status, '')) = 'scheduled' and published_at <= now() and not coalesce(private.is_waug_game(game_id), false);
  get diagnostics n = row_count;
  update public.blog_posts set is_breaking = false
   where is_breaking and breaking_until is not null and breaking_until < now() and not coalesce(private.is_waug_game(game_id), false);
  return n;
end $$;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-newsroom-scheduler') then perform cron.unschedule('skor-newsroom-scheduler'); end if;
  perform cron.schedule('skor-newsroom-scheduler', '*/5 * * * *', 'select private.newsroom_publish_due()');
end $$;

-- 7. Data clean-up (WAUG stories are managed by the WAUG desk and left untouched) -------
update public.blog_posts set status = initcap(lower(status))
 where status is not null and status <> initcap(lower(status)) and lower(status) in ('draft','review','scheduled','published','archived')
   and not coalesce(private.is_waug_game(game_id), false);
update public.blog_posts set newsroom_section = private.newsroom_section(newsroom_section, category, source_type)
 where newsroom_section is distinct from private.newsroom_section(newsroom_section, category, source_type) and not coalesce(private.is_waug_game(game_id), false);
update public.blog_posts set author = 'SKOR Africa Newsroom', author_name = 'SKOR Africa Newsroom', author_slug = 'skor-africa-newsroom'
 where (author_slug is null) and (coalesce(nullif(author, ''), nullif(author_name, ''), 'SKOR Africa') ~* '^sk[oô]r africa( newsroom| match centre)?$')
   and not coalesce(private.is_waug_game(game_id), false);
update public.blog_posts b set match_id = coalesce(
    case when b.id like 'auto-match-report-%' then substring(b.id from 19) end,
    substring(b.source_url from '/matches/([^/?#]+)'))
 where b.match_id is null and (b.id like 'auto-match-report-%' or b.source_url ~ '/matches/[^/?#]+') and not coalesce(private.is_waug_game(b.game_id), false);
update public.blog_posts b set match_id = null
 where b.match_id is not null and not exists (select 1 from public.matches m where m.id = b.match_id) and not coalesce(private.is_waug_game(b.game_id), false);
update public.blog_posts set
   seo_title = coalesce(nullif(seo_title, ''), left(title, 70)),
   seo_description = coalesce(nullif(seo_description, ''), left(regexp_replace(coalesce(nullif(excerpt, ''), subtitle, ''), '\s+', ' ', 'g'), 160)),
   cover_image_alt = coalesce(cover_image_alt, case when coalesce(cover_image, cover_image_url, '') <> '' then
       case when source_type in ('verified_match_news','verified_match_data','official_data') then 'Competition logo for ' || title else title end end)
 where (coalesce(seo_title, '') = '' or coalesce(seo_description, '') = '' or cover_image_alt is null) and not coalesce(private.is_waug_game(game_id), false);

-- 8. Crawler content for /newsroom, sections, competition hubs, authors, richer articles --
do $do$
declare def text; branch text; old_body text; new_body text;
begin
  def := pg_get_functiondef('public.seo_page_content(text)'::regprocedure);
  if position('-- newsroom-desk-v1' in def) > 0 then return; end if;
  branch := $b$
  -- newsroom-desk-v1
  if k = 'newsroom' then
    if v is null then
      select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb) into tmp
      from (select title, slug, published_at from public.blog_posts where lower(coalesce(status, '')) = 'published' and slug is not null
            order by published_at desc nulls last limit 40) x;
      sections := jsonb_build_array(jsonb_build_object('h2', 'Latest stories', 'links', tmp));
      select coalesce(jsonb_agg(jsonb_build_object('label', x.s, 'href', '/newsroom/' || private.newsroom_slugify(x.s)) order by x.n desc), '[]'::jsonb) into tmp
      from (select newsroom_section s, count(*) n from public.blog_posts where lower(coalesce(status, '')) = 'published' and newsroom_section is not null group by 1) x;
      sections := sections || jsonb_build_array(jsonb_build_object('h2', 'Newsroom sections', 'links', tmp));
      return jsonb_build_object('found', true, 'indexable', true, 'title', 'SKOR Newsroom: African Sports News, Match Reports and Campus Sport',
        'h1', 'SKOR Newsroom', 'intro', 'African sports news from SKOR Africa: match reports built from official match records, campus and grassroots competitions, athlete features, interviews and competition updates.',
        'sections', sections);
    elsif v = 'author' and coalesce(seg[3], '') <> '' then
      select * into pp from public.newsroom_authors a where a.slug = seg[3] and a.is_active;
      if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
      select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb), count(*) into tmp, words
      from (select title, slug, published_at from public.blog_posts where lower(coalesce(status, '')) = 'published' and author_slug = seg[3] and slug is not null
            order by published_at desc nulls last limit 60) x;
      return jsonb_build_object('found', true, 'indexable', words > 0, 'title', pp.display_name || ' | SKOR Newsroom', 'h1', pp.display_name,
        'intro', coalesce(pp.bio, pp.display_name || ' writes for the SKOR Africa Newsroom.'),
        'sections', jsonb_build_array(jsonb_build_object('h2', 'Stories by ' || pp.display_name, 'links', tmp)));
    elsif v = 'competition' and coalesce(seg[3], '') <> '' then
      select * into c from public.competitions where (slug = seg[3] or id = seg[3]) and coalesce(is_public, true) limit 1;
      if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
      select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb), count(*) into tmp, words
      from (select title, slug, published_at from public.blog_posts where lower(coalesce(status, '')) = 'published' and competition_id = c.id and slug is not null
            order by published_at desc nulls last limit 80) x;
      return jsonb_build_object('found', true, 'indexable', words >= 3, 'title', c.name || ' News, Match Reports and Results', 'h1', c.name || ' news',
        'intro', 'The latest ' || c.name || ' news on SKOR Africa: match reports, results, player stories and competition updates.',
        'sections', jsonb_build_array(jsonb_build_object('h2', c.name || ' stories', 'links', tmp),
          jsonb_build_object('h2', 'Competition', 'links', jsonb_build_array(jsonb_build_object('label', c.name || ' fixtures, table and statistics', 'href', '/competition/' || coalesce(c.slug, c.id))))));
    elsif coalesce(seg[3], '') = '' then
      select s into tid from (select distinct newsroom_section s from public.blog_posts where lower(coalesce(status, '')) = 'published' and newsroom_section is not null) z
       where private.newsroom_slugify(z.s) = v limit 1;
      if tid is null then return jsonb_build_object('found', false, 'indexable', false); end if;
      select coalesce(jsonb_agg(jsonb_build_object('label', x.title, 'href', '/blog/' || x.slug) order by x.published_at desc), '[]'::jsonb), count(*) into tmp, words
      from (select title, slug, published_at from public.blog_posts where lower(coalesce(status, '')) = 'published' and newsroom_section = tid and slug is not null
            order by published_at desc nulls last limit 80) x;
      return jsonb_build_object('found', true, 'indexable', words >= 3, 'title', tid || ' News | SKOR Newsroom', 'h1', tid,
        'intro', 'The latest ' || tid || ' stories from the SKOR Africa Newsroom.', 'sections', jsonb_build_array(jsonb_build_object('h2', tid || ' stories', 'links', tmp)));
    end if;
    return jsonb_build_object('found', false, 'indexable', false);
  end if;

$b$;
  def := replace(def, E'  if k = ''blog'' and v is not null then', branch || E'  if k = ''blog'' and v is not null then');
  old_body := $o$'body', private.seo_txt(b.content, 60000), 'source_url', b.source_url, 'sections', '[]'::jsonb);$o$;
  new_body := $n$'body', private.seo_txt(b.content, 60000), 'source_url', b.source_url,
      'news', jsonb_build_object('published_at', b.published_at, 'updated_at', coalesce(b.updated_at, b.published_at),
        'author', coalesce(nullif(b.author, ''), 'SKOR Africa Newsroom'), 'author_slug', coalesce(b.author_slug, 'skor-africa-newsroom'),
        'is_house', coalesce((select a.is_house from public.newsroom_authors a where a.slug = b.author_slug), true),
        'section', b.newsroom_section, 'image', coalesce(nullif(b.cover_image, ''), b.cover_image_url), 'image_alt', b.cover_image_alt,
        'keywords', b.seo_keywords, 'live', b.is_live_blog, 'correction', b.correction_note),
      'sections', (select case when count(*) = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('h2', 'More from the Newsroom',
          'links', jsonb_agg(jsonb_build_object('label', y.title, 'href', '/blog/' || y.slug)))) end
        from (select title, slug from public.blog_posts y0 where lower(coalesce(y0.status, '')) = 'published' and y0.id <> b.id and y0.slug is not null
                and (y0.competition_id = b.competition_id or y0.newsroom_section = b.newsroom_section)
              order by (y0.competition_id is not distinct from b.competition_id) desc, y0.published_at desc nulls last limit 6) y));$n$;
  if position(old_body in def) = 0 then raise exception 'seo_page_content article block not found'; end if;
  def := replace(def, old_body, new_body);
  if position('-- newsroom-desk-v1' in def) = 0 then raise exception 'seo_page_content blog branch not found'; end if;
  execute def;
end $do$;

-- Section page titles ("Match Reports", not "Match Reports News").
do $d$ declare def text; begin
  def := pg_get_functiondef('public.seo_page_content(text)'::regprocedure);
  if position($x$'title', tid || ' News | SKOR Newsroom'$x$ in def) = 0 then return; end if;
  def := replace(def, $x$'title', tid || ' News | SKOR Newsroom'$x$, $y$'title', case when tid in ('News','Match Reports','Features','Interviews','Transfers','Data & Records') then tid else tid || ' News' end || ' | SKOR Newsroom'$y$);
  execute def;
end $d$;
