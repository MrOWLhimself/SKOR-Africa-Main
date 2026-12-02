-- SKOR Africa V72.9: Competition Progression + Club Pro Commercialisation

-- 1. Stage lifecycle metadata
alter table public.competition_stages
  add column if not exists is_frozen boolean not null default false,
  add column if not exists frozen_at timestamptz,
  add column if not exists is_current boolean not null default false,
  add column if not exists carry_points_mode text not null default 'none',
  add column if not exists carry_points_rules jsonb not null default '{}'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='competition_stages_carry_points_mode_check') then
    alter table public.competition_stages add constraint competition_stages_carry_points_mode_check check (carry_points_mode in ('none','all','custom'));
  end if;
end $$;

create unique index if not exists competition_stages_one_current_per_tournament_idx
  on public.competition_stages(tournament_id) where is_current = true and tournament_id is not null;

-- Multi-stage standings must permit the same team to have a separate table per stage.
drop index if exists public.standings_unique_tournament_team;

create table if not exists public.competition_standings_snapshots (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  competition_id text,
  season_id text,
  stage_id text not null references public.competition_stages(id) on delete cascade,
  team_id text not null references public.teams(id) on delete cascade,
  club_id text references public.clubs(id) on delete set null,
  snapshot jsonb not null,
  frozen_at timestamptz not null default now(),
  source text not null default 'stage_freeze',
  created_at timestamptz not null default now(),
  unique(stage_id, team_id)
);

create table if not exists public.competition_stage_qualifiers (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  competition_id text,
  season_id text,
  source_stage_id text not null references public.competition_stages(id) on delete cascade,
  target_stage_id text not null references public.competition_stages(id) on delete cascade,
  team_id text not null references public.teams(id) on delete cascade,
  club_id text references public.clubs(id) on delete set null,
  qualification_status text not null default 'qualified',
  qualification_rank integer,
  qualification_reason text,
  source_points numeric,
  carried_points numeric not null default 0,
  group_name text,
  source_reference text,
  source_payload jsonb not null default '{}'::jsonb,
  qualified_at timestamptz not null default now(),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tournament_id, source_stage_id, target_stage_id, team_id),
  check (qualification_status in ('qualified','reserve','withdrawn','disqualified'))
);

create table if not exists public.competition_team_progression (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null references public.tournaments(id) on delete cascade,
  competition_id text,
  season_id text,
  team_id text not null references public.teams(id) on delete cascade,
  club_id text references public.clubs(id) on delete set null,
  stage_id text not null references public.competition_stages(id) on delete cascade,
  stage_status text not null default 'registered',
  group_name text,
  source_qualifier_id uuid references public.competition_stage_qualifiers(id) on delete set null,
  entered_at timestamptz not null default now(),
  exited_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tournament_id, team_id, stage_id),
  check (stage_status in ('registered','qualified','active','eliminated','withdrawn','champion'))
);

create index if not exists competition_qualifiers_target_stage_idx on public.competition_stage_qualifiers(target_stage_id, group_name);
create index if not exists competition_progression_stage_idx on public.competition_team_progression(tournament_id, stage_id, stage_status);

alter table public.competition_standings_snapshots enable row level security;
alter table public.competition_stage_qualifiers enable row level security;
alter table public.competition_team_progression enable row level security;

drop policy if exists "Public can read standings snapshots" on public.competition_standings_snapshots;
create policy "Public can read standings snapshots" on public.competition_standings_snapshots for select to anon, authenticated using (true);
drop policy if exists "Public can read stage qualifiers" on public.competition_stage_qualifiers;
create policy "Public can read stage qualifiers" on public.competition_stage_qualifiers for select to anon, authenticated using (true);
drop policy if exists "Public can read team progression" on public.competition_team_progression;
create policy "Public can read team progression" on public.competition_team_progression for select to anon, authenticated using (true);

