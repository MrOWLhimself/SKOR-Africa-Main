-- venues_and_seo (already applied to the live database)
create or replace function private.venue_key(p text) returns text language sql immutable set search_path to '' as $$
  select nullif(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '', 'g'), '');
$$;
create table if not exists public.venues (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique,
  name text not null,
  aliases text[] not null default '{}',
  address text, city text, state text, country text not null default 'Nigeria',
  latitude numeric, longitude numeric,
  surface text check (surface is null or surface in ('grass', 'artificial', 'indoor', 'sand', 'concrete', 'clay', 'hard_court', 'track')),
  capacity int, floodlights boolean, notes text, photo_url text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists venues_name_key_idx on public.venues (private.venue_key(name));
alter table public.venues enable row level security;
drop policy if exists venues_public_read on public.venues;
create policy venues_public_read on public.venues for select using (true);
revoke insert, update, delete on public.venues from anon, authenticated;
alter table public.matches add column if not exists venue_id text references public.venues(id) on delete set null;
create index if not exists matches_venue_id_idx on public.matches (venue_id);
create or replace function private.venue_for_text(p text) returns text language sql stable security definer set search_path to '' as $$
  select v.id from public.venues v
  where private.venue_key(p) is not null
    and (private.venue_key(v.name) = private.venue_key(p) or private.venue_key(p) = any (select private.venue_key(a) from unnest(v.aliases) a))
  order by v.created_at limit 1;
$$;
create or replace function private.matches_link_venue() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' or new.venue is distinct from old.venue then
    new.venue_id := coalesce(private.venue_for_text(new.venue), case when tg_op = 'UPDATE' and new.venue_id is distinct from old.venue_id then new.venue_id end);
  end if;
  return new;
end $$;
drop trigger if exists trg_matches_link_venue on public.matches;
create trigger trg_matches_link_venue before insert or update of venue on public.matches for each row execute function private.matches_link_venue();
insert into public.venues (slug, name, aliases, city, state) values
 ('otunba-dipo-dina-international-stadium', 'Otunba Dipo Dina International Stadium', array['Dino Dipo International Stadium', 'Dino Dipo International Stadium, Ijebu Ode', 'Dipo Dina International Stadium', 'Dipo Dina International Stadium, Ijebu Ode', 'Dipo Dina Stadium', 'Dipo Dina Stadium Pitch A', 'Otunba Dipo Dina Int''l Stadium', 'Otunba Dipo Dina International Stadium, Ijebu Ode', 'Otunba Dipo Dina International Stadium, Ijebu Ode, Nigeria'], 'Ijebu Ode', 'Ogun'),
 ('tasfued-main-field', 'TASFUED Main Field', array['Tasfued Field', 'TASFUED Main aField', 'Tasfued Main Field', 'TASFUED main pich', 'TASFUED Main Pitch', 'Tasfued MainField', 'TASUED Main Field', 'TASFUED Ijagun Campus Field', 'TASFUED Ijagun Campus Main Football Pitch'], 'Ijagun, Ijebu Ode', 'Ogun'),
 ('tasfued-7-aside-pitch', 'TASFUED 7-Aside Pitch', array['TASFUED 7Aside Pitch'], 'Ijagun, Ijebu Ode', 'Ogun'),
 ('tasfued-ijagun-campus', 'TASFUED Ijagun Campus', array['TASFUED Campus', 'TASUED CAMPUS'], 'Ijagun, Ijebu Ode', 'Ogun'),
 ('remo-stars-stadium', 'Remo Stars Stadium', array['Remo Stars Stadium, Ikenne', 'Remo Stars Stadium [Pitch 2]'], 'Ikenne', 'Ogun'),
 ('mobolaji-johnson-arena', 'Mobolaji Johnson Arena', array['Mobolaji Johnson Arena Onikan'], 'Onikan, Lagos', 'Lagos'),
 ('oau-main-bowl', 'OAU Main Bowl', array['OAU MAINBOWL', 'Obafemi Awolowo University'], 'Ile-Ife', 'Osun'),
 ('fuoye-oye-campus', 'FUOYE Oye Campus', array['Oye Campus'], 'Oye-Ekiti', 'Ekiti'),
 ('fuoye-ikole-campus', 'FUOYE Ikole Campus', array['Ikole Campus'], 'Ikole-Ekiti', 'Ekiti'),
 ('fuoye-sport-complex', 'FUOYE Sport Complex', '{}', 'Oye-Ekiti', 'Ekiti'),
 ('adokiye-amiesimaka-stadium', 'Adokiye Amiesimaka Stadium', '{}', 'Port Harcourt', 'Rivers'),
 ('alake-sports-centre-ijeja', 'Alake Sports Centre, Ijeja', '{}', 'Abeokuta', 'Ogun'),
 ('awka-township-stadium', 'Awka Township Stadium', '{}', 'Awka', 'Anambra'),
 ('bako-kontagora-stadium', 'Bako Kontagora Stadium', '{}', 'Minna', 'Niger'),
 ('bariga-stadium', 'Bariga Stadium', array['Bariga Stadium, Bariga'], 'Bariga, Lagos', 'Lagos'),
 ('cms-primary-school-bariga', 'CMS Primary School, Bariga', '{}', 'Bariga, Lagos', 'Lagos'),
 ('dan-anyiam-stadium', 'Dan Anyiam Stadium', '{}', 'Owerri', 'Imo'),
 ('enyimba-stadium', 'Enyimba Stadium', '{}', 'Aba', 'Abia'),
 ('fce-osiele-main-pitch', 'FCE Osiele Main Pitch', '{}', 'Osiele, Abeokuta', 'Ogun'),
 ('gladiators-arena-epe', 'Gladiators Arena, Epe', '{}', 'Epe', 'Lagos'),
 ('imperial-stadium-odogbolu', 'Imperial Stadium, Odogbolu', '{}', 'Odogbolu', 'Ogun'),
 ('inspire-sport-arena', 'Inspire Sport Arena', '{}', null, null),
 ('kwara-state-stadium', 'Kwara State Stadium', '{}', 'Ilorin', 'Kwara'),
 ('lafia-city-stadium', 'Lafia City Stadium', '{}', 'Lafia', 'Nasarawa'),
 ('legacy-pitch-surulere', 'Legacy Pitch, Surulere', '{}', 'Surulere, Lagos', 'Lagos'),
 ('lekan-salami-stadium', 'Lekan Salami Stadium', '{}', 'Ibadan', 'Oyo'),
 ('lico-field', 'Lico Field', '{}', null, null),
 ('mko-abiola-sports-arena', 'MKO Abiola Sports Arena', '{}', 'Abeokuta', 'Ogun'),
 ('muhammadu-dikko-stadium', 'Muhammadu Dikko Stadium', '{}', 'Katsina', 'Katsina'),
 ('new-jos-stadium', 'New Jos Stadium', '{}', 'Jos', 'Plateau'),
 ('pantami-stadium', 'Pantami Stadium', '{}', 'Gombe', 'Gombe'),
 ('samuel-ogbemudia-stadium', 'Samuel Ogbemudia Stadium', '{}', 'Benin City', 'Edo'),
 ('sani-abacha-stadium', 'Sani Abacha Stadium', '{}', 'Kano', 'Kano'),
 ('southern-delta-university-stadium', 'Southern Delta University Stadium', '{}', 'Ozoro', 'Delta'),
 ('umuahia-township-stadium', 'Umuahia Township Stadium', '{}', 'Umuahia', 'Abia')
on conflict (slug) do nothing;
set local session_replication_role = replica;
update public.matches m set venue_id = private.venue_for_text(m.venue)
 where m.venue_id is null and m.waug_event_id is null and coalesce(trim(m.venue), '') <> '' and private.venue_for_text(m.venue) is not null;
set local session_replication_role = origin;
create or replace function public.skor_venue_search(p_q text default null, p_limit int default 30) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by (x->>'matches')::int desc, x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('id', v.id, 'slug', v.slug, 'name', v.name, 'city', v.city, 'state', v.state, 'surface', v.surface, 'photo', v.photo_url,
      'matches', (select count(*) from public.matches m where m.venue_id = v.id)) x
    from public.venues v
    where coalesce(trim(p_q), '') = '' or v.name ilike '%' || trim(p_q) || '%' or coalesce(v.city, '') ilike '%' || trim(p_q) || '%'
       or exists (select 1 from unnest(v.aliases) a where a ilike '%' || trim(p_q) || '%')
    limit least(greatest(coalesce(p_limit, 30), 1), 200)) q;
