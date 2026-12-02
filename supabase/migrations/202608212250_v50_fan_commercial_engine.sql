create table if not exists public.fan_commercial_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sponsor_name text,
  sponsor_logo_url text,
  tournament_id text,
  competition_id text,
  club_id text,
  country_code text,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  starts_at timestamptz,
  ends_at timestamptz,
  budget_minor bigint not null default 0,
  reward_budget_points integer not null default 0,
  objective text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fan_missions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.fan_commercial_campaigns(id) on delete cascade,
  title text not null,
  description text,
  mission_type text not null check (mission_type in ('watch','share','react','create','challenge','prediction','poll','checkin','referral','quiz','follow','custom')),
  points integer not null default 10 check (points between 0 and 100000),
  tournament_id text,
  club_id text,
  match_id text,
  target_url text,
  verification_mode text not null default 'instant' check (verification_mode in ('instant','manual','qr','system')),
  verification_code text,
  max_completions integer,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fan_mission_completions (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.fan_missions(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'completed' check (status in ('pending','completed','rejected')),
  points_awarded integer not null default 0,
  evidence_url text,
  metadata jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  unique (mission_id, user_id)
);

create table if not exists public.fan_xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  source_type text not null,
  source_id text,
  points integer not null,
  club_id text,
  tournament_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, source_type, source_id)
);

create table if not exists public.fan_reward_catalog (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  reward_type text not null default 'perk',
  sponsor_name text,
  sponsor_logo_url text,
  image_url text,
  points_cost integer not null check (points_cost >= 0),
  stock integer,
  country_code text,
  club_id text,
  tournament_id text,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  fulfillment_instructions text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fan_reward_claims (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid not null references public.fan_reward_catalog(id),
  user_id uuid not null,
  points_spent integer not null,
  status text not null default 'pending' check (status in ('pending','approved','fulfilled','rejected','cancelled')),
  claim_code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fan_missions_active_idx on public.fan_missions(status, starts_at, ends_at);
create index if not exists fan_mission_completions_user_idx on public.fan_mission_completions(user_id, completed_at desc);
create index if not exists fan_xp_ledger_user_idx on public.fan_xp_ledger(user_id, created_at desc);
create index if not exists fan_xp_ledger_club_idx on public.fan_xp_ledger(club_id, created_at desc) where club_id is not null;
create index if not exists fan_xp_ledger_tournament_idx on public.fan_xp_ledger(tournament_id, created_at desc) where tournament_id is not null;
create index if not exists fan_reward_catalog_active_idx on public.fan_reward_catalog(status, points_cost);

alter table public.fan_commercial_campaigns enable row level security;
alter table public.fan_missions enable row level security;
alter table public.fan_mission_completions enable row level security;
alter table public.fan_xp_ledger enable row level security;
alter table public.fan_reward_catalog enable row level security;
alter table public.fan_reward_claims enable row level security;

drop policy if exists fan_campaigns_public_read on public.fan_commercial_campaigns;
create policy fan_campaigns_public_read on public.fan_commercial_campaigns for select using (status='active' or (select private.current_user_is_admin()));
drop policy if exists fan_campaigns_admin_write on public.fan_commercial_campaigns;
create policy fan_campaigns_admin_write on public.fan_commercial_campaigns for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));

drop policy if exists fan_missions_public_read on public.fan_missions;
create policy fan_missions_public_read on public.fan_missions for select using (status='active' or (select private.current_user_is_admin()));
drop policy if exists fan_missions_admin_write on public.fan_missions;
create policy fan_missions_admin_write on public.fan_missions for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));

drop policy if exists fan_mission_completions_own_read on public.fan_mission_completions;
create policy fan_mission_completions_own_read on public.fan_mission_completions for select to authenticated using (user_id=auth.uid() or (select private.current_user_is_admin()));

drop policy if exists fan_xp_ledger_own_read on public.fan_xp_ledger;
create policy fan_xp_ledger_own_read on public.fan_xp_ledger for select to authenticated using (user_id=auth.uid() or (select private.current_user_is_admin()));

drop policy if exists fan_rewards_public_read on public.fan_reward_catalog;
create policy fan_rewards_public_read on public.fan_reward_catalog for select using (status='active' or (select private.current_user_is_admin()));
drop policy if exists fan_rewards_admin_write on public.fan_reward_catalog;
create policy fan_rewards_admin_write on public.fan_reward_catalog for all to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));

drop policy if exists fan_reward_claims_own_read on public.fan_reward_claims;
create policy fan_reward_claims_own_read on public.fan_reward_claims for select to authenticated using (user_id=auth.uid() or (select private.current_user_is_admin()));

create or replace view public.fan_xp_totals as
select user_id, coalesce(sum(points),0)::bigint as total_xp,
       count(*)::bigint as activity_count,
       max(created_at) as last_activity_at
from public.fan_xp_ledger group by user_id;

create or replace view public.club_fan_xp_totals as
select club_id, coalesce(sum(points),0)::bigint as total_xp,
       count(distinct user_id)::bigint as active_fans,
       count(*)::bigint as activities
from public.fan_xp_ledger where club_id is not null group by club_id;

grant select on public.fan_xp_totals, public.club_fan_xp_totals to anon, authenticated;
