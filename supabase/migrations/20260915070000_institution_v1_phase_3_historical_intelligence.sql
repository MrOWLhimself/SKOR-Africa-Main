-- SKOR Institution V1, Phase 3 historical intelligence foundation.
-- Additive only. Verified results and the existing Sports Engines remain source systems.

create table public.institution_competition_recognition (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  competition_id text references public.competitions(id) on delete cascade,
  tournament_id text references public.tournaments(id) on delete cascade,
  game_id uuid references public.multi_sport_games(id) on delete cascade,
  recognition_level text not null check (recognition_level in ('independent','affiliated','sanctioned','official')),
  context_type text not null default 'internal' check (context_type in ('internal','external','other_verified')),
  record_eligible boolean not null default false,
  recognised_by_office_id uuid references public.institution_offices(id) on delete set null,
  recognised_by uuid references auth.users(id) on delete set null,
  recognised_at timestamptz,
  valid_from date,
  valid_until date,
  status text not null default 'active' check (status in ('draft','active','revoked','archived')),
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(competition_id,tournament_id,game_id)>=1),
  check (valid_until is null or valid_from is null or valid_until>=valid_from)
);
create unique index institution_recognition_competition_uq on public.institution_competition_recognition(institution_id,competition_id) where competition_id is not null and status='active';
create unique index institution_recognition_tournament_uq on public.institution_competition_recognition(institution_id,tournament_id) where tournament_id is not null and competition_id is null and status='active';
create unique index institution_recognition_game_uq on public.institution_competition_recognition(institution_id,game_id) where game_id is not null and status='active';

create table public.institution_record_policies (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  platform_sport_id uuid references public.platform_sports(id) on delete cascade,
  event_key text,
  scope_type text not null check (scope_type in ('institution','sug','faculty','department','external')),
  eligible_recognition_levels text[] not null default array['official','sanctioned'],
  allowed_context_types text[] not null default array['internal','external'],
  require_verified_result boolean not null default true,
  require_verified_officials boolean not null default false,
  allowed_measurement_methods text[] not null default '{}',
  external_representation_required boolean not null default false,
  status text not null default 'active' check (status in ('draft','active','archived')),
  policy_version text not null default 'institution-v1-phase3',
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index institution_record_policy_uq on public.institution_record_policies(institution_id,coalesce(platform_sport_id,'00000000-0000-0000-0000-000000000000'::uuid),coalesce(event_key,''),scope_type) where status='active';

create table public.sport_record_events (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.sport_records(id) on delete set null,
  institution_id uuid not null references public.institution_profiles(id) on delete restrict,
  platform_sport_id uuid not null references public.platform_sports(id) on delete restrict,
  scope_type text not null check (scope_type in ('institution','sug','faculty','department','external')),
  scope_id text not null,
  event_key text not null,
  record_category text not null default 'open',
  holder_type text not null check (holder_type in ('person','organization')),
  holder_sport_person_id uuid references public.sport_people(id) on delete restrict,
  holder_sport_organization_id uuid references public.sport_organizations(id) on delete restrict,
  performance_value numeric not null,
  performance_unit text not null,
  better_direction text not null check (better_direction in ('higher','lower','exact')),
  competition_id text references public.competitions(id) on delete set null,
  tournament_id text references public.tournaments(id) on delete set null,
  game_id uuid references public.multi_sport_games(id) on delete set null,
  match_id text,
  performance_source_type text not null,
  performance_source_id text not null,
  academic_session_id uuid references public.academic_sessions(id) on delete set null,
  faculty_unit_id uuid references public.institution_units(id) on delete set null,
  department_unit_id uuid references public.institution_units(id) on delete set null,
  representation_context text not null default 'internal' check (representation_context in ('internal','external','other_verified')),
  established_at timestamptz not null,
  ended_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  supersedes_event_id uuid references public.sport_record_events(id) on delete restrict,
  superseded_by_event_id uuid references public.sport_record_events(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','current','superseded','invalidated','rejected')),
  evidence jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  calculation_version text not null default 'institution-v1-phase3',
  last_recalculated_at timestamptz,
  created_at timestamptz not null default now(),
  check ((holder_type='person' and holder_sport_person_id is not null and holder_sport_organization_id is null) or (holder_type='organization' and holder_sport_organization_id is not null and holder_sport_person_id is null)),
  check (ended_at is null or ended_at>=established_at),
  unique (institution_id,scope_type,scope_id,platform_sport_id,event_key,record_category,performance_source_type,performance_source_id)
);
create unique index sport_record_events_one_current on public.sport_record_events(institution_id,scope_type,scope_id,platform_sport_id,event_key,record_category) where status='current';
create index sport_record_events_public_lookup on public.sport_record_events(institution_id,scope_type,platform_sport_id,event_key,status,established_at desc);
create index sport_record_events_person_lookup on public.sport_record_events(holder_sport_person_id,established_at desc) where holder_sport_person_id is not null;

create table public.institution_external_representations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  sport_organization_id uuid not null references public.sport_organizations(id) on delete restrict,
  competition_id text references public.competitions(id) on delete set null,
  tournament_id text references public.tournaments(id) on delete set null,
  game_id uuid references public.multi_sport_games(id) on delete set null,
  game_institution_id uuid references public.game_institutions(id) on delete set null,
  academic_session_id uuid references public.academic_sessions(id) on delete set null,
  competition_name text not null,
  edition_name text,
  edition_year integer,
  status text not null default 'confirmed' check (status in ('planned','active','completed','confirmed','archived')),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','archived')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  source_type text not null,
  source_id text not null,
  public_path text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id,source_type,source_id)
);
create index institution_external_rep_timeline_idx on public.institution_external_representations(institution_id,edition_year desc,created_at desc);

