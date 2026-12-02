-- Isolated PostgreSQL regression fixture, not a production schema migration.
-- Minimal columns touched by the edition RPCs and existing projection trigger.
create role anon;
create role authenticated;
create schema auth;
create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create table competitions (id text primary key, name text, slug text, sport text, is_public boolean default true,
  accent_color text, created_by uuid, current_season_id text, status text, updated_at timestamptz);
create table tournaments (id text primary key, competition_id text references competitions, season_id text,
  name text, slug text unique, sport text, tournament_type text, status text, is_public boolean, accent_color text,
  max_teams integer, registration_fee numeric, start_date date, end_date date, victory_points integer,
  draw_points integer, defeat_points integer, allow_part_payment boolean, minimum_deposit_percent integer,
  created_by uuid, champion_team_id text, champion_team_name text, top_scorer_name text, top_scorer_goals integer, awards text);
create table seasons (id text primary key, competition_id text references competitions, tournament_id text unique references tournaments,
  year integer, name text, tournament_type text, status text, start_date date, end_date date, max_teams integer,
  registration_fee numeric, victory_points integer, draw_points integer, defeat_points integer,
  allow_part_payment boolean, minimum_deposit_percent integer, created_by uuid,
  champion_team_id text, champion_team_name text, top_scorer_name text, top_scorer_goals integer, awards text, updated_at timestamptz);
alter table tournaments add foreign key (season_id) references seasons;
create unique index tournaments_one_per_season on tournaments(season_id);
create table platform_sports (slug text, name text, is_active boolean);
create table competition_stages (id text primary key default gen_random_uuid()::text, competition_id text, season_id text,
  tournament_id text, name text, slug text, stage_type text, format text, order_index integer, is_active boolean,
  status text, fixtures_generated boolean, home_away boolean, groups_count integer, teams_per_group integer,
  qualifiers_per_group integer, created_by uuid, unique(season_id,order_index));
create table teams (id text primary key default gen_random_uuid()::text, tournament_id text, season_id text, competition_id text,
  club_id text, name text, logo_url text, captain_name text, captain_whatsapp text, payer_email text,
  registration_status text, amount_due numeric, amount_paid numeric, created_by uuid);
create table season_clubs (id text default gen_random_uuid()::text, season_id text, competition_id text, club_id text,
  team_id text, registration_status text, amount_due numeric, amount_paid numeric, unique(season_id,team_id));
create table competition_hall_of_fames (id text primary key, competition_id text, season_id text, tournament_id text,
  team_id text, club_id text, record_type text, value integer, notes text, season_year numeric, season_name text,
  team_name text, club_name text, title text, competition_name text, is_all_time boolean, source text, verified boolean,
  season_start_date date, season_end_date date, created_at timestamptz, updated_at timestamptz);
create function private.can_manage_competition(cid text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.competitions where id=cid and created_by=auth.uid());
$$;
-- Stub the external sport subsystem; its failure must roll back edition creation.
create function public.attach_sport_engine(text,text,text,text) returns jsonb language plpgsql as $$
begin
  if current_setting('test.fail_engine',true)='yes' then raise exception 'Engine unavailable'; end if;
  return '{"success":true}'::jsonb;
end;
$$;
grant usage on schema public,auth,private to authenticated,anon;
grant select,insert,update on all tables in schema public to authenticated;
do $$ declare tab text; begin
  foreach tab in array array['competitions','seasons','tournaments','teams','season_clubs','competition_stages'] loop
    execute format('alter table public.%I enable row level security',tab);
    execute format('create policy read_rows on public.%I for select to authenticated using (true)',tab);
    if tab='competitions' then
      execute format('create policy write_rows on public.%I for all to authenticated using (created_by=auth.uid()) with check (created_by=auth.uid())',tab);
    else
      execute format('create policy write_rows on public.%I for all to authenticated using (private.can_manage_competition(competition_id)) with check (private.can_manage_competition(competition_id))',tab);
    end if;
  end loop;
end $$;
insert into platform_sports values ('football','Football',true);
insert into competitions(id,name,slug,sport,created_by) values
  ('cup','Example Cup','example-cup','Football','00000000-0000-0000-0000-000000000001'),
  ('other','Other Cup','other-cup','Football','00000000-0000-0000-0000-000000000002');
