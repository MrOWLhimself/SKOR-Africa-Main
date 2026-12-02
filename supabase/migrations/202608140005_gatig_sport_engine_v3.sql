-- GATIG sport competition engine V3
alter table public.game_sports
  add column if not exists competition_format text not null default 'knockout',
  add column if not exists scoring_mode text not null default 'points',
  add column if not exists best_of_default integer not null default 1,
  add column if not exists participant_mode text not null default 'institution',
  add column if not exists is_engine_ready boolean not null default false,
  add column if not exists setup_notes text;

alter table public.game_events
  add column if not exists round_number integer,
  add column if not exists bracket_order integer,
  add column if not exists next_event_id uuid references public.game_events(id) on delete set null,
  add column if not exists next_slot text,
  add column if not exists best_of integer not null default 1,
  add column if not exists scoring_mode text not null default 'points',
  add column if not exists winner_advances boolean not null default true;

create table if not exists public.game_event_sets (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade, event_id uuid not null references public.game_events(id) on delete cascade,
  set_number integer not null, home_score numeric, away_score numeric,
  winner_institution_id uuid references public.game_institutions(id) on delete set null, detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(event_id,set_number)
);

create table if not exists public.game_taekwondo_categories (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade, name text not null, gender text,
  weight_min_kg numeric, weight_max_kg numeric, status text not null default 'setup', display_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.game_taekwondo_bouts (
  id uuid primary key default gen_random_uuid(), game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  sport_id uuid not null references public.game_sports(id) on delete cascade,
  category_id uuid not null references public.game_taekwondo_categories(id) on delete cascade,
  event_id uuid references public.game_events(id) on delete set null, round_number integer, round_name text, bracket_order integer,
  red_institution_id uuid references public.game_institutions(id) on delete set null, blue_institution_id uuid references public.game_institutions(id) on delete set null,
  red_athlete_id uuid references public.game_athletes(id) on delete set null, blue_athlete_id uuid references public.game_athletes(id) on delete set null,
  red_score integer not null default 0, blue_score integer not null default 0,
  winner_institution_id uuid references public.game_institutions(id) on delete set null,
  winner_athlete_id uuid references public.game_athletes(id) on delete set null, result_method text, status text not null default 'scheduled',
  next_bout_id uuid, next_slot text, verified_by uuid, verified_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

alter table public.game_event_sets enable row level security;
alter table public.game_taekwondo_categories enable row level security;
alter table public.game_taekwondo_bouts enable row level security;

drop policy if exists game_event_sets_public_read on public.game_event_sets;
create policy game_event_sets_public_read on public.game_event_sets for select using (true);
drop policy if exists game_event_sets_manager_write on public.game_event_sets;
create policy game_event_sets_manager_write on public.game_event_sets for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_tkd_categories_public_read on public.game_taekwondo_categories;
create policy game_tkd_categories_public_read on public.game_taekwondo_categories for select using (true);
drop policy if exists game_tkd_categories_manager_write on public.game_taekwondo_categories;
create policy game_tkd_categories_manager_write on public.game_taekwondo_categories for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

drop policy if exists game_tkd_bouts_public_read on public.game_taekwondo_bouts;
create policy game_tkd_bouts_public_read on public.game_taekwondo_bouts for select using (true);
drop policy if exists game_tkd_bouts_manager_write on public.game_taekwondo_bouts;
create policy game_tkd_bouts_manager_write on public.game_taekwondo_bouts for all to authenticated using (private.can_manage_game(game_id)) with check (private.can_manage_game(game_id));

create or replace function public.advance_game_event_winner(p_event_id uuid) returns jsonb language plpgsql security definer set search_path=public,private as $$
declare e public.game_events%rowtype; winner_id uuid; winner_name text;
begin
  select * into e from public.game_events where id=p_event_id;
  if not found then raise exception 'Event not found'; end if;
  if not private.can_manage_game(e.game_id) then raise exception 'Games management access required'; end if;
  if e.verification_status <> 'verified' then raise exception 'Verify the result before advancing the winner'; end if;
  winner_id := e.winner_institution_id;
  if winner_id is null or e.next_event_id is null then return jsonb_build_object('advanced',false,'reason','No winner or next event configured'); end if;
  select coalesce(short_name,name) into winner_name from public.game_institutions where id=winner_id;
  if lower(coalesce(e.next_slot,'home'))='away' then update public.game_events set away_institution_id=winner_id,away_name=winner_name,updated_at=now() where id=e.next_event_id;
  else update public.game_events set home_institution_id=winner_id,home_name=winner_name,updated_at=now() where id=e.next_event_id; end if;
  return jsonb_build_object('advanced',true,'next_event_id',e.next_event_id,'slot',coalesce(e.next_slot,'home'),'winner_institution_id',winner_id);
end; $$;
grant execute on function public.advance_game_event_winner(uuid) to authenticated;