create table public.institution_identity_reconciliations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  source_system text not null,
  source_entity_type text not null,
  source_entity_id text not null,
  candidate_sport_person_id uuid references public.sport_people(id) on delete set null,
  candidate_sport_organization_id uuid references public.sport_organizations(id) on delete set null,
  resolution_status text not null check (resolution_status in ('resolved','possible_match','unresolved','conflict')),
  confidence numeric(5,4),
  match_signals jsonb not null default '{}'::jsonb,
  resolution_notes text,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id,source_system,source_entity_type,source_entity_id)
);
create index institution_identity_reconciliation_queue_idx on public.institution_identity_reconciliations(institution_id,resolution_status,created_at desc);

create table public.sport_history_coverage (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  platform_sport_id uuid references public.platform_sports(id) on delete cascade,
  competition_id text references public.competitions(id) on delete cascade,
  tournament_id text references public.tournaments(id) on delete cascade,
  game_id uuid references public.multi_sport_games(id) on delete cascade,
  dataset_key text not null,
  coverage_starts_on date not null,
  coverage_ends_on date,
  completeness text not null default 'partial' check (completeness in ('partial','structured','complete')),
  public_wording text not null,
  source_system text not null,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id,dataset_key)
);

create table public.sport_h2h_summaries (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institution_profiles(id) on delete cascade,
  platform_sport_id uuid not null references public.platform_sports(id) on delete cascade,
  entity_type text not null check (entity_type in ('department','faculty','institution','team','athlete')),
  entity_a_id text not null,
  entity_b_id text not null,
  scope_type text not null default 'institution',
  scope_id text,
  meetings integer not null default 0,
  entity_a_wins integer not null default 0,
  draws integer not null default 0,
  entity_b_wins integer not null default 0,
  entity_a_score numeric not null default 0,
  entity_b_score numeric not null default 0,
  metric_unit text not null default 'goals',
  biggest_result jsonb,
  last_meeting jsonb,
  last_five jsonb not null default '[]'::jsonb,
  sport_metrics jsonb not null default '{}'::jsonb,
  source_match_ids text[] not null default '{}',
  calculation_version text not null default 'institution-v1-phase3',
  last_recalculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (entity_a_id<entity_b_id),
  unique (platform_sport_id,entity_type,entity_a_id,entity_b_id,scope_type,scope_id)
);
create index sport_h2h_entity_a_idx on public.sport_h2h_summaries(platform_sport_id,entity_type,entity_a_id,last_recalculated_at desc);
create index sport_h2h_entity_b_idx on public.sport_h2h_summaries(platform_sport_id,entity_type,entity_b_id,last_recalculated_at desc);

