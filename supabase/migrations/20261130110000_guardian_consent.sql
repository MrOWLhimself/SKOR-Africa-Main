-- v329: parent / guardian consent for under-18 players. Safe to re-run.
-- Team registrations did not ask for a date of birth (472 of 8,442 people have one) and nothing recorded a parent's
-- permission, although 100 known under-18s (87 competition registrations) are filmed, named, rated and shown publicly.
-- Now: registration asks for the date of birth; for under-18s a parent or guardian gives consent to take part, and
-- separately to filming/photos and to a public profile. Organisers see who is missing consent. Under-18s without
-- consent to a public profile have their photo and profile link hidden in the public athlete directory.

create table if not exists public.guardian_consents (
  id uuid primary key default gen_random_uuid(),
  tournament_player_id text references public.tournament_players(id) on delete set null,
  sport_person_id text,
  profile_id text,
  tournament_id text,
  team_id text,
  child_name text,
  date_of_birth date not null,
  guardian_name text not null,
  guardian_phone text not null,
  guardian_relationship text not null,
  consent_participation boolean not null default false,
  consent_filming boolean not null default false,
  consent_public_profile boolean not null default false,
  method text not null default 'online' check (method in ('online', 'paper', 'verbal_confirmed')),
  given_by uuid,
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid,
  notes text
);
create index if not exists guardian_consents_tp_idx on public.guardian_consents (tournament_player_id) where withdrawn_at is null;
create index if not exists guardian_consents_person_idx on public.guardian_consents (sport_person_id) where withdrawn_at is null;
alter table public.guardian_consents enable row level security; -- no policies: read and write only through the functions below
revoke all on public.guardian_consents from anon, authenticated;

create or replace function private.age_on(p_dob date, p_day date default current_date) returns int language sql immutable set search_path to '' as $$
  select case when p_dob is null then null else extract(year from age(p_day, p_dob))::int end;
$$;

-- Current consent for a registration (or the same person in another competition).
create or replace function private.current_guardian_consent(p_tournament_player_id text) returns public.guardian_consents
language sql stable security definer set search_path to '' as $$
  select g.* from public.guardian_consents g
  left join public.tournament_players tp on tp.id = p_tournament_player_id
  where g.withdrawn_at is null and (g.tournament_player_id = p_tournament_player_id or (tp.sport_person_id is not null and g.sport_person_id = tp.sport_person_id::text))
  order by (g.tournament_player_id = p_tournament_player_id) desc, g.given_at desc limit 1;
$$;