$$;
create or replace function public.skor_add_venue(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare nm text := trim(coalesce(p->>'name', '')); existing text; base text; s text; i int := 1; vid text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(nm) < 4 then raise exception 'Enter the full name of the place'; end if;
  if private.venue_key(nm) ~ '^(tba|tbc|tbd|mainpitch|pitch[a-z0-9]?|court[0-9]*|centrecourt|outdoor|indoor|field[0-9]*|home|away|venue)$' then
    raise exception 'Use the real name of the place, not a label like "Main Pitch" or "TBA"';
  end if;
  existing := private.venue_for_text(nm);
  if existing is not null then return (select jsonb_build_object('id', id, 'slug', slug, 'name', name, 'existing', true) from public.venues where id = existing); end if;
  base := trim(both '-' from regexp_replace(lower(nm), '[^a-z0-9]+', '-', 'g')); s := base;
  while exists (select 1 from public.venues where slug = s) loop i := i + 1; s := base || '-' || i; end loop;
  insert into public.venues (slug, name, address, city, state, surface, capacity, floodlights, notes, latitude, longitude, created_by)
  values (s, nm, nullif(trim(coalesce(p->>'address', '')), ''), nullif(trim(coalesce(p->>'city', '')), ''), nullif(trim(coalesce(p->>'state', '')), ''),
          nullif(p->>'surface', ''), nullif(p->>'capacity', '')::int, (p->>'floodlights')::boolean, nullif(trim(coalesce(p->>'notes', '')), ''),
          nullif(p->>'latitude', '')::numeric, nullif(p->>'longitude', '')::numeric, auth.uid())
  returning id into vid;
  begin update public.matches set venue_id = vid where venue_id is null and waug_event_id is null and private.venue_key(venue) = private.venue_key(nm);
  exception when others then null; end;
  return jsonb_build_object('id', vid, 'slug', s, 'name', nm, 'existing', false);
end $$;
create or replace function public.skor_update_venue(p_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v public.venues%rowtype;
begin
  select * into v from public.venues where id = p_id;
  if not found then raise exception 'Place not found'; end if;
  if not (v.created_by = auth.uid() or coalesce(private.current_user_is_admin(), false)) then raise exception 'Only the person who added this place or an admin can edit it'; end if;
  update public.venues set address = nullif(trim(coalesce(p->>'address', '')), ''), city = nullif(trim(coalesce(p->>'city', '')), ''),
    state = nullif(trim(coalesce(p->>'state', '')), ''), surface = nullif(p->>'surface', ''), capacity = nullif(p->>'capacity', '')::int,
    floodlights = (p->>'floodlights')::boolean, notes = nullif(trim(coalesce(p->>'notes', '')), ''), photo_url = nullif(trim(coalesce(p->>'photo_url', '')), ''),
    latitude = nullif(p->>'latitude', '')::numeric, longitude = nullif(p->>'longitude', '')::numeric, updated_at = now()
  where id = p_id returning * into v;
  return to_jsonb(v);
end $$;
create or replace function public.skor_venue_page(p_slug text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v public.venues%rowtype;
begin
  select * into v from public.venues where slug = p_slug or id = p_slug limit 1;
  if not found then raise exception 'Place not found'; end if;
  return jsonb_build_object('venue', to_jsonb(v) - 'created_by' || jsonb_build_object('can_edit', auth.uid() is not null and (v.created_by = auth.uid() or coalesce(private.current_user_is_admin(), false))),
    'stats', (select jsonb_build_object('matches', count(*), 'played', count(*) filter (where lower(coalesce(m.status, '')) = 'completed'),
                'goals', coalesce(sum(m.home_score + m.away_score) filter (where lower(coalesce(m.status, '')) = 'completed'), 0),
                'competitions', count(distinct m.tournament_id), 'first', min(m.match_date), 'last', max(m.match_date)) from public.matches m where m.venue_id = v.id),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'date', m.match_date, 'time', m.match_time, 'home', m.home_team_name, 'away', m.away_team_name, 'competition', t.name, 'round', m.round_name) order by m.match_date, m.match_time)
                 from (select * from public.matches where venue_id = v.id and lower(coalesce(status, '')) in ('scheduled', 'upcoming', 'live') and match_date >= current_date order by match_date, match_time limit 12) m
                 left join public.tournaments t on t.id = m.tournament_id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'date', m.match_date, 'home', m.home_team_name, 'away', m.away_team_name, 'score', m.home_score || '-' || m.away_score, 'competition', t.name) order by m.match_date desc)
                 from (select * from public.matches where venue_id = v.id and lower(coalesce(status, '')) = 'completed' order by match_date desc nulls last limit 12) m
                 left join public.tournaments t on t.id = m.tournament_id), '[]'::jsonb),
    'competitions', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'slug', coalesce(c.slug, t.slug, t.id), 'matches', x.n) order by x.n desc)
                 from (select tournament_id, count(*) n from public.matches where venue_id = v.id group by 1) x join public.tournaments t on t.id = x.tournament_id
                 left join public.competitions c on c.id = t.competition_id where coalesce(t.is_public, true)), '[]'::jsonb));