grant select on public.competition_standings_snapshots, public.competition_stage_qualifiers, public.competition_team_progression to anon, authenticated;

-- 2. Convert 1xCup into Area -> Qualified -> Group -> Knockout without destroying history.
update public.competition_stages
set name='Area Stage', slug='area-stage', stage_type='area', order_index=1,
    is_active=false, status='Completed', is_current=false, is_frozen=false, updated_at=now()
where id='1xcup-2026-qualifying' and tournament_id='1xcup-2026-tournament';

insert into public.competition_stages(id,competition_id,season_id,tournament_id,name,slug,stage_type,format,order_index,is_active,status,is_current,carry_points_mode,carry_points_rules,created_at,updated_at)
select '1xcup-2026-qualified','1xcup-competition','1xcup-2026','1xcup-2026-tournament','Qualified Teams','qualified-teams','qualification','qualified_list',2,true,'Active',true,'none','{}'::jsonb,now(),now()
where not exists (select 1 from public.competition_stages where id='1xcup-2026-qualified');

update public.competition_stages set order_index=3,is_current=false,is_active=false,status=case when status='Active' then 'Upcoming' else coalesce(status,'Upcoming') end,updated_at=now() where id='1xcup-2026-group';
update public.competition_stages set order_index=4,is_current=false,is_active=false,status=case when status='Active' then 'Upcoming' else coalesce(status,'Upcoming') end,updated_at=now() where id='1xcup-2026-knockout';

-- Attach the existing 100-team table and historical qualifying matches to Area Stage.
update public.standings
set stage_id='1xcup-2026-qualifying', stage_type='area'
where tournament_id='1xcup-2026-tournament' and stage_id is null;

update public.matches
set stage_id='1xcup-2026-qualifying', stage_type='area', stage='Area Stage'
where tournament_id='1xcup-2026-tournament'
  and (stage_id is null or stage_id='1xcup-2026-qualifying')
  and lower(coalesce(stage,'')) in ('qualifying','area stage','area');

-- Verified official Group fixtures get a Group stage identity, but no table is fabricated before group allocations/results exist.
update public.matches
set stage_id='1xcup-2026-group', stage_type='group', stage='Group Stage'
where tournament_id='1xcup-2026-tournament' and lower(coalesce(stage,''))='group';

insert into public.competition_standings_snapshots(tournament_id,competition_id,season_id,stage_id,team_id,club_id,snapshot,source)
select s.tournament_id,s.competition_id,s.season_id,'1xcup-2026-qualifying',s.team_id,t.club_id,to_jsonb(s),'v72.9_area_stage_freeze'
from public.standings s
left join public.teams t on t.id=s.team_id
where s.tournament_id='1xcup-2026-tournament' and s.stage_id='1xcup-2026-qualifying'
on conflict(stage_id,team_id) do update set snapshot=excluded.snapshot,frozen_at=now(),source=excluded.source;

insert into public.competition_team_progression(tournament_id,competition_id,season_id,team_id,club_id,stage_id,stage_status,entered_at,exited_at,metadata)
select s.tournament_id,s.competition_id,s.season_id,s.team_id,t.club_id,'1xcup-2026-qualifying','active',coalesce(min(m.match_date)::timestamptz,now()),now(),jsonb_build_object('source','v72.9_area_stage_history')
from public.standings s
left join public.teams t on t.id=s.team_id
left join public.matches m on m.tournament_id=s.tournament_id and m.stage_id='1xcup-2026-qualifying' and (m.home_team_id=s.team_id or m.away_team_id=s.team_id)
where s.tournament_id='1xcup-2026-tournament' and s.stage_id='1xcup-2026-qualifying'
group by s.tournament_id,s.competition_id,s.season_id,s.team_id,t.club_id
on conflict(tournament_id,team_id,stage_id) do nothing;