-- Save a player's date of birth and, for under-18s, the parent / guardian consent.
-- Allowed: the player, their club/team manager, the organiser, an admin.
create or replace function public.skor_save_player_age_consent(p_tournament_player_id text, p_date_of_birth date, p_guardian jsonb default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare tp public.tournament_players%rowtype; a int; g jsonb := coalesce(p_guardian, '{}'::jsonb); cid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into tp from public.tournament_players where id = p_tournament_player_id;
  if not found then raise exception 'Player registration not found'; end if;
  if not (tp.user_id::text = auth.uid()::text or coalesce(private.can_manage_player_profile(tp.profile_id::text), false)
          or coalesce(private.can_manage_team(tp.team_id), false) or coalesce(private.can_manage_tournament(tp.tournament_id), false)
          or coalesce(private.current_user_is_admin(), false)) then
    raise exception 'Only the player, their team manager or the organiser can do this';
  end if;
  if p_date_of_birth is null or p_date_of_birth > current_date or p_date_of_birth < current_date - interval '80 years' then
    raise exception 'Enter a real date of birth';
  end if;
  a := private.age_on(p_date_of_birth);

  if tp.sport_person_id is not null then
    update public.sport_people set date_of_birth = p_date_of_birth where id::text = tp.sport_person_id::text and date_of_birth is distinct from p_date_of_birth;
  end if;
  if tp.profile_id is not null then
    update public.player_profiles set age = a where id::text = tp.profile_id::text and age is distinct from a;
  end if;

  if a >= 18 then
    return jsonb_build_object('age', a, 'minor', false, 'consent', null);
  end if;
  if coalesce(trim(g->>'guardian_name'), '') = '' or coalesce(trim(g->>'guardian_phone'), '') = '' or coalesce(trim(g->>'guardian_relationship'), '') = '' then
    raise exception 'Under 18: enter the parent or guardian''s name, phone number and relationship';
  end if;
  if not coalesce((g->>'consent_participation')::boolean, false) then
    raise exception 'Under 18: the parent or guardian must agree to the player taking part';
  end if;
  update public.guardian_consents set withdrawn_at = now(), withdrawn_by = auth.uid(), notes = coalesce(notes || ' ', '') || '(replaced)'
   where withdrawn_at is null and (tournament_player_id = tp.id or (tp.sport_person_id is not null and sport_person_id = tp.sport_person_id::text));
  insert into public.guardian_consents (tournament_player_id, sport_person_id, profile_id, tournament_id, team_id, child_name, date_of_birth,
    guardian_name, guardian_phone, guardian_relationship, consent_participation, consent_filming, consent_public_profile, method, given_by, notes)
  values (tp.id, tp.sport_person_id::text, tp.profile_id::text, tp.tournament_id, tp.team_id, tp.display_name, p_date_of_birth,
    trim(g->>'guardian_name'), trim(g->>'guardian_phone'), trim(g->>'guardian_relationship'), true,
    coalesce((g->>'consent_filming')::boolean, false), coalesce((g->>'consent_public_profile')::boolean, false),
    case when g->>'method' in ('online', 'paper', 'verbal_confirmed') then g->>'method' else 'online' end, auth.uid(), nullif(trim(g->>'notes'), ''))
  returning id into cid;
  return jsonb_build_object('age', a, 'minor', true, 'consent', cid);
end $$;

-- What a player / manager / organiser sees for one registration (no guardian phone for others).
create or replace function public.skor_player_age_consent(p_tournament_player_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare tp public.tournament_players%rowtype; dob date; c public.guardian_consents%rowtype;
begin
  select * into tp from public.tournament_players where id = p_tournament_player_id;
  if not found then return null; end if;
  if not (tp.user_id::text = coalesce(auth.uid()::text, '-') or coalesce(private.can_manage_player_profile(tp.profile_id::text), false)
          or coalesce(private.can_manage_team(tp.team_id), false) or coalesce(private.can_manage_tournament(tp.tournament_id), false)
          or coalesce(private.current_user_is_admin(), false)) then
    raise exception 'Not allowed';
  end if;
  select sp.date_of_birth into dob from public.sport_people sp where sp.id::text = tp.sport_person_id::text;
  c := private.current_guardian_consent(tp.id);
  return jsonb_build_object('date_of_birth', coalesce(dob, c.date_of_birth), 'age', private.age_on(coalesce(dob, c.date_of_birth)),
    'consent', case when c.id is null then null else jsonb_build_object('guardian_name', c.guardian_name, 'guardian_relationship', c.guardian_relationship,
      'guardian_phone', c.guardian_phone, 'filming', c.consent_filming, 'public_profile', c.consent_public_profile, 'method', c.method, 'given_at', c.given_at) end);
end $$;

-- Organiser: consent status for a competition.
create or replace function public.skor_consent_overview(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.can_manage_tournament(p_tournament_id), false) and not coalesce(private.current_user_is_admin(), false) then
    raise exception 'Organiser access only' using errcode = '42501';
  end if;
  return (with r as (
      select tp.id, tp.display_name, tp.team_id, tm.name team, coalesce(sp.date_of_birth, c.date_of_birth) dob, c.id cid, c.consent_filming, c.consent_public_profile, c.guardian_name
      from public.tournament_players tp
      left join public.teams tm on tm.id = tp.team_id
      left join public.sport_people sp on sp.id::text = tp.sport_person_id::text
      left join lateral (select * from private.current_guardian_consent(tp.id)) c on true
      where tp.tournament_id = p_tournament_id and lower(coalesce(tp.status, 'active')) not in ('rejected', 'removed', 'withdrawn', 'transferred_out', 'released'))
    select jsonb_build_object(
      'players', (select count(*) from r),
      'no_date_of_birth', (select count(*) from r where dob is null),
      'under_18', (select count(*) from r where private.age_on(dob) < 18),
      'under_18_without_consent', (select count(*) from r where private.age_on(dob) < 18 and cid is null),
      'missing', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', display_name, 'team', team, 'age', private.age_on(dob)) order by team, display_name)
                           from r where private.age_on(dob) < 18 and cid is null), '[]'::jsonb),
      'by_team', coalesce((select jsonb_agg(x order by x->>'team') from (select jsonb_build_object('team', team, 'players', count(*), 'no_dob', count(*) filter (where dob is null),
                           'under_18', count(*) filter (where private.age_on(dob) < 18), 'without_consent', count(*) filter (where private.age_on(dob) < 18 and cid is null)) x
                           from r group by team) q), '[]'::jsonb)));
