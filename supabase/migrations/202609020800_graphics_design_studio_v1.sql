-- SKOR Design Studio V1
-- Persistent premium graphic templates, dynamic layers, brand kits and generated export archive.
create table if not exists public.graphic_templates (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid null,
  name text not null,
  slug text null,
  category text not null,
  sport_key text null,
  competition_id text null,
  aspect_ratio text not null default '4:5',
  width integer not null default 1080,
  height integer not null default 1350,
  background_url text null,
  thumbnail_url text null,
  accent_color text null,
  visibility text not null default 'private',
  status text not null default 'active',
  version integer not null default 1,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.graphic_template_layers (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.graphic_templates(id) on delete cascade,
  layer_order integer not null default 0,
  layer_type text not null default 'text',
  data_field text null,
  label text null,
  x numeric not null default 0,
  y numeric not null default 0,
  width numeric null,
  height numeric null,
  font_family text null,
  font_size numeric null,
  font_weight text null,
  color text null,
  text_align text null,
  opacity numeric not null default 1,
  visible boolean not null default true,
  style jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.graphic_brand_kits (
  id uuid primary key default gen_random_uuid(),
  competition_id text null,
  game_id uuid null,
  name text not null,
  logo_url text null,
  primary_color text null,
  secondary_color text null,
  accent_color text null,
  sponsor_assets jsonb not null default '[]'::jsonb,
  footer_config jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.graphic_generated_assets (
  id uuid primary key default gen_random_uuid(),
  template_id uuid null references public.graphic_templates(id) on delete set null,
  competition_id text null,
  tournament_id text null,
  match_id text null,
  player_id text null,
  team_id text null,
  asset_url text null,
  format text not null default 'png',
  aspect_ratio text null,
  payload jsonb not null default '{}'::jsonb,
  generated_by uuid null,
  created_at timestamptz not null default now()
);
