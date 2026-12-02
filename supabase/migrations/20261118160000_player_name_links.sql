-- Player name links for SEO: /athlete/oladiti-daniel instead of /athlete/abass-adua-7069a1 or /player?id=<uuid>.
-- Plain name for the most established player with that name; others get a short code (oladiti-daniel-3f9a).
-- Old slugs are kept in previous_slugs and still resolve, so shared links and indexed pages keep working.
-- Emails are never used in links (they would become public).

alter table public.player_profiles add column if not exists previous_slugs text[] not null default '{}';
create index if not exists player_profiles_previous_slugs on public.player_profiles using gin (previous_slugs);

create or replace function private.slugify_name(p text) returns text language sql immutable set search_path to '' as $$
  select nullif(left(trim(both '-' from regexp_replace(regexp_replace(lower(translate(coalesce(p, ''),
    'àáâãäåèéêëìíîïòóôõöùúûüñçýÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÑÇÝ', 'aaaaaaeeeeiiiiooooouuuuncyaaaaaaeeeeiiiiooooouuuuncy')),
    '[^a-z0-9]+', '-', 'g'), '-{2,}', '-', 'g')), 60), '')
$$;

-- A free slug for one profile: the plain name if nobody else holds it (now or as an old link), else name + short code.
create or replace function private.player_slug_for(p_id text, p_name text) returns text language plpgsql stable set search_path to '' as $$
declare base text := private.slugify_name(p_name); cand text; n int := 0;
begin
  if base is null or length(base) < 2 then base := 'player'; end if;
  cand := base;
  while exists (select 1 from public.player_profiles where (public_slug = cand or cand = any(previous_slugs)) and id::text <> p_id) loop
    n := n + 1;
    cand := base || '-' || substr(md5(p_id || n::text), 1, case when n < 3 then 4 else 6 end);
  end loop;
  return cand;
end $$;

-- New profiles (or ones without a link) get a name link automatically. Existing links never change on rename.
create or replace function private.player_profile_slug() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if nullif(trim(coalesce(new.public_slug, '')), '') is null and nullif(trim(coalesce(new.full_name, '')), '') is not null then
    new.public_slug := private.player_slug_for(new.id::text, new.full_name);
  end if;
  return new;
end $$;
drop trigger if exists trg_05_player_profile_slug on public.player_profiles;
create trigger trg_05_player_profile_slug before insert or update of full_name, public_slug on public.player_profiles
  for each row execute function private.player_profile_slug();

-- Backfill: established players (most appearances) claim the plain name first.
do $$
declare r record; plan_rows int := 0;
begin
  create temp table _slug_plan on commit drop as
  with base as (
    select pp.id::text id, pp.public_slug old_slug, private.slugify_name(pp.full_name) b,
           coalesce((select sum(coalesce(tp.appearances, 0)) from public.tournament_players tp where tp.profile_id::text = pp.id::text), 0) apps,
           pp.created_at
    from public.player_profiles pp where nullif(trim(coalesce(pp.full_name, '')), '') is not null),
  ranked as (select *, row_number() over (partition by b order by apps desc, created_at, id) rn from base where b is not null and length(b) >= 2)
  select id, old_slug, case when rn = 1 then b else b || '-' || substr(md5(id), 1, 4) end new_slug from ranked;
  -- resolve any short-code collisions
  update _slug_plan s set new_slug = s.new_slug || substr(md5(s.id || 'x'), 1, 2)
  where exists (select 1 from _slug_plan o where o.new_slug = s.new_slug and o.id < s.id);
  if exists (select new_slug from _slug_plan group by new_slug having count(*) > 1) then raise exception 'slug plan not unique'; end if;
  -- two steps so the unique index never sees a temporary clash
  update public.player_profiles pp set public_slug = '__tmp__' || pp.id::text from _slug_plan s where s.id = pp.id::text and s.old_slug is distinct from s.new_slug;
  update public.player_profiles pp set public_slug = s.new_slug,
         previous_slugs = case when s.old_slug is not null and s.old_slug <> s.new_slug and not (s.old_slug = any(pp.previous_slugs)) then pp.previous_slugs || s.old_slug else pp.previous_slugs end
  from _slug_plan s where s.id = pp.id::text and s.old_slug is distinct from s.new_slug;
  get diagnostics plan_rows = row_count;
  raise notice 'player links set: %', plan_rows;
end $$;

-- Lookups also accept old links.
do $d$ declare def text; begin
  def := pg_get_functiondef('public.skor_player_page(text)'::regprocedure);
  if position('previous_slugs' in def) = 0 then
    if position('where id::text = p_ref or public_slug = p_ref or unique_code = p_ref' in def) = 0 then raise exception 'skor_player_page lookup not found'; end if;
    def := replace(def, 'where id::text = p_ref or public_slug = p_ref or unique_code = p_ref', 'where id::text = p_ref or public_slug = p_ref or unique_code = p_ref or p_ref = any(previous_slugs)');
    execute def;
  end if;
  def := pg_get_functiondef('public.seo_page_content'::regproc);
  if position('previous_slugs' in def) = 0 then
    if position('where (public_slug = v or id::text = v)' in def) = 0 then raise exception 'seo_page_content player lookup not found'; end if;
    def := replace(def, 'where (public_slug = v or id::text = v)', 'where (public_slug = v or id::text = v or v = any(previous_slugs))');
    execute def;
  end if;
end $d$;
