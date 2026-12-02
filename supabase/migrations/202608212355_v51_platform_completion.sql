-- SKOR Africa V51 platform completion
create extension if not exists pgcrypto;

alter table if exists public.fan_commercial_campaigns
  add column if not exists budget_amount numeric(14,2),
  add column if not exists currency_code text default 'NGN',
  add column if not exists targeting jsonb not null default '{}'::jsonb,
  add column if not exists objective text,
  add column if not exists report_status text default 'live';

alter table if exists public.fan_missions
  add column if not exists qr_token text,
  add column if not exists evidence_required boolean not null default false,
  add column if not exists evidence_instructions text,
  add column if not exists venue_name text,
  add column if not exists trigger_type text default 'manual',
  add column if not exists trigger_offset_minutes integer default 0,
  add column if not exists auto_generated boolean not null default false;
create unique index if not exists fan_missions_qr_token_uidx on public.fan_missions(qr_token) where qr_token is not null;

alter table if exists public.fan_mission_completions
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists verification_payload jsonb not null default '{}'::jsonb;

create table if not exists public.fan_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null,
  referred_user_id uuid,
  referral_code text not null,
  source text default 'fan',
  status text not null default 'pending' check (status in ('pending','qualified','rewarded','rejected')),
  points_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  qualified_at timestamptz,
  unique(referrer_user_id, referral_code)
);

create table if not exists public.notification_preferences (
  user_id uuid primary key,
  in_app boolean not null default true,
  email boolean not null default true,
  web_push boolean not null default true,
  match_reminders boolean not null default true,
  results boolean not null default true,
  missions boolean not null default true,
  rewards boolean not null default true,
  club_activity boolean not null default true,
  competition_updates boolean not null default true,
  sponsor_campaigns boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  type text not null default 'system',
  title text not null,
  body text,
  action_url text,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists app_notifications_user_created_idx on public.app_notifications(user_id,created_at desc);

create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  session_key text not null,
  device_label text,
  user_agent text,
  ip_hash text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(user_id,session_key)
);
create index if not exists user_sessions_user_idx on public.user_sessions(user_id,last_seen_at desc);

create table if not exists public.competition_automation_rules (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  created_by uuid,
  rule_type text not null,
  enabled boolean not null default true,
  offset_minutes integer not null default 0,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tournament_id,rule_type)
);

create table if not exists public.sponsor_campaign_report_snapshots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid,
  tournament_id text,
  sponsor_name text,
  generated_by uuid,
  report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
alter table public.app_notifications enable row level security;
alter table public.user_sessions enable row level security;
alter table public.fan_referrals enable row level security;
alter table public.competition_automation_rules enable row level security;
alter table public.sponsor_campaign_report_snapshots enable row level security;

drop policy if exists notification_preferences_self on public.notification_preferences;
create policy notification_preferences_self on public.notification_preferences for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
drop policy if exists app_notifications_self on public.app_notifications;
create policy app_notifications_self on public.app_notifications for select to authenticated using (user_id=auth.uid());
drop policy if exists app_notifications_mark_read on public.app_notifications;
create policy app_notifications_mark_read on public.app_notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
drop policy if exists user_sessions_self on public.user_sessions;
create policy user_sessions_self on public.user_sessions for select to authenticated using (user_id=auth.uid());
drop policy if exists fan_referrals_self on public.fan_referrals;
create policy fan_referrals_self on public.fan_referrals for select to authenticated using (referrer_user_id=auth.uid() or referred_user_id=auth.uid());
drop policy if exists competition_automation_owner on public.competition_automation_rules;
create policy competition_automation_owner on public.competition_automation_rules for all to authenticated using (created_by=auth.uid()) with check (created_by=auth.uid());
drop policy if exists sponsor_report_owner on public.sponsor_campaign_report_snapshots;
create policy sponsor_report_owner on public.sponsor_campaign_report_snapshots for select to authenticated using (generated_by=auth.uid());

create or replace view public.fan_xp_leaderboard_v51 with (security_invoker=true) as
select user_id, sum(points)::bigint as xp, count(*)::bigint as actions
from public.fan_xp_ledger group by user_id order by xp desc;

create or replace view public.club_supporter_leaderboard_v51 with (security_invoker=true) as
select club_id, sum(points)::bigint as xp, count(distinct user_id)::bigint as supporters, count(*)::bigint as actions
from public.fan_xp_ledger where club_id is not null group by club_id order by xp desc;

grant select on public.fan_xp_leaderboard_v51 to authenticated;
grant select on public.club_supporter_leaderboard_v51 to authenticated;