-- Any club proven to be in an official Group-stage fixture is safely recorded as qualified.
insert into public.competition_stage_qualifiers(tournament_id,competition_id,season_id,source_stage_id,target_stage_id,team_id,club_id,qualification_status,qualification_reason,source_reference,source_payload,confirmed_at)
select distinct '1xcup-2026-tournament','1xcup-competition','1xcup-2026','1xcup-2026-qualifying','1xcup-2026-group',x.team_id,t.club_id,'qualified','Verified by official Group Stage fixture','1xcup_public_group_fixture',jsonb_build_object('evidence','group_fixture'),now()
from (
  select home_team_id team_id from public.matches where tournament_id='1xcup-2026-tournament' and stage_id='1xcup-2026-group'
  union
  select away_team_id from public.matches where tournament_id='1xcup-2026-tournament' and stage_id='1xcup-2026-group'
) x
join public.teams t on t.id=x.team_id
where x.team_id is not null
on conflict(tournament_id,source_stage_id,target_stage_id,team_id) do update set qualification_status='qualified',qualification_reason=excluded.qualification_reason,source_reference=excluded.source_reference,confirmed_at=now(),updated_at=now();

insert into public.competition_team_progression(tournament_id,competition_id,season_id,team_id,club_id,stage_id,stage_status,source_qualifier_id,metadata)
select q.tournament_id,q.competition_id,q.season_id,q.team_id,q.club_id,'1xcup-2026-qualified','qualified',q.id,jsonb_build_object('target_stage_id',q.target_stage_id)
from public.competition_stage_qualifiers q
where q.tournament_id='1xcup-2026-tournament' and q.qualification_status='qualified'
on conflict(tournament_id,team_id,stage_id) do update set stage_status='qualified',source_qualifier_id=excluded.source_qualifier_id,updated_at=now();

update public.competition_stages set is_frozen=true,frozen_at=coalesce(frozen_at,now()),updated_at=now() where id='1xcup-2026-qualifying';

