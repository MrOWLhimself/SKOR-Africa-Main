create table if not exists public.media_upload_sessions(
 id uuid primary key default gen_random_uuid(),
 operation_space_id uuid not null,
 provider_id uuid,
 user_id uuid not null,
 object_key text not null unique,
 original_filename text,
 expected_mime_type text not null,
 max_bytes bigint not null,
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists media_upload_sessions_user_idx on public.media_upload_sessions(user_id,created_at desc);
create index if not exists media_upload_sessions_expiry_idx on public.media_upload_sessions(expires_at) where consumed_at is null;
alter table public.media_upload_sessions enable row level security;
revoke all on public.media_upload_sessions from anon,authenticated;
grant all on public.media_upload_sessions to service_role;
