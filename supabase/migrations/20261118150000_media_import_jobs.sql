-- Applied live. One-off WordPress import support (edge function media-import-wordpress). No API access for anon/authenticated.
create table if not exists public.skor_media_import_jobs (
  id uuid primary key default gen_random_uuid(), source text not null default 'wordpress', token text unique,
  status text not null default 'pending', fallback_scope jsonb not null default '{}', report jsonb,
  created_at timestamptz not null default now(), finished_at timestamptz);
alter table public.skor_media_import_jobs enable row level security;
revoke all on public.skor_media_import_jobs from anon, authenticated;
