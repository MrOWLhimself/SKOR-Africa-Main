-- Align live Supabase schema with SKOR Create Event / Competition / Season product contracts.
alter table public.tournaments
  add column if not exists location_city text,
  add column if not exists location_state text,
  add column if not exists organizer_name text,
  add column if not exists accent_color text default '#BFFE00',
  add column if not exists rules text,
  add column if not exists awards text,
  add column if not exists contacts_info text,
  add column if not exists allow_fan_posts boolean not null default true,
  add column if not exists allow_comments boolean not null default true,
  add column if not exists suspension_yellow text default 'no',
  add column if not exists suspension_red text default '1',
  add column if not exists card_scope text default 'tournament',
  add column if not exists game_count_mode text default 'all',
  add column if not exists is_migrated boolean not null default false,
  add column if not exists organization_id text;

alter table public.competitions
  add column if not exists current_season_id text,
  add column if not exists founded_year integer,
  add column if not exists location_city text,
  add column if not exists location_state text,
  add column if not exists seo_title text,
  add column if not exists seo_description text,
  add column if not exists share_image_url text,
  add column if not exists custom_domain_status text default 'not_configured',
  add column if not exists custom_domain_verified_at timestamptz,
  add column if not exists last_resolved_at timestamptz;

alter table public.seasons
  add column if not exists organization_id text,
  add column if not exists year integer,
  add column if not exists tournament_type text,
  add column if not exists registration_fee numeric default 0,
  add column if not exists allow_part_payment boolean not null default false,
  add column if not exists minimum_deposit_percent integer default 100,
  add column if not exists max_teams integer default 16,
  add column if not exists victory_points integer default 3,
  add column if not exists draw_points integer default 1,
  add column if not exists defeat_points integer default 0,
  add column if not exists rules text,
  add column if not exists awards text,
  add column if not exists allow_fan_posts boolean not null default true,
  add column if not exists allow_comments boolean not null default true,
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz default now();

alter table public.competition_stages
  add column if not exists tournament_id text,
  add column if not exists organization_id text;

create index if not exists idx_tournaments_organization_id on public.tournaments(organization_id);
create index if not exists idx_seasons_competition_id on public.seasons(competition_id);
create index if not exists idx_seasons_tournament_id on public.seasons(tournament_id);
create index if not exists idx_competition_stages_tournament_id on public.competition_stages(tournament_id);
