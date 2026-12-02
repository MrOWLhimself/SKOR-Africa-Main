create table if not exists public.media_upload_sessions (
  id uuid primary key default gen_random_uuid(),
  operation_space_id uuid not null references public.competition_operation_spaces(id) on delete cascade,
  provider_id uuid not null references public.media_storage_providers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  object_key text not null,
  original_filename text not null,
  expected_mime_type text not null,
  max_bytes bigint not null check (max_bytes > 0),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint media_upload_sessions_object_key_not_blank check (length(btrim(object_key)) > 0)
);

alter table public.media_upload_sessions enable row level security;
revoke all on table public.media_upload_sessions from anon, authenticated;

create index if not exists media_upload_sessions_user_space_idx
  on public.media_upload_sessions(user_id, operation_space_id);

create index if not exists media_upload_sessions_expiry_idx
  on public.media_upload_sessions(expires_at)
  where consumed_at is null;

comment on table public.media_upload_sessions is
  'Short-lived server-only ledger for authorized direct media uploads.';
