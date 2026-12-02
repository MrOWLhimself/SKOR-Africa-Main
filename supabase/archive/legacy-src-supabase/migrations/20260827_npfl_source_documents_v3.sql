create table if not exists public.competition_source_documents (
  id uuid primary key default gen_random_uuid(), competition_id text not null, tournament_id text, season_id text,
  source_name text not null, document_type text not null, source_url text not null, source_label text,
  status text not null default 'DISCOVERED', checksum_sha256 text, metadata jsonb not null default '{}'::jsonb,
  discovered_at timestamptz not null default now(), last_checked_at timestamptz, imported_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(competition_id, document_type, source_url)
);
create index if not exists idx_comp_source_docs_tournament on public.competition_source_documents(tournament_id, document_type);
alter table public.competition_source_documents enable row level security;
drop policy if exists "public read npfl source docs" on public.competition_source_documents;
create policy "public read npfl source docs" on public.competition_source_documents for select using (competition_id='npfl');
insert into public.competition_source_documents(competition_id,tournament_id,season_id,source_name,document_type,source_url,source_label,status,metadata)
values ('npfl','npfl-2025-26','npfl-2025-26-season','Official NPFL website','OFFICIAL_FIXTURE_DOCUMENT','https://npfl.com.ng/wp-content/uploads/2025/08/THE-2025-2026-NPFL-FIXTURES-1.pdf','Official fixtures for 2025/26','VERIFIED_SOURCE',jsonb_build_object('pages',14,'expected_fixtures',380))
on conflict (competition_id,document_type,source_url) do update set updated_at=now(),status=excluded.status,metadata=excluded.metadata;