end $$;
revoke execute on function public.skor_add_venue(jsonb) from public, anon;
revoke execute on function public.skor_update_venue(text, jsonb) from public, anon;
grant execute on function public.skor_add_venue(jsonb) to authenticated;
grant execute on function public.skor_update_venue(text, jsonb) to authenticated;
grant execute on function public.skor_venue_search(text, int) to anon, authenticated;
grant execute on function public.skor_venue_page(text) to anon, authenticated;
create or replace function private.seo_extra_content(p_path text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare seg text[] := string_to_array(trim(both '/' from lower(regexp_replace(coalesce(p_path, '/'), '/+$', ''))), '/');
  k text := seg[1]; v text := seg[2]; w text := seg[3];
  ve public.venues%rowtype; co public.coach_profiles%rowtype; pp public.player_profiles%rowtype; st record; tmp jsonb; secs jsonb := '[]'::jsonb; intro text; cv jsonb;
begin
  if k = 'venues' and v is null then
    select jsonb_agg(jsonb_build_array(x.city_state, x.name, x.n, '/venue/' || x.slug) order by x.n desc, x.name) into tmp
    from (select ve2.slug, ve2.name, coalesce(nullif(concat_ws(', ', ve2.city, ve2.state), ''), '—') city_state, (select count(*) from public.matches m where m.venue_id = ve2.id) n from public.venues ve2) x;
    return jsonb_build_object('found', true, 'indexable', true, 'title', 'Football venues and sports grounds in Nigeria',
      'intro', 'Stadiums, campus fields and pitches where competitions on SKOR Africa are played, with the matches held at each ground.',
      'sections', jsonb_build_array(jsonb_build_object('h2', 'Venues', 'table', jsonb_build_object('head', jsonb_build_array('Location', 'Venue', 'Matches'), 'rows', coalesce(tmp, '[]'::jsonb)))),
      'schema', jsonb_build_object('@type', 'CollectionPage', 'name', 'Football venues and sports grounds in Nigeria'));
  end if;
  if k = 'venue' and v is not null and w is null then
    select * into ve from public.venues where slug = v limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    select count(*) n, count(*) filter (where lower(coalesce(status, '')) = 'completed') played, count(distinct tournament_id) comps,
           min(match_date) first_d, max(match_date) last_d into st from public.matches where venue_id = ve.id;
    intro := ve.name || coalesce(' is a sports ground in ' || nullif(concat_ws(', ', ve.city, ve.state), ''), ' is a sports ground') || ', Nigeria. '
      || case when st.n > 0 then st.n || ' matches in ' || st.comps || ' competition' || case when st.comps = 1 then '' else 's' end || ' have been scheduled here on SKOR Africa'
           || coalesce(', from ' || to_char(st.first_d, 'FMDD Mon YYYY') || ' to ' || to_char(st.last_d, 'FMDD Mon YYYY'), '') || '.' else 'No matches recorded here yet.' end
      || coalesce(' Surface: ' || replace(ve.surface, '_', ' ') || '.', '') || coalesce(' Capacity: ' || ve.capacity || '.', '') || case when ve.floodlights then ' Floodlights available.' else '' end;
    select jsonb_agg(jsonb_build_array(to_char(m.match_date, 'DD Mon YYYY'), m.home_team_name, coalesce(m.match_time, ''), m.away_team_name, coalesce(t.name, ''), '/matches/' || m.id) order by m.match_date, m.match_time) into tmp
      from (select * from public.matches where venue_id = ve.id and lower(coalesce(status, '')) in ('scheduled', 'upcoming', 'live') and match_date >= current_date order by match_date, match_time limit 15) m left join public.tournaments t on t.id = m.tournament_id;
    if tmp is not null then secs := secs || jsonb_build_array(jsonb_build_object('h2', 'Upcoming matches at ' || ve.name, 'table', jsonb_build_object('head', jsonb_build_array('Date', 'Home', 'Time', 'Away', 'Competition'), 'rows', tmp))); end if;
    select jsonb_agg(jsonb_build_array(to_char(m.match_date, 'DD Mon YYYY'), m.home_team_name, m.home_score || '-' || m.away_score, m.away_team_name, coalesce(t.name, ''), '/matches/' || m.id) order by m.match_date desc) into tmp
      from (select * from public.matches where venue_id = ve.id and lower(coalesce(status, '')) = 'completed' order by match_date desc nulls last limit 20) m left join public.tournaments t on t.id = m.tournament_id;
    if tmp is not null then secs := secs || jsonb_build_array(jsonb_build_object('h2', 'Recent results at ' || ve.name, 'table', jsonb_build_object('head', jsonb_build_array('Date', 'Home', 'Score', 'Away', 'Competition'), 'rows', tmp))); end if;
    return jsonb_build_object('found', true, 'indexable', st.n > 0, 'title', ve.name || coalesce(', ' || ve.city, ''), 'intro', intro, 'sections', secs,
      'schema', jsonb_strip_nulls(jsonb_build_object('@type', 'StadiumOrArena', 'name', ve.name,
        'address', jsonb_strip_nulls(jsonb_build_object('@type', 'PostalAddress', 'streetAddress', ve.address, 'addressLocality', ve.city, 'addressRegion', ve.state, 'addressCountry', 'NG')),
        'geo', case when ve.latitude is not null and ve.longitude is not null then jsonb_build_object('@type', 'GeoCoordinates', 'latitude', ve.latitude, 'longitude', ve.longitude) end,
        'maximumAttendeeCapacity', ve.capacity, 'image', ve.photo_url)));
  end if;
  if k = 'coach' and v is not null and v <> 'report' and w is null then
    select * into co from public.coach_profiles where (slug = v or id = v) and is_public limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    cv := public.skor_coach_cv(co.id);
    select jsonb_agg(jsonb_build_array(coalesce(x->>'tournament', ''), x->>'team', replace(coalesce(x->>'role', ''), '_', ' '), x->>'p', x->>'w', x->>'d', x->>'l', coalesce(x->>'position', '—'))) into tmp
      from jsonb_array_elements(cv->'teams') x;
    intro := co.display_name || ' is a football coach' || coalesce(' from ' || nullif(concat_ws(', ', co.state, co.country), ''), '') || '.'
      || coalesce(' Licence: ' || co.license_level || '.', '') || case when co.years_experience > 0 then ' ' || co.years_experience || ' years coaching.' else '' end
      || coalesce(' Preferred formation: ' || co.preferred_formation || '.', '') || coalesce(' ' || private.seo_txt(co.bio, 600), '');
    return jsonb_build_object('found', true, 'indexable', jsonb_array_length(cv->'teams') > 0 or length(coalesce(co.bio, '')) >= 160,
      'title', co.display_name || ', football coach', 'intro', intro,
      'sections', case when tmp is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('h2', 'Teams coached on SKOR Africa',
        'table', jsonb_build_object('head', jsonb_build_array('Competition', 'Team', 'Role', 'P', 'W', 'D', 'L', 'Finish'), 'rows', tmp))) end,
      'schema', jsonb_strip_nulls(jsonb_build_object('@type', 'Person', 'name', co.display_name, 'jobTitle', 'Football coach', 'image', co.photo_url, 'description', left(intro, 300))));
  end if;
  if k = 'player' and v = 'cv' and w is not null then
    select * into pp from public.player_profiles where (public_slug = w or id::text = w) and coalesce(is_public, true) limit 1;
    if not found then return jsonb_build_object('found', false, 'indexable', false); end if;
    begin cv := public.skor_player_cv(pp.id::text); exception when others then return jsonb_build_object('found', false, 'indexable', false); end;
    select jsonb_agg(jsonb_build_array(coalesce(x->>'year', ''), x->>'tournament', x->>'team', x->>'apps', x->>'mins', x->>'g', x->>'a', coalesce(x->>'rating', '—'))) into tmp
      from jsonb_array_elements(cv->'cv'->'career'->'rows') x;
    intro := (cv->'profile'->>'name') || ', ' || coalesce(cv->'profile'->>'position', 'player') || coalesce(' for ' || (cv->'profile'->>'team'), '') || '. '
      || coalesce(cv->'cv'->'career'->>'matches', '0') || ' matches, ' || coalesce(cv->'totals'->>'g', '0') || ' goals and ' || coalesce(cv->'totals'->>'a', '0') || ' assists in '
      || coalesce(cv->'cv'->'career'->>'competitions', '0') || ' competitions on SKOR Africa; ' || coalesce(cv->'cv'->'career'->>'verified_matches', '0') || ' of those matches come from officially verified results.'
      || case when (cv->'cv'->>'minor')::boolean then ' Under 18: contact only through a parent or guardian via SKOR.' else '' end;
    return jsonb_build_object('found', true, 'indexable', false, 'title', (cv->'profile'->>'name') || ' — player CV', 'intro', intro,
      'sections', jsonb_build_array(jsonb_build_object('h2', 'Career', 'table', jsonb_build_object('head', jsonb_build_array('Year', 'Competition', 'Team', 'Apps', 'Mins', 'Goals', 'Assists', 'Rating'), 'rows', coalesce(tmp, '[]'::jsonb))),
                                    jsonb_build_object('h2', 'Full profile', 'links', jsonb_build_array(jsonb_build_object('label', 'Player page', 'href', '/athlete/' || coalesce(pp.public_slug, pp.id::text))))),
      'schema', jsonb_build_object('@type', 'ProfilePage', 'mainEntity', jsonb_build_object('@type', 'Person', 'name', cv->'profile'->>'name')));
  end if;
  return null;