-- Stage-safe standings rebuild. Legacy tournaments keep the old behavior; staged tournaments rebuild only their current table.
create or replace function public.recalculate_tournament_standings_db(p_tournament_id text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_win integer:=3; v_draw integer:=1; v_loss integer:=0;
  v_stage_id text; v_stage_type text; v_competition_id text; v_season_id text;
begin
  select coalesce(victory_points,3),coalesce(draw_points,1),coalesce(defeat_points,0),competition_id,season_id
  into v_win,v_draw,v_loss,v_competition_id,v_season_id
  from public.tournaments where id=p_tournament_id;

  select id,lower(coalesce(stage_type,'')) into v_stage_id,v_stage_type
  from public.competition_stages
  where tournament_id=p_tournament_id and is_current=true and is_frozen=false
  order by order_index limit 1;

  -- Transitional qualified-team stages are lists, not league tables.
  if v_stage_id is not null and v_stage_type in ('qualification','qualified','qualified_list','knockout') then
    return;
  end if;

  if v_stage_id is null then
    update public.standings set played=0,won=0,drawn=0,lost=0,goals_for=0,goals_against=0,goal_difference=0,points=0,updated_at=now() where tournament_id=p_tournament_id and stage_id is null;
    with completed as (
      select * from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,'')) in ('completed','ended','finished','full time','full-time','ft','closed') and lower(coalesce(stage,'')) not in ('knockout','round of 16','quarterfinal','quarterfinals','semi-final','semifinal','semifinals','final')
    ), rows as (
      select home_team_id team_id,count(*) played,sum((home_score>away_score)::int) won,sum((home_score=away_score)::int) drawn,sum((home_score<away_score)::int) lost,sum(coalesce(home_score,0)) gf,sum(coalesce(away_score,0)) ga from completed group by home_team_id
      union all
      select away_team_id,count(*),sum((away_score>home_score)::int),sum((away_score=home_score)::int),sum((away_score<home_score)::int),sum(coalesce(away_score,0)),sum(coalesce(home_score,0)) from completed group by away_team_id
    ), agg as (select team_id,sum(played)::int played,sum(won)::int won,sum(drawn)::int drawn,sum(lost)::int lost,sum(gf)::int gf,sum(ga)::int ga from rows where team_id is not null group by team_id)
    update public.standings s set played=a.played,won=a.won,drawn=a.drawn,lost=a.lost,goals_for=a.gf,goals_against=a.ga,goal_difference=a.gf-a.ga,points=a.won*v_win+a.drawn*v_draw+a.lost*v_loss,updated_at=now() from agg a where s.tournament_id=p_tournament_id and s.stage_id is null and s.team_id=a.team_id;
    return;
  end if;

  -- Seed only teams that actually appear in this stage's official fixtures.
  insert into public.standings(tournament_id,season_id,competition_id,team_id,team_name,stage_id,stage_type,group_name,played,won,drawn,lost,goals_for,goals_against,goal_difference,points)
  select distinct p_tournament_id,v_season_id,v_competition_id,x.team_id,t.name,v_stage_id,v_stage_type,x.group_name,0,0,0,0,0,0,0,0
  from (
    select home_team_id team_id,group_name from public.matches where tournament_id=p_tournament_id and stage_id=v_stage_id
    union
    select away_team_id,group_name from public.matches where tournament_id=p_tournament_id and stage_id=v_stage_id
  ) x join public.teams t on t.id=x.team_id
  where x.team_id is not null
  on conflict (tournament_id,stage_id,team_id) where tournament_id is not null and stage_id is not null
  do update set team_name=excluded.team_name,stage_type=excluded.stage_type,group_name=coalesce(excluded.group_name,public.standings.group_name),updated_at=now();

  update public.standings set played=0,won=0,drawn=0,lost=0,goals_for=0,goals_against=0,goal_difference=0,points=coalesce(points_adjustment,0),updated_at=now() where tournament_id=p_tournament_id and stage_id=v_stage_id;

  with completed as (
    select * from public.matches where tournament_id=p_tournament_id and stage_id=v_stage_id and lower(coalesce(status,'')) in ('completed','ended','finished','full time','full-time','ft','closed')
  ), rows as (
    select home_team_id team_id,count(*) played,sum((home_score>away_score)::int) won,sum((home_score=away_score)::int) drawn,sum((home_score<away_score)::int) lost,sum(coalesce(home_score,0)) gf,sum(coalesce(away_score,0)) ga from completed group by home_team_id
    union all
    select away_team_id,count(*),sum((away_score>home_score)::int),sum((away_score=home_score)::int),sum((away_score<home_score)::int),sum(coalesce(away_score,0)),sum(coalesce(home_score,0)) from completed group by away_team_id
  ), agg as (select team_id,sum(played)::int played,sum(won)::int won,sum(drawn)::int drawn,sum(lost)::int lost,sum(gf)::int gf,sum(ga)::int ga from rows where team_id is not null group by team_id)
  update public.standings s set played=a.played,won=a.won,drawn=a.drawn,lost=a.lost,goals_for=a.gf,goals_against=a.ga,goal_difference=a.gf-a.ga,points=a.won*v_win+a.drawn*v_draw+a.lost*v_loss+coalesce(s.points_adjustment,0),updated_at=now() from agg a where s.tournament_id=p_tournament_id and s.stage_id=v_stage_id and s.team_id=a.team_id;

  with ranked as (
    select id,row_number() over(partition by coalesce(group_name,'') order by points desc,goal_difference desc,goals_for desc,team_name asc)::int rp
    from public.standings where tournament_id=p_tournament_id and stage_id=v_stage_id
  ) update public.standings s set rank_position=r.rp from ranked r where s.id=r.id;
end $$;

revoke all on function public.recalculate_tournament_standings_db(text) from public, anon, authenticated;
grant execute on function public.recalculate_tournament_standings_db(text) to service_role;

