-- SKOR Institution V1 Phase 4: awards, athlete intelligence and selection readiness
-- Additive only. Canonical sport_people, sport_organizations and existing Sports Engines remain authoritative.

create table if not exists public.institution_award_programmes(
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 owner_office_id uuid not null references public.institution_offices(id), owner_unit_id uuid references public.institution_units(id),
 name text not null, slug text not null, scope_type text not null check(scope_type in('institution','sug','faculty','department','platform')),
 description text, nomination_methods text[] not null default '{}', voting_integration jsonb not null default '{}', status text not null default 'draft' check(status in('draft','active','archived')),
 created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(institution_id,slug)
);
create table if not exists public.institution_award_editions(
 id uuid primary key default gen_random_uuid(), programme_id uuid not null references public.institution_award_programmes(id) on delete cascade,
 academic_session_id uuid references public.academic_sessions(id), name text not null, edition_code text not null,
 period_type text not null check(period_type in('academic_session','competition_edition','calendar_year','custom')),
 performance_starts_on date not null, performance_ends_on date not null, status text not null default 'draft' check(status in('draft','nominations_open','judging','locked','published','archived')),
 published_at timestamptz, locked_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(programme_id,edition_code), check(performance_ends_on>=performance_starts_on)
);
create table if not exists public.institution_award_categories(
 id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.institution_award_editions(id) on delete cascade,
 category_key text not null, name text not null, description text, subject_type text not null default 'athlete' check(subject_type in('athlete','coach','team','department','faculty','office_holder')),
 determination_type text not null default 'judged' check(determination_type in('judged','objective','hybrid')),
 platform_sport_id uuid references public.platform_sports(id), gender text, position_or_event text,
 eligibility_rules jsonb not null default '{}', objective_metric_key text, objective_direction text check(objective_direction is null or objective_direction in('highest','lowest')),
 public_voting_weight numeric(5,2) not null default 0 check(public_voting_weight between 0 and 100), judge_weight numeric(5,2) not null default 100 check(judge_weight between 0 and 100),
 status text not null default 'active' check(status in('draft','active','archived')), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(edition_id,category_key),
 check(public_voting_weight+judge_weight=100)
);
create table if not exists public.institution_award_criteria(
 id uuid primary key default gen_random_uuid(), category_id uuid not null references public.institution_award_categories(id) on delete cascade,
 criterion_key text not null, name text not null, description text, weight numeric(5,2) not null check(weight>0 and weight<=100), max_score numeric(8,2) not null default 10 check(max_score>0), display_order int not null default 0,
 created_at timestamptz not null default now(), unique(category_id,criterion_key)
);
create table if not exists public.institution_award_nominations(
 id uuid primary key default gen_random_uuid(), category_id uuid not null references public.institution_award_categories(id) on delete cascade,
 sport_person_id uuid references public.sport_people(id), subject_type text not null default 'athlete', subject_id text,
 nomination_source text not null check(nomination_source in('sports_office','faculty','department','coach','data_assisted','public','athlete_application')),
 status text not null default 'submitted' check(status in('draft','submitted','eligible','ineligible','withdrawn','finalist','winner','runner_up','archived')),
 rationale text, nominated_by uuid default auth.uid(), eligibility_snapshot jsonb not null default '{}', eligibility_checked_by uuid, eligibility_checked_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((subject_type='athlete' and sport_person_id is not null) or (subject_type<>'athlete' and subject_id is not null))
);
create unique index if not exists institution_award_nomination_athlete_unique on public.institution_award_nominations(category_id,sport_person_id) where sport_person_id is not null and status<>'archived';
create table if not exists public.institution_award_evidence(
 id uuid primary key default gen_random_uuid(), nomination_id uuid not null references public.institution_award_nominations(id) on delete cascade,
 evidence_type text not null, source_table text not null, source_id text not null, metric_key text, metric_value numeric, metric_text text,
 source_occurred_at timestamptz, verification_status text not null default 'verified' check(verification_status in('pending','verified','rejected','superseded')),
 public_summary text, payload jsonb not null default '{}', created_at timestamptz not null default now(), unique(nomination_id,source_table,source_id,evidence_type)
);
create table if not exists public.institution_award_judges(
 id uuid primary key default gen_random_uuid(), edition_id uuid not null references public.institution_award_editions(id) on delete cascade,
 user_id uuid not null, assigned_by uuid default auth.uid(), status text not null default 'active' check(status in('invited','active','suspended','removed')),
 created_at timestamptz not null default now(), unique(edition_id,user_id)
);
create table if not exists public.institution_award_judge_categories(
 judge_id uuid not null references public.institution_award_judges(id) on delete cascade, category_id uuid not null references public.institution_award_categories(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(judge_id,category_id)
);
create table if not exists public.institution_award_scores(
 id uuid primary key default gen_random_uuid(), nomination_id uuid not null references public.institution_award_nominations(id) on delete cascade,
 criterion_id uuid not null references public.institution_award_criteria(id) on delete cascade, judge_id uuid not null references public.institution_award_judges(id) on delete cascade,
 score numeric(8,2) not null, comment text, status text not null default 'draft' check(status in('draft','submitted','locked')),
 submitted_at timestamptz, reopened_by uuid, reopened_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(nomination_id,criterion_id,judge_id)
);
create table if not exists public.institution_award_results(
 id uuid primary key default gen_random_uuid(), category_id uuid not null references public.institution_award_categories(id) on delete cascade,
 nomination_id uuid not null references public.institution_award_nominations(id), placement int not null check(placement>0),
 weighted_score numeric(10,4), result_method text not null check(result_method in('judged','objective','hybrid','authorised_override')),
 methodology_snapshot jsonb not null default '{}', evidence_snapshot jsonb not null default '{}', status text not null default 'draft' check(status in('draft','published','under_review','corrected','revoked')),
 decided_by uuid, published_by uuid, published_at timestamptz, correction_reason text, supersedes_result_id uuid references public.institution_award_results(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(category_id,placement,status)
);

create table if not exists public.institution_athlete_personal_bests(
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 sport_person_id uuid not null references public.sport_people(id), platform_sport_id uuid not null references public.platform_sports(id),
 event_key text not null, performance_value numeric not null, performance_unit text not null, achieved_on date not null,
 source_table text not null, source_id text not null, verification_status text not null default 'verified' check(verification_status in('pending','verified','rejected','superseded')),
 is_current boolean not null default true, metadata jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(institution_id,sport_person_id,event_key,source_table,source_id)
);
create unique index if not exists institution_personal_best_current_unique on public.institution_athlete_personal_bests(institution_id,sport_person_id,event_key) where is_current and verification_status='verified';
create table if not exists public.institution_athlete_development_events(
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 sport_person_id uuid not null references public.sport_people(id), academic_session_id uuid references public.academic_sessions(id), platform_sport_id uuid references public.platform_sports(id),
 event_type text not null, occurred_on date not null, title text not null, description text, source_table text, source_id text, visibility text not null default 'public' check(visibility in('public','institution_private')),
 verification_status text not null default 'verified', metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create table if not exists public.institution_athlete_watchlists(
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 owner_office_id uuid not null references public.institution_offices(id), owner_unit_id uuid references public.institution_units(id), academic_session_id uuid references public.academic_sessions(id),
 name text not null, purpose text not null, platform_sport_id uuid references public.platform_sports(id), visibility text not null default 'private' check(visibility='private'),
 created_by uuid default auth.uid(), status text not null default 'active' check(status in('active','archived')), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.institution_athlete_watchlist_items(
 id uuid primary key default gen_random_uuid(), watchlist_id uuid not null references public.institution_athlete_watchlists(id) on delete cascade,
 sport_person_id uuid not null references public.sport_people(id), status text not null default 'monitoring', private_notes text,
 added_by uuid default auth.uid(), added_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(watchlist_id,sport_person_id)
);
create table if not exists public.institution_team_selections(
 id uuid primary key default gen_random_uuid(), institution_id uuid not null references public.institution_profiles(id) on delete cascade,
 owner_office_id uuid not null references public.institution_offices(id), academic_session_id uuid references public.academic_sessions(id), platform_sport_id uuid not null references public.platform_sports(id),
 team_id text references public.teams(id), competition_id text references public.competitions(id), tournament_id text references public.tournaments(id),
 name text not null, representation_type text not null, status text not null default 'draft' check(status in('draft','under_review','final','archived')),
 created_by uuid default auth.uid(), finalised_by uuid, finalised_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.institution_team_selection_items(
 id uuid primary key default gen_random_uuid(), selection_id uuid not null references public.institution_team_selections(id) on delete cascade,
 sport_person_id uuid not null references public.sport_people(id), position_or_event text,
 selection_status text not null default 'UNDER_REVIEW' check(selection_status in('UNDER_REVIEW','SHORTLISTED','SELECTED','RESERVE','NOT_SELECTED','WITHDRAWN','INELIGIBLE')),
 eligibility_snapshot jsonb not null default '{}', evidence_snapshot jsonb not null default '{}', private_notes text,
 decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(selection_id,sport_person_id)
);

create index if not exists award_programmes_scope_idx on public.institution_award_programmes(institution_id,owner_unit_id,status);
create index if not exists award_editions_period_idx on public.institution_award_editions(programme_id,performance_starts_on,performance_ends_on,status);
create index if not exists award_nominations_person_idx on public.institution_award_nominations(sport_person_id,status);
create index if not exists award_evidence_source_idx on public.institution_award_evidence(source_table,source_id,verification_status);
create index if not exists award_scores_judge_idx on public.institution_award_scores(judge_id,status);
create index if not exists personal_bests_person_idx on public.institution_athlete_personal_bests(institution_id,sport_person_id,platform_sport_id,is_current);
create index if not exists development_person_idx on public.institution_athlete_development_events(institution_id,sport_person_id,occurred_on desc);
create index if not exists watchlist_items_person_idx on public.institution_athlete_watchlist_items(sport_person_id);
create index if not exists selection_items_person_idx on public.institution_team_selection_items(sport_person_id,selection_status);

alter table public.institution_award_programmes enable row level security; alter table public.institution_award_editions enable row level security;
alter table public.institution_award_categories enable row level security; alter table public.institution_award_criteria enable row level security;
alter table public.institution_award_nominations enable row level security; alter table public.institution_award_evidence enable row level security;
alter table public.institution_award_judges enable row level security; alter table public.institution_award_judge_categories enable row level security;
alter table public.institution_award_scores enable row level security; alter table public.institution_award_results enable row level security;
alter table public.institution_athlete_personal_bests enable row level security; alter table public.institution_athlete_development_events enable row level security;
alter table public.institution_athlete_watchlists enable row level security; alter table public.institution_athlete_watchlist_items enable row level security;
alter table public.institution_team_selections enable row level security; alter table public.institution_team_selection_items enable row level security;

create policy award_programmes_public on public.institution_award_programmes for select to anon,authenticated using(status='active');
create policy award_editions_public on public.institution_award_editions for select to anon,authenticated using(status in('published','archived'));
create policy award_categories_public on public.institution_award_categories for select to anon,authenticated using(status='active' and exists(select 1 from public.institution_award_editions e where e.id=edition_id and e.status in('published','archived')));
create policy award_criteria_public on public.institution_award_criteria for select to anon,authenticated using(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id where c.id=category_id and e.status in('published','archived')));
create policy award_nominations_public on public.institution_award_nominations for select to anon,authenticated using(status in('finalist','winner','runner_up','archived') and exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id where c.id=category_id and e.status in('published','archived')));
create policy award_evidence_public on public.institution_award_evidence for select to anon,authenticated using(public_summary is not null and verification_status='verified' and exists(select 1 from public.institution_award_nominations n join public.institution_award_categories c on c.id=n.category_id join public.institution_award_editions e on e.id=c.edition_id where n.id=nomination_id and e.status in('published','archived')));
create policy award_results_public on public.institution_award_results for select to anon,authenticated using(status in('published','corrected'));
create policy personal_bests_public on public.institution_athlete_personal_bests for select to anon,authenticated using(verification_status='verified' and is_current);
create policy development_public on public.institution_athlete_development_events for select to anon,authenticated using(visibility='public' and verification_status='verified');

create policy awards_manage_programmes on public.institution_award_programmes for all to authenticated using(public.has_institution_permission(institution_id,'awards.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'awards.manage'))) with check(public.has_institution_permission(institution_id,'awards.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'awards.manage')));
create policy awards_manage_editions on public.institution_award_editions for all to authenticated using(exists(select 1 from public.institution_award_programmes p where p.id=programme_id and (public.has_institution_permission(p.institution_id,'awards.manage') or (p.owner_unit_id is not null and public.has_unit_permission(p.owner_unit_id,'awards.manage'))))) with check(exists(select 1 from public.institution_award_programmes p where p.id=programme_id and (public.has_institution_permission(p.institution_id,'awards.manage') or (p.owner_unit_id is not null and public.has_unit_permission(p.owner_unit_id,'awards.manage')))));
create policy awards_manage_categories on public.institution_award_categories for all to authenticated using(exists(select 1 from public.institution_award_editions e join public.institution_award_programmes p on p.id=e.programme_id where e.id=edition_id and public.has_institution_permission(p.institution_id,'awards.manage'))) with check(exists(select 1 from public.institution_award_editions e join public.institution_award_programmes p on p.id=e.programme_id where e.id=edition_id and public.has_institution_permission(p.institution_id,'awards.manage')));
create policy awards_manage_criteria on public.institution_award_criteria for all to authenticated using(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.manage'))) with check(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.manage')));
create policy awards_manage_nominations on public.institution_award_nominations for all to authenticated using(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.nominate'))) with check(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.nominate')));
create policy awards_manage_evidence on public.institution_award_evidence for all to authenticated using(exists(select 1 from public.institution_award_nominations n join public.institution_award_categories c on c.id=n.category_id join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where n.id=nomination_id and public.has_institution_permission(p.institution_id,'awards.manage'))) with check(exists(select 1 from public.institution_award_nominations n join public.institution_award_categories c on c.id=n.category_id join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where n.id=nomination_id and public.has_institution_permission(p.institution_id,'awards.manage')));
create policy judge_self_read on public.institution_award_judges for select to authenticated using(user_id=auth.uid());
create policy judge_categories_self_read on public.institution_award_judge_categories for select to authenticated using(exists(select 1 from public.institution_award_judges j where j.id=judge_id and j.user_id=auth.uid()));
create policy judge_scores_self on public.institution_award_scores for all to authenticated using(exists(select 1 from public.institution_award_judges j where j.id=judge_id and j.user_id=auth.uid()) and status<>'locked') with check(exists(select 1 from public.institution_award_judges j join public.institution_award_judge_categories jc on jc.judge_id=j.id join public.institution_award_nominations n on n.category_id=jc.category_id where j.id=judge_id and j.user_id=auth.uid() and n.id=nomination_id) and status in('draft','submitted'));
create policy results_manage on public.institution_award_results for all to authenticated using(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.result.manage'))) with check(exists(select 1 from public.institution_award_categories c join public.institution_award_editions e on e.id=c.edition_id join public.institution_award_programmes p on p.id=e.programme_id where c.id=category_id and public.has_institution_permission(p.institution_id,'awards.result.manage')));
create policy personal_bests_manage on public.institution_athlete_personal_bests for all to authenticated using(public.has_institution_permission(institution_id,'intelligence.manage')) with check(public.has_institution_permission(institution_id,'intelligence.manage'));
create policy development_manage on public.institution_athlete_development_events for all to authenticated using(public.has_institution_permission(institution_id,'intelligence.manage')) with check(public.has_institution_permission(institution_id,'intelligence.manage'));
create policy watchlists_private on public.institution_athlete_watchlists for all to authenticated using(public.has_institution_permission(institution_id,'selection.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'selection.manage'))) with check(public.has_institution_permission(institution_id,'selection.manage') or (owner_unit_id is not null and public.has_unit_permission(owner_unit_id,'selection.manage')));
create policy watchlist_items_private on public.institution_athlete_watchlist_items for all to authenticated using(exists(select 1 from public.institution_athlete_watchlists w where w.id=watchlist_id and (public.has_institution_permission(w.institution_id,'selection.manage') or (w.owner_unit_id is not null and public.has_unit_permission(w.owner_unit_id,'selection.manage'))))) with check(exists(select 1 from public.institution_athlete_watchlists w where w.id=watchlist_id and (public.has_institution_permission(w.institution_id,'selection.manage') or (w.owner_unit_id is not null and public.has_unit_permission(w.owner_unit_id,'selection.manage')))));
create policy selections_private on public.institution_team_selections for all to authenticated using(public.has_institution_permission(institution_id,'selection.manage')) with check(public.has_institution_permission(institution_id,'selection.manage'));
create policy selection_items_private on public.institution_team_selection_items for all to authenticated using(exists(select 1 from public.institution_team_selections s where s.id=selection_id and public.has_institution_permission(s.institution_id,'selection.manage'))) with check(exists(select 1 from public.institution_team_selections s where s.id=selection_id and public.has_institution_permission(s.institution_id,'selection.manage')));

revoke all on public.institution_award_programmes,public.institution_award_editions,public.institution_award_categories,public.institution_award_criteria,public.institution_award_nominations,public.institution_award_evidence,public.institution_award_judges,public.institution_award_judge_categories,public.institution_award_scores,public.institution_award_results,public.institution_athlete_personal_bests,public.institution_athlete_development_events,public.institution_athlete_watchlists,public.institution_athlete_watchlist_items,public.institution_team_selections,public.institution_team_selection_items from anon,authenticated;
grant select on public.institution_award_programmes,public.institution_award_editions,public.institution_award_categories,public.institution_award_criteria,public.institution_award_nominations,public.institution_award_evidence,public.institution_award_results,public.institution_athlete_personal_bests,public.institution_athlete_development_events to anon,authenticated;
grant select,insert,update,delete on public.institution_award_programmes,public.institution_award_editions,public.institution_award_categories,public.institution_award_criteria,public.institution_award_nominations,public.institution_award_evidence,public.institution_award_judges,public.institution_award_judge_categories,public.institution_award_scores,public.institution_award_results,public.institution_athlete_personal_bests,public.institution_athlete_development_events,public.institution_athlete_watchlists,public.institution_athlete_watchlist_items,public.institution_team_selections,public.institution_team_selection_items to authenticated;
