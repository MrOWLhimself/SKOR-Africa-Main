-- V50.1 authentication profile backend
-- Keeps a first-party SKOR profile row in sync with Supabase Auth for email/password and Google OAuth users.

alter table public.app_users add column if not exists full_name text;
alter table public.app_users add column if not exists email text;
alter table public.app_users add column if not exists auth_provider text;
alter table public.app_users add column if not exists onboarding_completed boolean not null default false;

create index if not exists app_users_email_idx on public.app_users (lower(email)) where email is not null;

create or replace function public.handle_skor_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
  safe_role text;
  display_name text;
  provider_name text;
begin
  requested_role := lower(coalesce(new.raw_user_meta_data->>'role', 'fan'));
  safe_role := case when requested_role in ('fan','player','organizer','referee','club_manager') then requested_role else 'fan' end;
  display_name := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')), '');
  provider_name := coalesce(new.raw_app_meta_data->>'provider', 'email');

  insert into public.app_users (id, role, full_name, email, auth_provider, onboarding_completed, created_at, updated_at)
  values (new.id::text, safe_role, display_name, lower(new.email), provider_name,
          case when new.raw_user_meta_data ? 'role' then true else false end, now(), now())
  on conflict (id) do update set
    full_name = coalesce(excluded.full_name, public.app_users.full_name),
    email = coalesce(excluded.email, public.app_users.email),
    auth_provider = coalesce(excluded.auth_provider, public.app_users.auth_provider),
    updated_at = now();
  return new;
end;
$$;

revoke all on function public.handle_skor_auth_user_created() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_skor_profile on auth.users;
create trigger on_auth_user_created_skor_profile
after insert on auth.users
for each row execute function public.handle_skor_auth_user_created();

-- Backfill existing accounts without altering existing application roles.
insert into public.app_users (id, role, full_name, email, auth_provider, onboarding_completed, created_at, updated_at)
select
  u.id::text,
  coalesce(au.role, case when lower(coalesce(u.raw_user_meta_data->>'role','')) in ('fan','player','organizer','referee','club_manager') then lower(u.raw_user_meta_data->>'role') else 'fan' end),
  nullif(trim(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), ''),
  lower(u.email),
  coalesce(u.raw_app_meta_data->>'provider', 'email'),
  coalesce(au.onboarding_completed, au.role is not null, false),
  coalesce(au.created_at, u.created_at, now()),
  now()
from auth.users u
left join public.app_users au on au.id = u.id::text
on conflict (id) do update set
  full_name = coalesce(public.app_users.full_name, excluded.full_name),
  email = coalesce(public.app_users.email, excluded.email),
  auth_provider = coalesce(public.app_users.auth_provider, excluded.auth_provider),
  updated_at = now();