-- 3. Canonical club identity registry and VOE merge.
create table if not exists public.club_identity_aliases (
  id uuid primary key default gen_random_uuid(),
  canonical_club_id text not null references public.clubs(id) on delete cascade,
  alias_name text,
  alias_slug text,
  source_system text,
  source_external_id text,
  created_at timestamptz not null default now(),
  unique(source_system, source_external_id)
);
create index if not exists club_identity_alias_name_idx on public.club_identity_aliases(lower(alias_name)) where alias_name is not null;
create index if not exists club_identity_alias_slug_idx on public.club_identity_aliases(lower(alias_slug)) where alias_slug is not null;
alter table public.club_identity_aliases enable row level security;
drop policy if exists "Public can read club aliases" on public.club_identity_aliases;
create policy "Public can read club aliases" on public.club_identity_aliases for select to anon, authenticated using (true);
grant select on public.club_identity_aliases to anon, authenticated;

insert into public.club_identity_aliases(canonical_club_id,alias_name,alias_slug,source_system,source_external_id)
select 'nfac-club-3d8b8041','VOE FA','voe-fa','skor_legacy','nfac-club-3d8b8041'
where exists(select 1 from public.clubs where id='nfac-club-3d8b8041')
on conflict(source_system,source_external_id) do update set canonical_club_id=excluded.canonical_club_id,alias_name=excluded.alias_name,alias_slug=excluded.alias_slug;
insert into public.club_identity_aliases(canonical_club_id,alias_name,alias_slug,source_system,source_external_id)
select 'nfac-club-3d8b8041','VOE Football Academy','voe','skor_legacy','tcc-club-voe'
where exists(select 1 from public.clubs where id='tcc-club-voe')
on conflict(source_system,source_external_id) do update set canonical_club_id=excluded.canonical_club_id,alias_name=excluded.alias_name,alias_slug=excluded.alias_slug;

update public.teams set club_id='nfac-club-3d8b8041' where club_id='tcc-club-voe';
update public.communication_events set club_id='nfac-club-3d8b8041' where club_id='tcc-club-voe';
-- Entitlements are consolidated under the canonical club. Paid state wins; otherwise V72.9 Basic applies below.
delete from public.club_entitlements where club_id='tcc-club-voe';
update public.clubs set name='VOE Football Academy',slug='voe-fa',updated_at=now() where id='nfac-club-3d8b8041';
update public.teams set name='VOE Football Academy' where club_id='nfac-club-3d8b8041' and lower(name) in ('voe fa','voe football academy');
delete from public.clubs where id='tcc-club-voe';