end $$;

-- Public athlete directory: hide photo and profile link of under-18s without consent to a public profile.
create or replace function private.minor_profile_hidden(p_sport_person_id text, p_tournament_player_id text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select private.age_on(sp.date_of_birth) < 18 from public.sport_people sp where sp.id::text = p_sport_person_id), false)
    and not exists (select 1 from public.guardian_consents g where g.withdrawn_at is null and g.consent_public_profile
                    and (g.sport_person_id = p_sport_person_id or g.tournament_player_id = p_tournament_player_id));
$$;

do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('public.skor_players_directory(text,text,text,integer,integer)'::regprocedure), chr(13), '');
  if position('minor_profile_hidden' in v) = 0 then
    n := replace(v, $a$coalesce(tp.motm_awards, 0) motm, tm.name as team_name,$a$,
      $b$coalesce(tp.motm_awards, 0) motm, private.minor_profile_hidden(tp.sport_person_id::text, tp.id) as hidden, tm.name as team_name,$b$);
    n := replace(n, $a$count(distinct b.tournament_id)::int competitions$a$, $b$count(distinct b.tournament_id)::int competitions, bool_or(b.hidden) hidden$b$);
    n := replace(n, $a$select a.*, coalesce(pp.full_name, a.display_name) as name, coalesce(pp.photo_url, a.photo_url) as photo,
      case when pp.id is not null and pp.is_public is not false then coalesce(pp.public_slug, pp.id::text) end as profile_link,$a$,
      $b$select a.*, coalesce(pp.full_name, a.display_name) as name, case when a.hidden then null else coalesce(pp.photo_url, a.photo_url) end as photo,
      case when not a.hidden and pp.id is not null and pp.is_public is not false then coalesce(pp.public_slug, pp.id::text) end as profile_link,$b$);
    n := replace(n, $a$to_jsonb(r) - 'pkey' - 'display_name' - 'photo_url'$a$, $b$to_jsonb(r) - 'pkey' - 'display_name' - 'photo_url' - 'hidden'$b$);
    if position('bool_or(b.hidden)' in n) = 0 or position('when a.hidden then null' in n) = 0 then raise exception 'skor_players_directory: parts not found; not patched'; end if;
    execute n;
  end if;
end $$;

grant execute on function public.skor_save_player_age_consent(text, date, jsonb) to authenticated;
grant execute on function public.skor_player_age_consent(text) to authenticated;
grant execute on function public.skor_consent_overview(text) to authenticated;
revoke execute on function public.skor_save_player_age_consent(text, date, jsonb) from anon;
revoke execute on function public.skor_player_age_consent(text) from anon;
revoke execute on function public.skor_consent_overview(text) from anon;
revoke execute on function public.skor_save_player_age_consent(text, date, jsonb) from public;
revoke execute on function public.skor_player_age_consent(text) from public;
revoke execute on function public.skor_consent_overview(text) from public;

-- Check
select to_regclass('public.guardian_consents') is not null as consent_table,
  position('minor_profile_hidden' in pg_get_functiondef('public.skor_players_directory(text,text,text,integer,integer)'::regprocedure)) > 0 as directory_hides_minors,
  (select count(*) from public.sport_people where private.age_on(date_of_birth) < 18) as known_under_18;