end $$;
do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('public.seo_page_content(text)'::regprocedure), chr(13), '');
  if position('seo_extra_content' in v) = 0 then
    n := replace(v, $a$  k := seg[1]; v := seg[2];
$a$, $b$  k := seg[1]; v := seg[2];
  -- v337: venues, coaches and player CVs.
  tmp := private.seo_extra_content(path);
  if tmp is not null then return tmp; end if;
$b$);
    if n = v then raise exception 'seo_page_content: anchor not found; not patched'; end if;
    execute n;
  end if;
  v := replace(pg_get_functiondef('public.seo_sitemap_lists()'::regprocedure), chr(13), '');
  if position('''venues''' in v) = 0 then
    n := replace(v, $a$  select jsonb_build_object(
    'players',$a$, $b$  select jsonb_build_object(
    'venues', (select coalesce(jsonb_agg(jsonb_build_object('key', ve.slug, 'updated_at', ve.updated_at)), '[]'::jsonb)
               from public.venues ve where exists (select 1 from public.matches m where m.venue_id = ve.id)),
    'coaches', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(c.slug, c.id), 'updated_at', c.updated_at)), '[]'::jsonb)
                from public.coach_profiles c where c.is_public and c.user_id is not null
                  and (exists (select 1 from public.coach_team_links l where l.coach_id = c.id and l.status in ('approved', 'ended') and l.decided_by is not null)
                       or length(coalesce(c.bio, '')) >= 160)),
    'players',$b$);
    if n = v then raise exception 'seo_sitemap_lists: anchor not found; not patched'; end if;
    execute n;
  end if;
end $$;;