-- 4. Dedicated Club subscription catalog, separate from organizer subscription plans.
create table if not exists public.club_subscription_plans (
  code text primary key,
  name text not null,
  monthly_price_minor bigint,
  currency text not null default 'NGN',
  checkout_enabled boolean not null default true,
  features jsonb not null default '[]'::jsonb,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.club_subscription_plans(code,name,monthly_price_minor,currency,checkout_enabled,features,display_order,is_active) values
('club_basic','Club Basic',0,'NGN',false,'["squad_management","competition_participation"]'::jsonb,1,true),
('club_pro','Club Pro',7500000,'NGN',true,'["squad_management","competition_participation","external_records","analysis","newsroom","growth"]'::jsonb,2,true),
('club_pro_plus','Club Pro Plus',11000000,'NGN',true,'["squad_management","competition_participation","external_records","analysis","newsroom","growth","player_development","advanced_analytics"]'::jsonb,3,true),
('club_enterprise','Enterprise Club',null,'NGN',false,'["squad_management","competition_participation","external_records","analysis","newsroom","growth","player_development","advanced_analytics","enterprise_support"]'::jsonb,4,true)
on conflict(code) do update set name=excluded.name,monthly_price_minor=excluded.monthly_price_minor,currency=excluded.currency,checkout_enabled=excluded.checkout_enabled,features=excluded.features,display_order=excluded.display_order,is_active=excluded.is_active,updated_at=now();

alter table public.club_subscription_plans enable row level security;
drop policy if exists "Public can read active club plans" on public.club_subscription_plans;
create policy "Public can read active club plans" on public.club_subscription_plans for select to anon, authenticated using (is_active=true);
grant select on public.club_subscription_plans to anon, authenticated;

alter table public.club_entitlements drop constraint if exists club_entitlements_plan_key_check;
alter table public.club_entitlements add constraint club_entitlements_plan_key_check check (plan_key in ('competition','pro','business','enterprise','club_basic','club_pro','club_pro_plus','club_enterprise'));

-- No free Pro entitlement survives V72.9. Existing competition/free and trial rows become Basic.
update public.club_entitlements
set plan_key='club_basic',status='active',trial_ends_at=null,ends_at=null,features='{}'::jsonb,updated_at=now()
where plan_key in ('competition','pro') and (plan_key='competition' or status='trial');

insert into public.club_entitlements(club_id,plan_key,status,features,starts_at,created_at,updated_at)
select c.id,'club_basic','active','{}'::jsonb,now(),now(),now()
from public.clubs c
where not exists(select 1 from public.club_entitlements e where e.club_id=c.id);

create table if not exists public.club_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  payer_user_id uuid,
  payer_email text,
  plan_code text not null references public.club_subscription_plans(code),
  provider text not null default 'paystack',
  provider_reference text unique,
  provider_transaction_id text,
  amount_minor bigint not null,
  currency text not null default 'NGN',
  status text not null default 'pending',
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(status in ('pending','success','failed','abandoned','refunded','cancelled'))
);
create index if not exists club_subscription_payments_club_idx on public.club_subscription_payments(club_id,created_at desc);
alter table public.club_subscription_payments enable row level security;
drop policy if exists "Club payer can read own subscription payments" on public.club_subscription_payments;
create policy "Club payer can read own subscription payments" on public.club_subscription_payments for select to authenticated using (payer_user_id=auth.uid());
grant select on public.club_subscription_payments to authenticated;

create or replace function private.v729_plan_allows(p_club_id text,p_feature text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.club_entitlements e
    join public.club_subscription_plans p on p.code=e.plan_key and p.is_active=true
    where e.club_id=p_club_id
      and e.status='active'
      and (e.ends_at is null or e.ends_at>now())
      and (p.features ? p_feature)
  );
$$;

