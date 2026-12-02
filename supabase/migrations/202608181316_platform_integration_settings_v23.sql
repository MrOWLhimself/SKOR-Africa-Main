create table if not exists public.platform_integration_settings (
  integration text primary key,
  status text not null default 'not_configured',
  settings jsonb not null default '{}'::jsonb,
  last_tested_at timestamptz,
  last_test_status text,
  last_test_message text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.platform_integration_settings enable row level security;
revoke all on public.platform_integration_settings from anon,authenticated;
grant all on public.platform_integration_settings to service_role;
drop policy if exists integration_settings_deny_client on public.platform_integration_settings;
create policy integration_settings_deny_client on public.platform_integration_settings for all to anon,authenticated using(false) with check(false);
