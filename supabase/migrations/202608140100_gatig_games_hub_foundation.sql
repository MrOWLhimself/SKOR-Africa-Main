-- GATIG / multi-sport Games foundation. Production migration applied 2026-08-14.
create table if not exists public.multi_sport_games (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null,
  short_name text, edition text, theme text, description text, start_date date, end_date date,
  city text, state text, country text default 'Nigeria', primary_venue text, organizer_name text,
  presenter_name text, logo_url text, banner_url text, accent_color text default '#0B6B43',
  secondary_color text default '#F5A623', status text not null default 'upcoming', is_public boolean not null default true,
  owner_user_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.game_sports (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  slug text not null, name text not null, icon_key text, engine_type text not null default 'generic',
  tournament_id text references public.tournaments(id) on delete set null, competition_id text references public.competitions(id) on delete set null,
  display_order integer not null default 0, status text not null default 'setup', gender_mode text default 'mixed',
  medal_events_count integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(game_id, slug)
);
create table if not exists public.game_institutions (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  name text not null, short_name text, logo_url text, city text, state text, delegation_head text, contact_email text,
  contact_phone text, status text not null default 'invited', display_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(game_id,name)
);
create table if not exists public.game_venues (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  name text not null, address text, city text, sports text[] not null default '{}', capacity integer,
  status text not null default 'active', created_at timestamptz not null default now(), unique(game_id,name)
);
create table if not exists public.game_events (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete cascade, venue_id uuid references public.game_venues(id) on delete set null,
  event_date date, start_time text, end_time text, title text not null, stage text, category text, gender text,
  event_type text not null default 'match', status text not null default 'scheduled',
  home_institution_id uuid references public.game_institutions(id) on delete set null,
  away_institution_id uuid references public.game_institutions(id) on delete set null,
  home_name text, away_name text, home_score numeric, away_score numeric, score_detail jsonb not null default '{}'::jsonb,
  result_text text, winner_institution_id uuid references public.game_institutions(id) on delete set null,
  is_medal_event boolean not null default false, source_tournament_id text references public.tournaments(id) on delete set null,
  source_match_id text references public.matches(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.game_medals (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null, institution_id uuid not null references public.game_institutions(id) on delete cascade,
  event_id uuid references public.game_events(id) on delete set null, medal text not null check (medal in ('gold','silver','bronze')),
  category text, athlete_name text, team_name text, awarded_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table if not exists public.game_staff (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid references public.game_sports(id) on delete set null, user_id uuid not null, role text not null default 'official',
  status text not null default 'active', created_at timestamptz not null default now(), unique(game_id,user_id,sport_id)
);

create or replace function private.can_manage_game(target_game_id uuid) returns boolean language sql stable security definer set search_path=public,private as $$
 select exists(select 1 from public.multi_sport_games g where g.id=target_game_id and g.owner_user_id=auth.uid())
 or exists(select 1 from public.game_staff gs where gs.game_id=target_game_id and gs.user_id=auth.uid() and gs.status='active')
 or private.current_user_is_admin();
$$;
grant usage on schema private to anon,authenticated;
grant execute on function private.can_manage_game(uuid) to anon,authenticated;
create or replace function public.can_manage_game_access(p_game_id uuid) returns boolean language sql stable security definer set search_path=public,private as $$ select private.can_manage_game(p_game_id); $$;
grant execute on function public.can_manage_game_access(uuid) to authenticated;

alter table public.multi_sport_games enable row level security;
alter table public.game_sports enable row level security;
alter table public.game_institutions enable row level security;
alter table public.game_venues enable row level security;
alter table public.game_events enable row level security;
alter table public.game_medals enable row level security;
alter table public.game_staff enable row level security;

drop policy if exists games_public_read on public.multi_sport_games;
create policy games_public_read on public.multi_sport_games for select to public using (is_public or private.can_manage_game(id));
drop policy if exists games_manager_write on public.multi_sport_games;
create policy games_manager_write on public.multi_sport_games for all to authenticated using (private.can_manage_game(id)) with check (private.can_manage_game(id));

do $$
declare t text;
begin
 foreach t in array array['game_sports','game_institutions','game_venues','game_events','game_medals'] loop
   execute format('drop policy if exists %I_public_read on public.%I',t,t);
   execute format('create policy %I_public_read on public.%I for select to public using (exists (select 1 from public.multi_sport_games g where g.id=game_id and g.is_public))',t,t);
   execute format('drop policy if exists %I_manager_write on public.%I',t,t);
   execute format('create policy %I_manager_write on public.%I for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id))',t,t);
 end loop;
end $$;
drop policy if exists game_staff_manager_read on public.game_staff;
create policy game_staff_manager_read on public.game_staff for select to authenticated using (private.can_manage_game(game_id));
drop policy if exists game_staff_manager_write on public.game_staff;
create policy game_staff_manager_write on public.game_staff for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

create index if not exists idx_game_sports_game_order on public.game_sports(game_id,display_order);
create index if not exists idx_game_events_game_date on public.game_events(game_id,event_date,start_time);
create index if not exists idx_game_events_sport_status on public.game_events(sport_id,status);
create index if not exists idx_game_medals_game_institution on public.game_medals(game_id,institution_id,medal);
create index if not exists idx_game_institutions_game on public.game_institutions(game_id,display_order);

create or replace view public.game_medal_table as
select gm.game_id,gm.institution_id,gi.name institution_name,gi.short_name,gi.logo_url,
 count(*) filter(where gm.medal='gold')::int gold,count(*) filter(where gm.medal='silver')::int silver,
 count(*) filter(where gm.medal='bronze')::int bronze,count(*)::int total
from public.game_medals gm join public.game_institutions gi on gi.id=gm.institution_id
group by gm.game_id,gm.institution_id,gi.name,gi.short_name,gi.logo_url;
grant select on public.game_medal_table to anon,authenticated;

insert into public.multi_sport_games(slug,name,short_name,edition,theme,description,start_date,end_date,city,state,primary_venue,organizer_name,presenter_name,accent_color,secondary_color,status,is_public)
select 'gatig-2026','Gateway Tertiary Institutions Games 2026','GATIG 2026','2026','Building A Better Ogun Sporting Future Together',
'Gateway Tertiary Institutions Games bringing tertiary institutions across Ogun State together through multi-sport competition.',
'2026-08-30','2026-09-05','Abeokuta','Ogun State','MKO Abiola Sports Arena and Ogun State Sports Council','Gateway Tertiary Institutions Games Council','Ministry of Sports Development, Ogun State','#0B6B43','#F5A623','upcoming',true
where not exists(select 1 from public.multi_sport_games where slug='gatig-2026');

with g as(select id from public.multi_sport_games where slug='gatig-2026')
insert into public.game_sports(game_id,slug,name,icon_key,engine_type,display_order,status)
select g.id,s.slug,s.name,s.icon_key,s.engine_type,s.display_order,'setup' from g cross join (values
('football','Football','football','football',1),('athletics','Athletics','athletics','athletics',2),('volleyball','Volleyball','volleyball','generic_set',3),
('basketball','Basketball','basketball','basketball',4),('taekwondo','Taekwondo','taekwondo','combat',5),('chess','Chess','chess','generic_match',6),
('table-tennis','Table Tennis','table-tennis','generic_set',7),('ayo','Ayo','ayo','generic_match',8),('tennis','Tennis','tennis','generic_set',9),
('badminton','Badminton','badminton','generic_set',10)) s(slug,name,icon_key,engine_type,display_order)
on conflict(game_id,slug) do update set name=excluded.name,icon_key=excluded.icon_key,engine_type=excluded.engine_type,display_order=excluded.display_order;

with g as(select id from public.multi_sport_games where slug='gatig-2026')
insert into public.game_venues(game_id,name,city,status)
select g.id,v.name,'Abeokuta','active' from g cross join (values('MKO Abiola Sports Arena'),('Ogun State Sports Council')) v(name)
on conflict(game_id,name) do nothing;