-- Preserve all existing callers but route them through the paid-plan entitlement engine.
create or replace function private.v727_plan_allows(p_club_id text,p_feature text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.v729_plan_allows(p_club_id,p_feature);
$$;

create or replace function public.get_club_entitlement_capabilities(p_club_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_plan text; v_status text; v_ends timestamptz; v_features jsonb;
begin
  if auth.uid() is null or not private.v727_has_club_access(p_club_id,null) then raise exception 'Club access denied'; end if;
  select e.plan_key,e.status,e.ends_at,p.features into v_plan,v_status,v_ends,v_features
  from public.club_entitlements e left join public.club_subscription_plans p on p.code=e.plan_key
  where e.club_id=p_club_id;
  return jsonb_build_object('plan_key',coalesce(v_plan,'club_basic'),'status',coalesce(v_status,'active'),'ends_at',v_ends,'features',coalesce(v_features,'[]'::jsonb),'is_paid',coalesce(v_plan,'club_basic') in ('club_pro','club_pro_plus','club_enterprise') and coalesce(v_status,'active')='active' and (v_ends is null or v_ends>now()));
end $$;
grant execute on function public.get_club_entitlement_capabilities(text) to authenticated;

create or replace function private.v729_activate_club_subscription(p_club_id text,p_plan_code text,p_reference text,p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_months integer:=1; v_start timestamptz; v_end timestamptz; v_existing_end timestamptz;
begin
  if p_plan_code not in ('club_pro','club_pro_plus') then raise exception 'Unsupported self-service club plan'; end if;
  select ends_at into v_existing_end from public.club_entitlements where club_id=p_club_id for update;
  v_start:=greatest(now(),coalesce(v_existing_end,now()));
  v_end:=v_start + interval '1 month';
  insert into public.club_entitlements(club_id,plan_key,status,features,starts_at,ends_at,trial_ends_at,created_at,updated_at)
  values(p_club_id,p_plan_code,'active','{}'::jsonb,now(),v_end,null,now(),now())
  on conflict(club_id) do update set plan_key=excluded.plan_key,status='active',features='{}'::jsonb,starts_at=case when public.club_entitlements.status='active' then public.club_entitlements.starts_at else now() end,ends_at=v_end,trial_ends_at=null,updated_at=now();
  update public.club_subscription_payments set period_start=v_start,period_end=v_end,updated_at=now() where provider_reference=p_reference and club_id=p_club_id;
  return jsonb_build_object('club_id',p_club_id,'plan_code',p_plan_code,'starts_at',v_start,'ends_at',v_end);
end $$;
revoke all on function private.v729_activate_club_subscription(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function private.v729_activate_club_subscription(text,text,text,timestamptz) to service_role;

-- 5. Expose capabilities in the club workspace response, keeping role checks separate from subscription checks.
create or replace function public.get_club_platform_overview(p_club_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_cap jsonb;
begin
  if auth.uid() is null or not private.v727_has_club_access(p_club_id,null) then raise exception 'Club access denied'; end if;
  select public.get_club_entitlement_capabilities(p_club_id) into v_cap;
  return jsonb_build_object(
    'entitlement',coalesce((select to_jsonb(e) from public.club_entitlements e where e.club_id=p_club_id),jsonb_build_object('plan_key','club_basic','status','active')),
    'capabilities',v_cap,
    'squads',coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.club_squads s where s.club_id=p_club_id),'[]'::jsonb),
    'external_competitions',case when private.v729_plan_allows(p_club_id,'external_records') then coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from public.club_external_competitions x where x.club_id=p_club_id),'[]'::jsonb) else '[]'::jsonb end,
    'external_matches',case when private.v729_plan_allows(p_club_id,'external_records') then coalesce((select jsonb_agg(to_jsonb(x) order by x.played_at desc) from public.club_external_matches x where x.club_id=p_club_id),'[]'::jsonb) else '[]'::jsonb end,
    'analyses',case when private.v729_plan_allows(p_club_id,'analysis') then coalesce((select jsonb_agg(to_jsonb(a) order by coalesce(a.match_date,a.created_at::date) desc) from public.club_match_analyses a where a.club_id=p_club_id),'[]'::jsonb) else '[]'::jsonb end,
    'player_reviews',case when private.v729_plan_allows(p_club_id,'analysis') then coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from public.club_player_development_reviews r where r.club_id=p_club_id),'[]'::jsonb) else '[]'::jsonb end,
    'news',case when private.v729_plan_allows(p_club_id,'newsroom') then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'slug',b.slug,'status',b.status,'submission_status',b.club_submission_status,'created_at',b.created_at)) from public.blog_posts b where b.club_id=p_club_id order by b.created_at desc),'[]'::jsonb) else '[]'::jsonb end,
    'growth',case when private.v729_plan_allows(p_club_id,'growth') then jsonb_build_object('followers',(select count(*) from public.club_followers f where f.club_id=p_club_id),'players',(select count(*) from public.club_squad_memberships m where m.club_id=p_club_id and m.status='active'),'matches',(select count(*) from public.club_external_matches m where m.club_id=p_club_id),'stories',(select count(*) from public.blog_posts b where b.club_id=p_club_id),'analyses',(select count(*) from public.club_match_analyses a where a.club_id=p_club_id)) else '{}'::jsonb end
  );
end $$;

-- Data API grants for new read-only catalog tables.
grant usage on schema public to anon,authenticated;
