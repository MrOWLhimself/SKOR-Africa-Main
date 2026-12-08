-- v346: coach and scout signups were saved as 'fan' because the signup trigger only knew five roles.
-- Safe to re-run. Adds coach and scout, then repairs accounts that asked for those roles and were stored as fan.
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
  safe_role := case when requested_role in ('fan','player','organizer','referee','club_manager','coach','scout') then requested_role else 'fan' end;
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

-- Repair: only accounts still on 'fan' whose signup asked for coach or scout. Admin and other roles are never touched.
update public.app_users au
set role = lower(u.raw_user_meta_data->>'role'), updated_at = now()
from auth.users u
where au.id = u.id::text
  and lower(coalesce(au.role, 'fan')) = 'fan'
  and lower(coalesce(u.raw_user_meta_data->>'role', '')) in ('coach', 'scout');