create table public.sport_milestone_rules (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institution_profiles(id) on delete cascade,
  platform_sport_id uuid not null references public.platform_sports(id) on delete cascade,
  rule_key text not null,
  subject_type text not null check (subject_type in ('person','organization')),
  metric_key text not null,
  operator text not null check (operator in ('eq','gte','lte','streak','first')),
  threshold numeric,
  scope_type text not null,
  title_template text not null,
  archive_title_template text not null,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id,platform_sport_id,rule_key,scope_type)
);

create table public.sport_historical_recalculation_runs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution_profiles(id) on delete cascade,
  source_type text not null,
  source_id text not null,
  reason text not null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','cancelled')),
  affected_domains text[] not null default array['statistics','h2h','records','milestones','medals','honours','report'],
  result jsonb not null default '{}'::jsonb,
  requested_by uuid references auth.users(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function private.prevent_verified_record_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.verified_at is not null and current_setting('skor.record_recalculation',true) is distinct from 'on' then
    raise exception 'Verified record events are immutable. Use the controlled recalculation workflow.';
  end if;
  return new;
end $$;
create trigger sport_record_events_immutable before update or delete on public.sport_record_events for each row execute function private.prevent_verified_record_event_mutation();

create or replace function public.evaluate_institution_record(
 p_institution_id uuid,p_platform_sport_id uuid,p_scope_type text,p_scope_id text,p_event_key text,p_record_category text,
 p_holder_type text,p_holder_id uuid,p_performance_value numeric,p_performance_unit text,p_better_direction text,
 p_source_type text,p_source_id text,p_established_at timestamptz,p_competition_id text default null,p_tournament_id text default null,
 p_game_id uuid default null,p_match_id text default null,p_academic_session_id uuid default null,p_faculty_unit_id uuid default null,
 p_department_unit_id uuid default null,p_representation_context text default 'internal',p_evidence jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare existing public.sport_record_events; new_event uuid; record_uuid uuid; eligible boolean:=false; better boolean:=false; recognition text;
begin
 if not public.has_institution_permission(p_institution_id,'record.verify') and not public.has_institution_permission(p_institution_id,'history.manage') then raise exception 'Record verification permission required'; end if;
 perform set_config('skor.record_recalculation','on',true);
 if p_scope_type not in ('institution','sug','faculty','department','external') or p_better_direction not in ('higher','lower','exact') then raise exception 'Invalid record scope or direction'; end if;
 select r.recognition_level into recognition from public.institution_competition_recognition r
 where r.institution_id=p_institution_id and r.status='active' and r.record_eligible
   and ((p_competition_id is not null and r.competition_id=p_competition_id) or (p_tournament_id is not null and r.tournament_id=p_tournament_id) or (p_game_id is not null and r.game_id=p_game_id))
 order by r.recognised_at desc nulls last limit 1;
 select exists(select 1 from public.institution_record_policies p where p.institution_id=p_institution_id and p.status='active' and p.scope_type=p_scope_type
   and (p.platform_sport_id is null or p.platform_sport_id=p_platform_sport_id) and (p.event_key is null or p.event_key=p_event_key)
   and recognition=any(p.eligible_recognition_levels) and p_representation_context=any(p.allowed_context_types)) into eligible;
 if not eligible then return jsonb_build_object('accepted',false,'reason','performance_not_eligible_for_scope'); end if;
 select * into existing from public.sport_record_events where institution_id=p_institution_id and platform_sport_id=p_platform_sport_id and scope_type=p_scope_type and scope_id=p_scope_id and event_key=p_event_key and record_category=coalesce(p_record_category,'open') and status='current' for update;
 better:=existing.id is null or (p_better_direction='lower' and p_performance_value<existing.performance_value) or (p_better_direction='higher' and p_performance_value>existing.performance_value) or (p_better_direction='exact' and p_performance_value=existing.performance_value);
 if not better then return jsonb_build_object('accepted',true,'record_broken',false,'current_event_id',existing.id); end if;
 if existing.id is not null then
   update public.sport_record_events set status='superseded',ended_at=p_established_at,last_recalculated_at=now() where id=existing.id;
 end if;
 insert into public.sport_record_events(institution_id,platform_sport_id,scope_type,scope_id,event_key,record_category,holder_type,holder_sport_person_id,holder_sport_organization_id,performance_value,performance_unit,better_direction,competition_id,tournament_id,game_id,match_id,performance_source_type,performance_source_id,academic_session_id,faculty_unit_id,department_unit_id,representation_context,established_at,verified_at,verified_by,supersedes_event_id,status,evidence,last_recalculated_at)
 values(p_institution_id,p_platform_sport_id,p_scope_type,p_scope_id,p_event_key,coalesce(p_record_category,'open'),p_holder_type,case when p_holder_type='person' then p_holder_id end,case when p_holder_type='organization' then p_holder_id end,p_performance_value,p_performance_unit,p_better_direction,p_competition_id,p_tournament_id,p_game_id,p_match_id,p_source_type,p_source_id,p_academic_session_id,p_faculty_unit_id,p_department_unit_id,p_representation_context,p_established_at,now(),auth.uid(),existing.id,'current',coalesce(p_evidence,'{}'),now()) returning id into new_event;
 if existing.id is not null then update public.sport_record_events set superseded_by_event_id=new_event where id=existing.id; end if;
 insert into public.sport_records(platform_sport_id,record_scope,scope_id,record_key,title,category,holder_person_id,holder_organization_id,value_numeric,value_text,unit,better_direction,set_at,status,metadata)
 values(p_platform_sport_id,p_scope_type,p_scope_id,p_event_key,initcap(replace(p_event_key,'_',' ')),coalesce(p_record_category,'open'),case when p_holder_type='person' then p_holder_id end,case when p_holder_type='organization' then p_holder_id end,p_performance_value,p_performance_value::text,p_performance_unit,p_better_direction,p_established_at::date,'active',jsonb_build_object('institution_id',p_institution_id,'record_event_id',new_event,'source_type',p_source_type,'source_id',p_source_id))
 on conflict(platform_sport_id,record_scope,scope_id,record_key,category) do update set holder_person_id=excluded.holder_person_id,holder_organization_id=excluded.holder_organization_id,value_numeric=excluded.value_numeric,value_text=excluded.value_text,unit=excluded.unit,better_direction=excluded.better_direction,set_at=excluded.set_at,status='active',metadata=excluded.metadata,updated_at=now() returning id into record_uuid;
 update public.sport_record_events set record_id=record_uuid where id=new_event;
 insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,previous_value,new_value)
 values(p_institution_id,auth.uid(),case when existing.id is null then 'institution_record_created' else 'institution_record_broken' end,'sport_record_events',new_event::text,case when existing.id is null then null else to_jsonb(existing) end,jsonb_build_object('event_id',new_event,'value',p_performance_value,'source_id',p_source_id));
 return jsonb_build_object('accepted',true,'record_broken',true,'event_id',new_event,'record_id',record_uuid,'superseded_event_id',existing.id);
end $$;

create or replace function public.recalculate_institution_football_h2h(p_institution_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare affected integer:=0;
begin
 if not public.has_institution_permission(p_institution_id,'history.manage') and not public.has_institution_permission(p_institution_id,'competition.manage') then raise exception 'History management permission required'; end if;
 delete from public.sport_h2h_summaries where institution_id=p_institution_id and entity_type in ('department','faculty','institution','team');
 with base as (
  select m.*,coalesce(hl.platform_sport_id,al.platform_sport_id) platform_sport_id,
   hl.sport_organization_id home_org,al.sport_organization_id away_org
  from public.matches m
  join public.institution_competition_scopes s on s.institution_id=p_institution_id and (s.competition_id=m.competition_id or s.tournament_id=m.tournament_id)
  join public.team_sport_organization_links hl on hl.team_id=m.home_team_id and hl.institution_id=p_institution_id
  join public.team_sport_organization_links al on al.team_id=m.away_team_id and al.institution_id=p_institution_id
  where m.status in ('completed','finished','full_time') and m.home_score is not null and m.away_score is not null and coalesce(hl.platform_sport_id,al.platform_sport_id) is not null
 ), norm as (
  select *,least(home_org::text,away_org::text) a,greatest(home_org::text,away_org::text) b from base where home_org<>away_org
 ), agg as (
  select platform_sport_id,a,b,count(*) meetings,
   count(*) filter(where (home_org::text=a and home_score>away_score) or (away_org::text=a and away_score>home_score)) a_wins,
   count(*) filter(where home_score=away_score) draws,
   count(*) filter(where (home_org::text=b and home_score>away_score) or (away_org::text=b and away_score>home_score)) b_wins,
   sum(case when home_org::text=a then home_score else away_score end) a_score,
   sum(case when home_org::text=b then home_score else away_score end) b_score,
   array_agg(id order by match_date,created_at) source_ids
  from norm group by platform_sport_id,a,b
 )
 insert into public.sport_h2h_summaries(institution_id,platform_sport_id,entity_type,entity_a_id,entity_b_id,scope_type,scope_id,meetings,entity_a_wins,draws,entity_b_wins,entity_a_score,entity_b_score,metric_unit,source_match_ids,last_recalculated_at)
 select p_institution_id,platform_sport_id,'team',a,b,'institution',p_institution_id::text,meetings,a_wins,draws,b_wins,a_score,b_score,'score',source_ids,now() from agg;
 get diagnostics affected=row_count;
 insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,new_value) values(p_institution_id,auth.uid(),'institution_h2h_recalculated','sport_h2h_summaries',p_institution_id::text,jsonb_build_object('rows',affected));
 return jsonb_build_object('success',true,'rows',affected);
end $$;

create or replace function public.request_institution_history_recalculation(p_institution_id uuid,p_source_type text,p_source_id text,p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare rid uuid;
begin
 if not public.has_institution_permission(p_institution_id,'history.manage') then raise exception 'History management permission required'; end if;
 if nullif(trim(p_reason),'') is null then raise exception 'Correction reason is required'; end if;
 insert into public.sport_historical_recalculation_runs(institution_id,source_type,source_id,reason,requested_by) values(p_institution_id,p_source_type,p_source_id,p_reason,auth.uid()) returning id into rid;
 insert into public.institution_audit_log(institution_id,actor_user_id,action,target_type,target_id,new_value,reason) values(p_institution_id,auth.uid(),'history_recalculation_requested','sport_historical_recalculation_runs',rid::text,jsonb_build_object('source_type',p_source_type,'source_id',p_source_id),p_reason);
 return jsonb_build_object('success',true,'run_id',rid,'status','queued');
end $$;

alter table public.institution_competition_recognition enable row level security;
alter table public.institution_record_policies enable row level security;
alter table public.sport_record_events enable row level security;
alter table public.institution_external_representations enable row level security;
alter table public.institution_identity_reconciliations enable row level security;
alter table public.sport_history_coverage enable row level security;
alter table public.sport_h2h_summaries enable row level security;
alter table public.sport_milestone_rules enable row level security;
alter table public.sport_historical_recalculation_runs enable row level security;

create policy institution_recognition_public_read on public.institution_competition_recognition for select to anon,authenticated using(status='active');
create policy record_policies_public_read on public.institution_record_policies for select to anon,authenticated using(status='active');
create policy record_events_public_read on public.sport_record_events for select to anon,authenticated using(status in ('current','superseded'));
create policy external_representations_public_read on public.institution_external_representations for select to anon,authenticated using(verification_status='verified' and status in ('active','completed','confirmed','archived'));
create policy history_coverage_public_read on public.sport_history_coverage for select to anon,authenticated using(true);
create policy h2h_public_read on public.sport_h2h_summaries for select to anon,authenticated using(true);
create policy milestone_rules_authenticated_read on public.sport_milestone_rules for select to authenticated using(institution_id is null or public.has_institution_permission(institution_id,'history.read'));
create policy recognition_manage on public.institution_competition_recognition for all to authenticated using(public.has_institution_permission(institution_id,'recognition.manage')) with check(public.has_institution_permission(institution_id,'recognition.manage'));
create policy record_policy_manage on public.institution_record_policies for all to authenticated using(public.has_institution_permission(institution_id,'record.policy.manage')) with check(public.has_institution_permission(institution_id,'record.policy.manage'));
create policy record_events_manage_read on public.sport_record_events for select to authenticated using(public.has_institution_permission(institution_id,'history.read'));
create policy external_representations_manage on public.institution_external_representations for all to authenticated using(public.has_institution_permission(institution_id,'history.manage')) with check(public.has_institution_permission(institution_id,'history.manage'));
create policy reconciliation_manage on public.institution_identity_reconciliations for all to authenticated using(public.has_institution_permission(institution_id,'identity.reconcile')) with check(public.has_institution_permission(institution_id,'identity.reconcile'));
create policy coverage_manage on public.sport_history_coverage for all to authenticated using(public.has_institution_permission(institution_id,'history.manage')) with check(public.has_institution_permission(institution_id,'history.manage'));
create policy h2h_manage on public.sport_h2h_summaries for all to authenticated using(institution_id is not null and public.has_institution_permission(institution_id,'history.manage')) with check(institution_id is not null and public.has_institution_permission(institution_id,'history.manage'));
create policy milestone_rules_manage on public.sport_milestone_rules for all to authenticated using(institution_id is not null and public.has_institution_permission(institution_id,'history.manage')) with check(institution_id is not null and public.has_institution_permission(institution_id,'history.manage'));
create policy recalculation_manage on public.sport_historical_recalculation_runs for select to authenticated using(public.has_institution_permission(institution_id,'history.read'));

grant select on public.institution_competition_recognition,public.institution_record_policies,public.sport_record_events,public.institution_external_representations,public.sport_history_coverage,public.sport_h2h_summaries to anon,authenticated;
grant select,insert,update,delete on public.institution_competition_recognition,public.institution_record_policies,public.institution_external_representations,public.institution_identity_reconciliations,public.sport_history_coverage,public.sport_h2h_summaries,public.sport_milestone_rules to authenticated;
grant select on public.sport_historical_recalculation_runs to authenticated;

revoke all on function public.evaluate_institution_record(uuid,uuid,text,text,text,text,text,uuid,numeric,text,text,text,text,timestamptz,text,text,uuid,text,uuid,uuid,uuid,text,jsonb) from public;
revoke all on function public.recalculate_institution_football_h2h(uuid) from public;
revoke all on function public.request_institution_history_recalculation(uuid,text,text,text) from public;
grant execute on function public.evaluate_institution_record(uuid,uuid,text,text,text,text,text,uuid,numeric,text,text,text,text,timestamptz,text,text,uuid,text,uuid,uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.recalculate_institution_football_h2h(uuid),public.request_institution_history_recalculation(uuid,text,text,text) to authenticated;

do $$ declare t text; begin
 foreach t in array array['institution_competition_recognition','institution_record_policies','sport_record_events','institution_external_representations','institution_identity_reconciliations','sport_history_coverage','sport_h2h_summaries','sport_milestone_rules','sport_historical_recalculation_runs'] loop
   execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.institution_audit_trigger()',t,t);
 end loop;
end $$;

-- Phase 3 permissions are contextual capabilities attached to offices, not global roles.
update public.institution_offices set default_permissions=(
 select array_agg(distinct p) from unnest(default_permissions||case
   when scope_type='institution' then array['history.read','history.manage','record.verify','record.policy.manage','recognition.manage','identity.reconcile']
   else array['history.read'] end) p
) where status='active';

-- Production data bridge: one OOU identity across Institution and GATIG.
insert into public.institution_external_representations(institution_id,sport_organization_id,game_id,game_institution_id,competition_name,edition_name,edition_year,status,verification_status,verified_at,source_type,source_id,public_path,metadata)
select ip.id,ip.sport_organization_id,gi.game_id,gi.id,coalesce(g.name,'GATIG'),coalesce(g.edition,g.name),extract(year from coalesce(g.start_date,gi.created_at::date))::integer,'completed','verified',now(),'game_institution',gi.id::text,'/gatig/institution/'||coalesce(gi.registration_slug,gi.id::text),jsonb_build_object('canonical_bridge','game_institutions.sport_organization_id')
from public.institution_profiles ip join public.game_institutions gi on gi.sport_organization_id=ip.sport_organization_id join public.multi_sport_games g on g.id=gi.game_id
where ip.slug='olabisi-onabanjo-university'
on conflict(institution_id,source_type,source_id) do update set sport_organization_id=excluded.sport_organization_id,game_id=excluded.game_id,game_institution_id=excluded.game_institution_id,verification_status='verified',verified_at=coalesce(public.institution_external_representations.verified_at,now()),updated_at=now();

insert into public.institution_identity_reconciliations(institution_id,source_system,source_entity_type,source_entity_id,candidate_sport_organization_id,resolution_status,confidence,match_signals,resolved_at,metadata)
select ip.id,'gatig','game_institution',gi.id::text,gi.sport_organization_id,'resolved',1,jsonb_build_object('canonical_fk','game_institutions.sport_organization_id'),now(),jsonb_build_object('game_id',gi.game_id)
from public.institution_profiles ip join public.game_institutions gi on gi.sport_organization_id=ip.sport_organization_id where ip.slug='olabisi-onabanjo-university'
on conflict(institution_id,source_system,source_entity_type,source_entity_id) do update set candidate_sport_organization_id=excluded.candidate_sport_organization_id,resolution_status='resolved',confidence=1,resolved_at=coalesce(public.institution_identity_reconciliations.resolved_at,now()),updated_at=now();

insert into public.institution_identity_reconciliations(institution_id,source_system,source_entity_type,source_entity_id,candidate_sport_person_id,resolution_status,confidence,match_signals,resolved_at,metadata)
select ip.id,'gatig','game_athlete',ga.id::text,ga.sport_person_id,case when ga.sport_person_id is not null then 'resolved' else 'unresolved' end,case when ga.sport_person_id is not null then 1 else null end,
 case when ga.sport_person_id is not null then jsonb_build_object('canonical_fk','game_athletes.sport_person_id') else '{}'::jsonb end,case when ga.sport_person_id is not null then now() end,jsonb_build_object('game_id',ga.game_id,'game_institution_id',ga.institution_id)
from public.institution_profiles ip join public.game_institutions gi on gi.sport_organization_id=ip.sport_organization_id join public.game_athletes ga on ga.institution_id=gi.id
where ip.slug='olabisi-onabanjo-university'
on conflict(institution_id,source_system,source_entity_type,source_entity_id) do update set candidate_sport_person_id=excluded.candidate_sport_person_id,resolution_status=excluded.resolution_status,confidence=excluded.confidence,match_signals=excluded.match_signals,resolved_at=excluded.resolved_at,updated_at=now();

insert into public.sport_history_coverage(institution_id,game_id,dataset_key,coverage_starts_on,completeness,public_wording,source_system,verified_at,metadata)
select ip.id,gi.game_id,'gatig-'||extract(year from coalesce(g.start_date,gi.created_at::date))::integer,coalesce(g.start_date,gi.created_at::date),'structured',
 'GATIG structured coverage: '||extract(year from coalesce(g.start_date,gi.created_at::date))::integer||' onwards','gatig',now(),jsonb_build_object('game_institution_id',gi.id)
from public.institution_profiles ip join public.game_institutions gi on gi.sport_organization_id=ip.sport_organization_id join public.multi_sport_games g on g.id=gi.game_id
where ip.slug='olabisi-onabanjo-university'
on conflict(institution_id,dataset_key) do update set game_id=excluded.game_id,coverage_starts_on=excluded.coverage_starts_on,public_wording=excluded.public_wording,verified_at=now(),updated_at=now();
