create table if not exists public.player_eligibility_records (
  id uuid primary key default gen_random_uuid(),
  player_profile_id text not null references public.player_profiles(id) on delete cascade,
  competition_id text references public.competitions(id) on delete cascade,
  tournament_id text references public.tournaments(id) on delete cascade,
  eligibility_type text not null check (eligibility_type in ('identity','age','registration','medical','academic','transfer','other')),
  status text not null default 'pending' check (status in ('pending','verified','rejected','expired')),
  valid_from date,
  valid_until date,
  reference_number text,
  evidence_url text,
  notes text,
  is_public boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_scouting_reports (
  id uuid primary key default gen_random_uuid(),
  player_profile_id text not null references public.player_profiles(id) on delete cascade,
  scout_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  overall_rating numeric(3,1) not null check (overall_rating between 1 and 10),
  technical_rating numeric(3,1) check (technical_rating between 1 and 10),
  tactical_rating numeric(3,1) check (tactical_rating between 1 and 10),
  physical_rating numeric(3,1) check (physical_rating between 1 and 10),
  mentality_rating numeric(3,1) check (mentality_rating between 1 and 10),
  strengths text,
  development_areas text,
  role_fit text,
  recommendation text check (recommendation is null or recommendation in ('monitor','shortlist','trial','sign','not_recommended')),
  source_match_ids jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','submitted','verified','rejected')),
  visibility text not null default 'private' check (visibility in ('private','public')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_player_eligibility_profile on public.player_eligibility_records(player_profile_id,status);
create index if not exists idx_player_scouting_reports_profile on public.player_scouting_reports(player_profile_id,status);
create index if not exists idx_player_scouting_reports_scout on public.player_scouting_reports(scout_id,created_at desc);

alter table public.player_eligibility_records enable row level security;
alter table public.player_scouting_reports enable row level security;

create policy player_eligibility_public_safe_read on public.player_eligibility_records
for select to anon, authenticated using (is_public = true and status in ('verified','expired'));
create policy player_eligibility_owner_read on public.player_eligibility_records
for select to authenticated using (created_by = (select auth.uid()) or verified_by = (select auth.uid()));
create policy player_eligibility_owner_insert on public.player_eligibility_records
for insert to authenticated with check (created_by = (select auth.uid()));
create policy player_eligibility_owner_update on public.player_eligibility_records
for update to authenticated using (created_by = (select auth.uid()) or verified_by = (select auth.uid()))
with check (created_by = (select auth.uid()) or verified_by = (select auth.uid()));

create policy player_reports_public_verified_read on public.player_scouting_reports
for select to anon, authenticated using (visibility = 'public' and status = 'verified');
create policy player_reports_scout_read on public.player_scouting_reports
for select to authenticated using (scout_id = (select auth.uid()));
create policy player_reports_scout_insert on public.player_scouting_reports
for insert to authenticated with check (scout_id = (select auth.uid()));
create policy player_reports_scout_update on public.player_scouting_reports
for update to authenticated using (scout_id = (select auth.uid())) with check (scout_id = (select auth.uid()));
create policy player_reports_scout_delete on public.player_scouting_reports
for delete to authenticated using (scout_id = (select auth.uid()));

grant select on public.player_eligibility_records, public.player_scouting_reports to anon;
grant select, insert, update, delete on public.player_eligibility_records, public.player_scouting_reports to authenticated;

create or replace view public.player_verified_intelligence
with (security_invoker = true) as
select
  p.id as profile_id,
  p.public_slug,
  p.full_name,
  p.photo_url,
  p.current_team,
  p.primary_position,
  p.secondary_position,
  p.age,
  p.nationality,
  p.preferred_foot,
  p.verification_status,
  p.open_to_trials,
  p.open_to_transfer,
  count(distinct r.match_id)::integer as appearances,
  count(*) filter (where r.is_starter)::integer as starts,
  coalesce(sum(r.minutes_played),0)::integer as minutes,
  coalesce(sum(r.goals),0)::integer as goals,
  coalesce(sum(r.assists),0)::integer as assists,
  coalesce(sum(r.yellow_cards),0)::integer as yellow_cards,
  coalesce(sum(r.red_cards),0)::integer as red_cards,
  coalesce(sum(r.goalkeeper_saves),0)::integer as goalkeeper_saves,
  round(avg(pm.rating)::numeric,1) as performance_rating,
  count(distinct r.tournament_id)::integer as tournaments_played,
  round(avg(r.confidence)::numeric,0)::integer as evidence_confidence
from public.player_profiles p
join public.player_match_records r on r.profile_id = p.id
left join public.player_match_ratings pm on pm.match_id = r.match_id and pm.tournament_player_id = r.tournament_player_id
where p.is_public = true and r.appearance_confirmed = true and r.verification_status <> 'disputed'
group by p.id,p.public_slug,p.full_name,p.photo_url,p.current_team,p.primary_position,p.secondary_position,p.age,p.nationality,p.preferred_foot,p.verification_status,p.open_to_trials,p.open_to_transfer;

grant select on public.player_verified_intelligence to anon, authenticated;

insert into public.revenue_feature_config(feature_key,name,description,revenue_product,is_enabled,requires_subscription,allowed_plans,config)
values
 ('player_compare','Verified player comparison','Compare players using confirmed match records.','player_intelligence',true,true,'["pro","elite"]'::jsonb,'{}'::jsonb),
 ('scout_advanced_filters','Advanced scout discovery','Filter verified players by profile and performance.','player_intelligence',true,true,'["pro","elite"]'::jsonb,'{}'::jsonb),
 ('scouting_report_generate','Verified scouting reports','Create structured scouting assessments.','player_intelligence',true,true,'["pro","elite"]'::jsonb,'{}'::jsonb),
 ('eligibility_check','Player eligibility records','Record and verify player eligibility.','player_intelligence',true,true,'["pro","elite"]'::jsonb,'{}'::jsonb)
on conflict (feature_key) do update set name=excluded.name,description=excluded.description,revenue_product=excluded.revenue_product,is_enabled=excluded.is_enabled,requires_subscription=excluded.requires_subscription,allowed_plans=excluded.allowed_plans,updated_at=now();
