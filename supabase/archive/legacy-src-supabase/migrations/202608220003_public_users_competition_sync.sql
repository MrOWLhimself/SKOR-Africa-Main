begin;

create table if not exists public.public_user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  public_slug text not null unique,
  display_name text not null,
  avatar_url text,
  position text,
  bio text,
  country text,
  country_code text,
  state text,
  city text,
  website text,
  instagram text,
  tiktok text,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.public_user_profiles enable row level security;
grant select on public.public_user_profiles to anon, authenticated;
grant insert, update on public.public_user_profiles to authenticated;

drop policy if exists public_user_profiles_public_read on public.public_user_profiles;
drop policy if exists public_user_profiles_own_insert on public.public_user_profiles;
drop policy if exists public_user_profiles_own_update on public.public_user_profiles;

create policy public_user_profiles_public_read
on public.public_user_profiles for select to anon, authenticated
using (is_public = true or user_id = (select auth.uid()));

create policy public_user_profiles_own_insert
on public.public_user_profiles for insert to authenticated
with check (user_id = (select auth.uid()));

create policy public_user_profiles_own_update
on public.public_user_profiles for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

insert into public.public_user_profiles (user_id, public_slug, display_name, avatar_url, position, bio, country, country_code, state, city, website, instagram, tiktok, is_public)
select u.id,
  trim(both '-' from lower(regexp_replace(coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1)), '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || substr(u.id::text, 1, 6),
  coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1)),
  nullif(u.raw_user_meta_data->>'avatar_url', ''), nullif(u.raw_user_meta_data->>'position', ''), nullif(u.raw_user_meta_data->>'bio', ''),
  nullif(u.raw_user_meta_data->>'country', ''), nullif(u.raw_user_meta_data->>'country_code', ''), nullif(u.raw_user_meta_data->>'state', ''),
  nullif(u.raw_user_meta_data->>'city', ''), nullif(u.raw_user_meta_data->>'website', ''), nullif(u.raw_user_meta_data->>'instagram', ''),
  nullif(u.raw_user_meta_data->>'tiktok', ''), true
from auth.users u
on conflict (user_id) do nothing;

insert into public.competitions (id, name, slug, sport, description, logo_url, banner_url, accent_color, is_public, status, organization_id, created_by, current_season_id, location_city, location_state, platform_sport_id, sport_engine_binding_id, country_code, currency_code, timezone, locale, admin_region_1, admin_region_2)
select 'cosped-dean-cup-competition', 'COSPED Dean Cup', 'cosped-dean-cup', 'Football', nullif(trim(t.description), ''), t.logo_url, nullif(t.banner_url, ''), coalesce(t.accent_color, '#BFFE00'), coalesce(t.is_public, true), case when lower(coalesce(t.status, '')) in ('ended', 'completed', 'finished') then 'Ended' else t.status end, t.organization_id, t.created_by, t.season_id, t.location_city, t.location_state, t.platform_sport_id, t.sport_engine_binding_id, t.country_code, t.currency_code, t.timezone, t.locale, t.admin_region_1, t.admin_region_2
from public.tournaments t
where t.id = '6a096c3cf78218abe07e56a7'
on conflict (id) do nothing;

update public.tournaments
set competition_id = 'cosped-dean-cup-competition', updated_at = now()
where id = '6a096c3cf78218abe07e56a7' and competition_id is null;

create or replace function public.sync_tournament_competition_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tournament_id is not null then
    select t.competition_id into new.competition_id
    from public.tournaments t
    where t.id = new.tournament_id;
  end if;
  return new;
end;
$$;

do $$
declare table_name text;
begin
  foreach table_name in array array['matches','teams','standings','seasons','team_players','team_registrations','match_events','player_stats']
  loop
    execute format('drop trigger if exists sync_tournament_competition_id on public.%I', table_name);
    execute format('create trigger sync_tournament_competition_id before insert or update of tournament_id,competition_id on public.%I for each row execute function public.sync_tournament_competition_id()', table_name);
  end loop;
end;
$$;

update public.matches x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.teams x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.standings x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.seasons x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.team_players x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.team_registrations x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.match_events x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;
update public.player_stats x set competition_id=t.competition_id from public.tournaments t where x.tournament_id=t.id and x.competition_id is distinct from t.competition_id;

update public.competitions c
set total_seasons=(select count(*) from public.seasons s where s.competition_id=c.id),
  total_teams=(select count(distinct tm.id) from public.teams tm where tm.competition_id=c.id),
  total_matches=(select count(*) from public.matches m where m.competition_id=c.id),
  total_goals=(select coalesce(sum(coalesce(m.home_score,0)+coalesce(m.away_score,0)),0) from public.matches m where m.competition_id=c.id and m.home_score is not null and m.away_score is not null),
  last_history_sync_at=now(), updated_at=now();

commit;
