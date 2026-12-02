-- SKOR Competition Report Centre
-- Live production received this migration in three idempotent passes on 2026-08-14.
-- Core persistent report model. Snapshot RPCs are defined in 202608140006.
create table if not exists public.competition_reports (
  id text primary key default gen_random_uuid()::text,
  tournament_id text references public.tournaments(id) on delete cascade,
  competition_id text references public.competitions(id) on delete cascade,
  season_id text references public.seasons(id) on delete set null,
  report_type text not null default 'final', title text not null, subtitle text,
  public_slug text unique, status text not null default 'draft', template_key text not null default 'skor_official',
  cover_image_url text, accent_color text, white_label boolean not null default false,
  sponsor_branding jsonb not null default '{}'::jsonb, snapshot jsonb not null default '{}'::jsonb,
  analytics_snapshot jsonb not null default '{}'::jsonb, generated_at timestamptz, published_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.competition_report_sections (
 id text primary key default gen_random_uuid()::text, report_id text not null references public.competition_reports(id) on delete cascade,
 section_key text not null, title text not null, body text, sort_order integer not null default 0,is_visible boolean not null default true,
 is_editable boolean not null default true,metadata jsonb not null default '{}'::jsonb,created_by uuid default auth.uid(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(report_id,section_key)
);
create table if not exists public.competition_report_media (
 id text primary key default gen_random_uuid()::text,report_id text not null references public.competition_reports(id) on delete cascade,
 media_url text not null,media_type text not null default 'image',caption text,credit text,section_key text,sort_order integer not null default 0,
 created_by uuid default auth.uid(),created_at timestamptz not null default now()
);
alter table public.competition_reports enable row level security;
alter table public.competition_report_sections enable row level security;
alter table public.competition_report_media enable row level security;
