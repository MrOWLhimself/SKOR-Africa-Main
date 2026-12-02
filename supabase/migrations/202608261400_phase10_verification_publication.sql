-- Phase 10: post-match review, verification, controlled correction and official publication

alter table public.matches add column if not exists publication_status text not null default 'LIVE';
alter table public.matches add column if not exists verification_revision integer not null default 0;
alter table public.matches add column if not exists publication_revision integer not null default 0;

create table if not exists public.tournament_verification_settings (
  tournament_id text primary key references public.tournaments(id) on delete cascade,
  require_analyst_signoff boolean not null default false,
  require_referee_signoff boolean not null default true,
  require_commissioner_signoff boolean not null default false,
  require_organizer_signoff boolean not null default true,
  require_referee_report boolean not null default true,
  require_analysis_clean boolean not null default false,
  require_motm boolean not null default false,
  allow_basic_coverage boolean not null default true,
  block_stat_anomalies boolean not null default true,
  public_documents text[] not null default array['OFFICIAL_MATCH_SHEET','MATCH_REPORT','STATISTICS_REPORT','VERIFICATION_CERTIFICATE']::text[],
  required_documents text[] not null default array['OFFICIAL_MATCH_SHEET','MATCH_REPORT','VERIFICATION_CERTIFICATE']::text[],
  document_footer text,
  signature_requirements jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.match_verifications (
  match_id text primary key references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  verification_status text not null default 'PROVISIONAL' check (verification_status in ('LIVE','PROVISIONAL','UNDER_REVIEW','VERIFIED','PUBLISHED','CORRECTION_REQUIRED','SUPERSEDED')),
  analyst_review_status text not null default 'PENDING',
  referee_review_status text not null default 'PENDING',
  commissioner_review_status text not null default 'PENDING',
  organizer_review_status text not null default 'PENDING',
  official_events_verified boolean not null default false,
  analysis_verified boolean not null default false,
  statistics_verified boolean not null default false,
  ratings_verified boolean not null default false,
  documents_generated boolean not null default false,
  verification_started_at timestamptz,
  verified_at timestamptz,
  published_at timestamptz,
  verified_by uuid,
  published_by uuid,
  current_revision integer not null default 1,
  source_revision integer not null default 1,
  snapshot jsonb not null default '{}'::jsonb,
  notes text,
  correction_reason text,
  correction_opened_by uuid,
  correction_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.match_verification_issues (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  issue_code text not null,
  severity text not null check (severity in ('BLOCKING','WARNING')),
  category text not null,
  description text not null,
  entity_type text,
  entity_id text,
  status text not null default 'OPEN' check (status in ('OPEN','RESOLVED','WAIVED','SUPERSEDED')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  detection_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(match_id,detection_key)
);
create index if not exists idx_match_verification_issues_open on public.match_verification_issues(match_id,severity,status);

create table if not exists public.match_verification_signoffs (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  verification_revision integer not null,
  role text not null check(role in ('ANALYST','REFEREE','COMMISSIONER','ORGANIZER')),
  user_id uuid not null,
  assignment_id text,
  status text not null default 'SIGNED' check(status in ('SIGNED','INVALIDATED','CORRECTION_REQUESTED')),
  note text,
  signed_at timestamptz not null default now(),
  invalidated_at timestamptz,
  invalidation_reason text,
  unique(match_id,verification_revision,role,user_id)
);
create index if not exists idx_match_signoffs_revision on public.match_verification_signoffs(match_id,verification_revision,status);

create table if not exists public.match_verification_revisions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  revision integer not null,
  status text not null,
  snapshot jsonb not null,
  verified_by uuid,
  verified_at timestamptz,
  published_by uuid,
  published_at timestamptz,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  unique(match_id,revision)
);

alter table public.official_documents add column if not exists verification_revision integer;
alter table public.official_documents add column if not exists publication_status text not null default 'PRIVATE';
alter table public.official_documents add column if not exists superseded_at timestamptz;
alter table public.official_documents add column if not exists checksum_sha256 text;

create or replace function private.phase10_settings(p_tournament_id text)
returns public.tournament_verification_settings language plpgsql security definer set search_path='' as $$
declare s public.tournament_verification_settings%rowtype; begin
 select * into s from public.tournament_verification_settings where tournament_id=p_tournament_id;
 if not found then
  insert into public.tournament_verification_settings(tournament_id) values(p_tournament_id) returning * into s;
 end if;
 return s;
end $$;

create or replace function private.phase10_role_authorized(p_match_id text,p_role text)
returns boolean language sql stable security definer set search_path='' as $$
 select case upper(p_role)
  when 'ORGANIZER' then private.can_manage_match(p_match_id)
  when 'REFEREE' then private.phase5_user_has_assignment(p_match_id,array['REFEREE'],true)
  when 'COMMISSIONER' then private.phase5_user_has_assignment(p_match_id,array['MATCH_COMMISSIONER'],true)
  when 'ANALYST' then private.phase5_user_has_assignment(p_match_id,array['MATCH_ANALYST','ASSISTANT_ANALYST'],true)
  else false end or private.current_user_is_admin();
$$;

create or replace function private.phase10_score_from_events(p_match_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; h int; a int; begin
 select * into m from public.matches where id=p_match_id;
 select
  count(*) filter(where (lower(event_type) in ('goal','penalty_goal') and team_id=m.home_team_id) or (lower(event_type)='own_goal' and team_id=m.away_team_id)),
  count(*) filter(where (lower(event_type) in ('goal','penalty_goal') and team_id=m.away_team_id) or (lower(event_type)='own_goal' and team_id=m.home_team_id))
 into h,a from public.match_events
 where match_id=p_match_id and (status is null or lower(status) in ('approved','confirmed','verified','published'));
 return jsonb_build_object('home',coalesce(h,0),'away',coalesce(a,0));
end $$;

create or replace function private.phase10_snapshot(p_match_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; s public.match_statistics_state%rowtype; rc record; lineup jsonb; begin
 select * into m from public.matches where id=p_match_id;
 select * into s from public.match_statistics_state where match_id=p_match_id;
 select rating_configuration_id,rating_version,max(calculated_at) calculated_at,count(*) ratings into rc from public.player_match_ratings where match_id=p_match_id and status='CURRENT' group by rating_configuration_id,rating_version order by rating_version desc nulls last limit 1;
 select jsonb_build_object('versions',coalesce(jsonb_object_agg(team_id,current_version),'{}'::jsonb),'locked_count',count(*)) into lineup from public.match_lineup_submissions where match_id=p_match_id and upper(status) in ('LOCKED','MATCH_STARTED','FINALIZED');
 return jsonb_build_object(
  'match',jsonb_build_object('id',m.id,'score',jsonb_build_array(m.home_score,m.away_score),'status',m.status,'period',m.match_period,'updated_at',m.updated_at),
  'lineup',lineup,
  'official_events',jsonb_build_object('count',(select count(*) from public.match_events where match_id=p_match_id),'max_updated_at',(select max(updated_at) from public.match_events where match_id=p_match_id)),
  'analysis_events',jsonb_build_object('count',(select count(*) from public.match_analysis_events where match_id=p_match_id and deleted_at is null),'max_updated_at',(select max(updated_at) from public.match_analysis_events where match_id=p_match_id and deleted_at is null)),
  'statistics',case when s.match_id is null then null else jsonb_build_object('version',s.calculation_version,'status',s.calculation_status,'calculated_at',s.last_calculated_at,'official_count',s.official_event_count_used,'analysis_count',s.analysis_event_count_used) end,
  'ratings',jsonb_build_object('configuration_id',rc.rating_configuration_id,'version',rc.rating_version,'calculated_at',rc.calculated_at,'count',coalesce(rc.ratings,0)),
  'motm',(select to_jsonb(x) from public.match_rating_recommendations x where x.match_id=p_match_id)
 );
end $$;

create or replace function private.phase10_upsert_issue(p_match_id text,p_key text,p_code text,p_severity text,p_category text,p_description text,p_entity_type text default null,p_entity_id text default null)
returns void language plpgsql security definer set search_path='' as $$ begin
 insert into public.match_verification_issues(match_id,detection_key,issue_code,severity,category,description,entity_type,entity_id,status,detected_at,updated_at)
 values(p_match_id,p_key,p_code,p_severity,p_category,p_description,p_entity_type,p_entity_id,'OPEN',now(),now())
 on conflict(match_id,detection_key) do update set issue_code=excluded.issue_code,severity=excluded.severity,category=excluded.category,description=excluded.description,entity_type=excluded.entity_type,entity_id=excluded.entity_id,status='OPEN',resolved_at=null,resolved_by=null,resolution_note=null,updated_at=now();
end $$;

create or replace function private.phase10_close_missing_issues(p_match_id text,p_keys text[])
returns void language sql security definer set search_path='' as $$
 update public.match_verification_issues set status='RESOLVED',resolved_at=now(),resolution_note='Automatically resolved by reconciliation',updated_at=now()
 where match_id=p_match_id and status='OPEN' and not(detection_key=any(coalesce(p_keys,array[]::text[])));
$$;

create or replace function public.reconcile_match_for_verification(p_match_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; cfg public.tournament_verification_settings%rowtype; v public.match_verifications%rowtype; sc jsonb; keys text[]:=array[]::text[]; st public.match_statistics_state%rowtype; rating_bad int:=0; latest_session record; report_ok boolean; sign_role text; required boolean; signed boolean; blockers int; warnings int; begin
 if auth.uid() is null or not (private.can_manage_match(p_match_id) or private.phase5_can_read_match(p_match_id)) then raise exception 'Not authorized'; end if;
 select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
 cfg:=private.phase10_settings(m.tournament_id);
 insert into public.match_verifications(match_id,tournament_id,competition_id,verification_status) values(m.id,m.tournament_id,m.competition_id,case when lower(coalesce(m.status,'')) in ('live') then 'LIVE' else 'PROVISIONAL' end) on conflict(match_id) do nothing;
 select * into v from public.match_verifications where match_id=p_match_id;

 if lower(coalesce(m.status,'')) not in ('completed','finished','full time','full-time','ft','ended','closed') and upper(coalesce(m.match_period,''))<>'FULL_TIME' then keys:=array_append(keys,'MATCH_NOT_FULL_TIME'); perform private.phase10_upsert_issue(p_match_id,'MATCH_NOT_FULL_TIME','MATCH_NOT_FULL_TIME','BLOCKING','MATCH','Match has not reached Full Time'); end if;
 if (select count(*) from public.match_lineup_submissions where match_id=p_match_id and upper(status) in ('LOCKED','MATCH_STARTED','FINALIZED'))<2 then keys:=array_append(keys,'LINEUPS_NOT_LOCKED'); perform private.phase10_upsert_issue(p_match_id,'LINEUPS_NOT_LOCKED','LINEUPS_NOT_LOCKED','BLOCKING','LINEUP','Both locked lineups are required'); end if;
 sc:=private.phase10_score_from_events(p_match_id);
 if coalesce((sc->>'home')::int,0)<>coalesce(m.home_score,0) or coalesce((sc->>'away')::int,0)<>coalesce(m.away_score,0) then keys:=array_append(keys,'SCORE_MISMATCH'); perform private.phase10_upsert_issue(p_match_id,'SCORE_MISMATCH','SCORE_MISMATCH','BLOCKING','OFFICIAL_EVENTS','Canonical goal events do not reconcile with the stored final score'); end if;
 if upper(coalesce(m.final_score_confirmation_status,''))<>'CONFIRMED' then keys:=array_append(keys,'FINAL_SCORE_UNCONFIRMED'); perform private.phase10_upsert_issue(p_match_id,'FINAL_SCORE_UNCONFIRMED','FINAL_SCORE_UNCONFIRMED','BLOCKING','MATCH','Final score has not been confirmed by an authorized official'); end if;

 select * into st from public.match_statistics_state where match_id=p_match_id;
 if st.match_id is null or st.calculation_status<>'CURRENT' then keys:=array_append(keys,'STATISTICS_STALE'); perform private.phase10_upsert_issue(p_match_id,'STATISTICS_STALE','STATISTICS_STALE','BLOCKING','STATISTICS','Phase 8 statistics are not current'); end if;
 if cfg.block_stat_anomalies and coalesce(st.anomaly_count,0)>0 then keys:=array_append(keys,'STATISTICAL_ANOMALY'); perform private.phase10_upsert_issue(p_match_id,'STATISTICAL_ANOMALY','STATISTICAL_ANOMALY','BLOCKING','STATISTICS','Blocking statistical anomalies remain unresolved'); end if;
 if not cfg.allow_basic_coverage and coalesce(st.coverage_level,'BASIC')='BASIC' then keys:=array_append(keys,'ADVANCED_COVERAGE_REQUIRED'); perform private.phase10_upsert_issue(p_match_id,'ADVANCED_COVERAGE_REQUIRED','ADVANCED_COVERAGE_REQUIRED','BLOCKING','ANALYSIS','Competition requires advanced analytical coverage'); end if;

 select count(*) into rating_bad from public.player_match_ratings r join public.player_match_records p on p.match_id=r.match_id and p.tournament_player_id=r.tournament_player_id where r.match_id=p_match_id and p.appearance and r.status<>'CURRENT';
 if rating_bad>0 or not exists(select 1 from public.player_match_ratings r join public.player_match_records p on p.match_id=r.match_id and p.tournament_player_id=r.tournament_player_id where r.match_id=p_match_id and p.appearance) then keys:=array_append(keys,'RATING_STALE'); perform private.phase10_upsert_issue(p_match_id,'RATING_STALE','RATING_STALE','BLOCKING','RATINGS','Phase 9 ratings are not current'); end if;

 select * into latest_session from public.match_analysis_sessions where match_id=p_match_id order by coalesce(last_sync_at,last_activity_at,opened_at) desc limit 1;
 if cfg.require_analysis_clean and latest_session.id is null then keys:=array_append(keys,'ANALYST_REVIEW_MISSING'); perform private.phase10_upsert_issue(p_match_id,'ANALYST_REVIEW_MISSING','ANALYST_REVIEW_MISSING','BLOCKING','ANALYSIS','No analysis session exists for a match requiring analysis');
 elsif latest_session.id is not null and (coalesce(latest_session.pending_count,0)>0 or upper(coalesce(latest_session.sync_state,'')) in ('SYNC_ISSUE','OFFLINE')) then keys:=array_append(keys,'ANALYSIS_SYNC_INCOMPLETE'); perform private.phase10_upsert_issue(p_match_id,'ANALYSIS_SYNC_INCOMPLETE','ANALYSIS_SYNC_INCOMPLETE',case when cfg.require_analysis_clean then 'BLOCKING' else 'WARNING' end,'ANALYSIS','Latest analyst session indicates unsynced or unresolved data'); end if;
 if exists(select 1 from public.match_analysis_events where match_id=p_match_id and event_type='SHOT' and outcome='GOAL' and deleted_at is null and official_match_event_id is null) then keys:=array_append(keys,'GOAL_LINK_MISSING'); perform private.phase10_upsert_issue(p_match_id,'GOAL_LINK_MISSING','GOAL_LINK_MISSING','WARNING','ANALYSIS','One or more analytical goal shots are not linked to canonical official goals'); end if;

 select exists(select 1 from public.referee_match_reports where match_id=p_match_id and upper(status) in ('SUBMITTED','ACCEPTED','LOCKED')) into report_ok;
 if cfg.require_referee_report and not report_ok then keys:=array_append(keys,'REFEREE_REPORT_MISSING'); perform private.phase10_upsert_issue(p_match_id,'REFEREE_REPORT_MISSING','REFEREE_REPORT_MISSING','BLOCKING','REPORT','Required referee report has not been submitted'); end if;
 if cfg.require_motm and not exists(select 1 from public.match_rating_recommendations where match_id=p_match_id and official_player_id is not null) then keys:=array_append(keys,'MOTM_MISSING'); perform private.phase10_upsert_issue(p_match_id,'MOTM_MISSING','MOTM_MISSING','BLOCKING','AWARD','Official Man of the Match selection is required'); end if;

 foreach sign_role in array array['ANALYST','REFEREE','COMMISSIONER','ORGANIZER'] loop
  required:=case sign_role when 'ANALYST' then cfg.require_analyst_signoff when 'REFEREE' then cfg.require_referee_signoff when 'COMMISSIONER' then cfg.require_commissioner_signoff else cfg.require_organizer_signoff end;
  if required then select exists(select 1 from public.match_verification_signoffs where match_id=p_match_id and verification_revision=v.current_revision and role=sign_role and status='SIGNED') into signed; if not signed then keys:=array_append(keys,'SIGNOFF_'||sign_role); perform private.phase10_upsert_issue(p_match_id,'SIGNOFF_'||sign_role,'SIGNOFF_MISSING','BLOCKING','SIGNOFF','Required '||lower(sign_role)||' sign-off is missing','ROLE',sign_role); end if; end if;
 end loop;
 perform private.phase10_close_missing_issues(p_match_id,keys);
 select count(*) filter(where severity='BLOCKING' and status='OPEN'),count(*) filter(where severity='WARNING' and status='OPEN') into blockers,warnings from public.match_verification_issues where match_id=p_match_id;
 update public.match_verifications set official_events_verified=not('SCORE_MISMATCH'=any(keys)),analysis_verified=not('ANALYSIS_SYNC_INCOMPLETE'=any(keys) or 'ANALYST_REVIEW_MISSING'=any(keys)),statistics_verified=not('STATISTICS_STALE'=any(keys) or 'STATISTICAL_ANOMALY'=any(keys)),ratings_verified=not('RATING_STALE'=any(keys)),updated_at=now() where match_id=p_match_id;
 return jsonb_build_object('match_id',p_match_id,'revision',v.current_revision,'blocking_count',blockers,'warning_count',warnings,'issues',(select coalesce(jsonb_agg(to_jsonb(i) order by severity,status,issue_code),'[]'::jsonb) from public.match_verification_issues i where i.match_id=p_match_id and i.status='OPEN'));
end $$;

create or replace function public.start_match_verification_review(p_match_id text,p_expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$ declare v public.match_verifications%rowtype; begin
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 perform public.reconcile_match_for_verification(p_match_id);
 select * into v from public.match_verifications where match_id=p_match_id for update;
 if p_expected_revision is not null and p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 update public.match_verifications set verification_status='UNDER_REVIEW',verification_started_at=coalesce(verification_started_at,now()),updated_at=now() where match_id=p_match_id returning * into v;
 update public.matches set publication_status='UNDER_REVIEW',updated_at=now() where id=p_match_id;
 return to_jsonb(v);
end $$;

create or replace function public.signoff_match_verification(p_match_id text,p_role text,p_expected_revision integer,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$ declare v public.match_verifications%rowtype; aid text; rr text:=upper(p_role); begin
 if rr not in ('ANALYST','REFEREE','COMMISSIONER','ORGANIZER') then raise exception 'Unsupported sign-off role'; end if;
 if not private.phase10_role_authorized(p_match_id,rr) then raise exception 'Not authorized for this sign-off'; end if;
 select * into v from public.match_verifications where match_id=p_match_id for update; if not found then perform public.start_match_verification_review(p_match_id,null); select * into v from public.match_verifications where match_id=p_match_id for update; end if;
 if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 if rr<>'ORGANIZER' then select id into aid from public.match_assignments where match_id=p_match_id and private.phase5_role_normalize(role)=case rr when 'COMMISSIONER' then 'MATCH_COMMISSIONER' when 'ANALYST' then 'MATCH_ANALYST' else rr end and (user_id=auth.uid()::text or lower(coalesce(user_email,''))=lower(coalesce(auth.jwt()->>'email',''))) order by assigned_at desc limit 1; end if;
 insert into public.match_verification_signoffs(match_id,verification_revision,role,user_id,assignment_id,status,note) values(p_match_id,v.current_revision,rr,auth.uid(),aid,'SIGNED',p_note) on conflict(match_id,verification_revision,role,user_id) do update set status='SIGNED',note=excluded.note,signed_at=now(),invalidated_at=null,invalidation_reason=null;
 update public.match_verifications set analyst_review_status=case when rr='ANALYST' then 'SIGNED' else analyst_review_status end,referee_review_status=case when rr='REFEREE' then 'SIGNED' else referee_review_status end,commissioner_review_status=case when rr='COMMISSIONER' then 'SIGNED' else commissioner_review_status end,organizer_review_status=case when rr='ORGANIZER' then 'SIGNED' else organizer_review_status end,updated_at=now() where match_id=p_match_id;
 perform public.reconcile_match_for_verification(p_match_id);
 return jsonb_build_object('match_id',p_match_id,'revision',v.current_revision,'role',rr,'status','SIGNED');
end $$;

create or replace function public.verify_match_record(p_match_id text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$ declare v public.match_verifications%rowtype; rec jsonb; blockers int; snap jsonb; begin
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 select * into v from public.match_verifications where match_id=p_match_id for update; if not found then raise exception 'Review has not started'; end if;
 if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 perform public.recalculate_match_stats(p_match_id);
 perform public.recalculate_match_ratings(p_match_id,null);
 rec:=public.reconcile_match_for_verification(p_match_id);
 blockers:=coalesce((rec->>'blocking_count')::int,0); if blockers>0 then raise exception 'VERIFICATION_BLOCKED: % blocking issue(s)',blockers; end if;
 snap:=private.phase10_snapshot(p_match_id);
 insert into public.match_verification_revisions(match_id,revision,status,snapshot,verified_by,verified_at) values(p_match_id,v.current_revision,'VERIFIED',snap,auth.uid(),now()) on conflict(match_id,revision) do update set status='VERIFIED',snapshot=excluded.snapshot,verified_by=excluded.verified_by,verified_at=excluded.verified_at;
 update public.match_verifications set verification_status='VERIFIED',verified_at=now(),verified_by=auth.uid(),snapshot=snap,official_events_verified=true,analysis_verified=true,statistics_verified=true,ratings_verified=true,updated_at=now() where match_id=p_match_id;
 update public.matches set publication_status='VERIFIED',verification_revision=v.current_revision,official_verified_lock=true,updated_at=now() where id=p_match_id;
 update public.player_match_ratings set publication_status='VERIFIED' where match_id=p_match_id and status='CURRENT';
 return jsonb_build_object('match_id',p_match_id,'status','VERIFIED','revision',v.current_revision,'snapshot',snap);
end $$;

create or replace function public.publish_verified_match(p_match_id text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$ declare v public.match_verifications%rowtype; begin
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 select * into v from public.match_verifications where match_id=p_match_id for update; if not found or v.verification_status<>'VERIFIED' then raise exception 'Match must be VERIFIED before publication'; end if;
 if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 update public.match_verification_revisions set status='SUPERSEDED',superseded_at=now() where match_id=p_match_id and revision<>v.current_revision and status='PUBLISHED';
 update public.match_verification_revisions set status='PUBLISHED',published_by=auth.uid(),published_at=now() where match_id=p_match_id and revision=v.current_revision;
 update public.match_verifications set verification_status='PUBLISHED',published_at=now(),published_by=auth.uid(),updated_at=now() where match_id=p_match_id;
 update public.matches set publication_status='PUBLISHED',publication_revision=v.current_revision,updated_at=now() where id=p_match_id;
 update public.player_match_ratings set publication_status='FINAL' where match_id=p_match_id and status='CURRENT';
 return jsonb_build_object('match_id',p_match_id,'status','PUBLISHED','revision',v.current_revision);
end $$;

create or replace function public.open_verified_match_correction(p_match_id text,p_reason text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$ declare v public.match_verifications%rowtype; begin
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Correction reason required'; end if;
 select * into v from public.match_verifications where match_id=p_match_id for update; if not found or v.verification_status not in ('VERIFIED','PUBLISHED') then raise exception 'Match is not verified/published'; end if;
 if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 update public.match_verification_revisions set status='SUPERSEDED',superseded_at=now() where match_id=p_match_id and revision=v.current_revision;
 update public.match_verification_signoffs set status='INVALIDATED',invalidated_at=now(),invalidation_reason='Correction opened: '||p_reason where match_id=p_match_id and verification_revision=v.current_revision and status='SIGNED';
 update public.official_documents set status='SUPERSEDED',superseded_at=now(),updated_at=now() where match_id=p_match_id and status='CURRENT';
 update public.match_verifications set current_revision=current_revision+1,source_revision=source_revision+1,verification_status='CORRECTION_REQUIRED',analyst_review_status='PENDING',referee_review_status='PENDING',commissioner_review_status='PENDING',organizer_review_status='PENDING',official_events_verified=false,analysis_verified=false,statistics_verified=false,ratings_verified=false,documents_generated=false,verified_at=null,verified_by=null,published_at=null,published_by=null,correction_reason=p_reason,correction_opened_by=auth.uid(),correction_opened_at=now(),updated_at=now() where match_id=p_match_id returning * into v;
 update public.matches set publication_status='CORRECTION_REQUIRED',official_verified_lock=false,updated_at=now() where id=p_match_id;
 return jsonb_build_object('match_id',p_match_id,'status','CORRECTION_REQUIRED','revision',v.current_revision,'reason',p_reason);
end $$;

create or replace function public.get_match_verification_diagnostics(p_match_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$ declare v public.match_verifications%rowtype; m public.matches%rowtype; begin
 if auth.uid() is null or not(private.can_manage_match(p_match_id) or private.phase5_can_read_match(p_match_id)) then raise exception 'Not authorized'; end if;
 select * into m from public.matches where id=p_match_id; select * into v from public.match_verifications where match_id=p_match_id;
 return jsonb_build_object('match',to_jsonb(m),'verification',to_jsonb(v),'settings',to_jsonb(private.phase10_settings(m.tournament_id)),'issues',(select coalesce(jsonb_agg(to_jsonb(i) order by severity,issue_code),'[]'::jsonb) from public.match_verification_issues i where i.match_id=p_match_id and i.status='OPEN'),'signoffs',(select coalesce(jsonb_agg(to_jsonb(s) order by signed_at),'[]'::jsonb) from public.match_verification_signoffs s where s.match_id=p_match_id and s.verification_revision=coalesce(v.current_revision,1)),'statistics',(select to_jsonb(s) from public.match_statistics_state s where s.match_id=p_match_id),'ratings',(select jsonb_build_object('count',count(*),'stale',count(*) filter(where status<>'CURRENT'),'version',max(rating_version)) from public.player_match_ratings r where r.match_id=p_match_id),'documents',(select coalesce(jsonb_agg(to_jsonb(d) order by generated_at desc),'[]'::jsonb) from public.official_documents d where d.match_id=p_match_id));
end $$;

create or replace function public.get_public_match_verification(p_match_id text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when v.verification_status in ('VERIFIED','PUBLISHED') then jsonb_build_object('match_id',v.match_id,'status',v.verification_status,'revision',v.current_revision,'verified_at',v.verified_at,'published_at',v.published_at) else jsonb_build_object('match_id',p_match_id,'status',coalesce(v.verification_status,'PROVISIONAL')) end from public.match_verifications v where v.match_id=p_match_id
 union all select jsonb_build_object('match_id',p_match_id,'status','PROVISIONAL') where not exists(select 1 from public.match_verifications where match_id=p_match_id) limit 1;
$$;

create or replace function private.phase10_invalidate_on_canonical_change()
returns trigger language plpgsql security definer set search_path='' as $$ declare mid text; v public.match_verifications%rowtype; begin
 mid:=coalesce(new.match_id,old.match_id); select * into v from public.match_verifications where match_id=mid;
 if found and v.verification_status in ('UNDER_REVIEW','VERIFIED','PUBLISHED') then
  update public.match_verifications set verification_status='CORRECTION_REQUIRED',source_revision=source_revision+1,official_events_verified=false,analysis_verified=false,statistics_verified=false,ratings_verified=false,updated_at=now() where match_id=mid;
  update public.match_verification_signoffs set status='INVALIDATED',invalidated_at=now(),invalidation_reason='Canonical source changed' where match_id=mid and verification_revision=v.current_revision and status='SIGNED';
  update public.matches set publication_status='CORRECTION_REQUIRED',official_verified_lock=false where id=mid;
 end if;
 return coalesce(new,old);
end $$;

drop trigger if exists trg_phase10_invalidate_official_events on public.match_events;
create trigger trg_phase10_invalidate_official_events after insert or update or delete on public.match_events for each row execute function private.phase10_invalidate_on_canonical_change();
drop trigger if exists trg_phase10_invalidate_analysis_events on public.match_analysis_events;
create trigger trg_phase10_invalidate_analysis_events after insert or update or delete on public.match_analysis_events for each row execute function private.phase10_invalidate_on_canonical_change();
drop trigger if exists trg_phase10_invalidate_participation on public.match_player_participation;
create trigger trg_phase10_invalidate_participation after insert or update or delete on public.match_player_participation for each row execute function private.phase10_invalidate_on_canonical_change();

-- Extend Phase 4 document registry with final match documents while preserving immutable versioning.
create or replace function public.register_official_document(
  p_document_type text,p_tournament_id text,p_match_id text,p_storage_path text,p_source_hash text,p_source_snapshot jsonb default '{}'::jsonb,p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_t public.tournaments%rowtype; v_match public.matches%rowtype; v_version integer; v_code text; v_doc public.official_documents%rowtype; vrev integer; begin
 if p_document_type not in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING','MATCH_REPORT','STATISTICS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE') then raise exception 'Unsupported document type'; end if;
 select * into v_t from public.tournaments where id=p_tournament_id; if not found then raise exception 'Tournament not found'; end if;
 if not private.phase4_can_generate_document(p_tournament_id,p_match_id) then raise exception 'You cannot generate documents for this competition'; end if;
 if p_match_id is not null then select * into v_match from public.matches where id=p_match_id and tournament_id=p_tournament_id; if not found then raise exception 'Match does not belong to this tournament'; end if; select current_revision into vrev from public.match_verifications where match_id=p_match_id; end if;
 if p_document_type='OFFICIAL_MATCH_SHEET' and p_match_id is not null and (select count(*) from public.match_lineup_submissions s where s.match_id=p_match_id and upper(s.status) in ('LOCKED','MATCH_STARTED','FINALIZED'))<2 then raise exception 'Both Phase 3 lineups must be locked'; end if;
 if p_document_type in ('MATCH_REPORT','STATISTICS_REPORT','VERIFICATION_CERTIFICATE') and p_match_id is not null and not exists(select 1 from public.match_verifications where match_id=p_match_id and verification_status in ('VERIFIED','PUBLISHED')) then raise exception 'Verified match required for final document'; end if;
 perform pg_advisory_xact_lock(hashtext(p_document_type||':'||p_tournament_id||':'||coalesce(p_match_id,'')));
 select coalesce(max(version),0)+1 into v_version from public.official_documents where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id;
 update public.official_documents set status='SUPERSEDED',superseded_at=now(),updated_at=now() where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id and status='CURRENT';
 loop v_code:=private.phase4_document_code(); exit when not exists(select 1 from public.official_documents where verification_code=v_code); end loop;
 insert into public.official_documents(document_type,competition_id,tournament_id,match_id,version,storage_path,generated_by,verification_code,status,source_hash,source_snapshot,metadata,verification_revision,publication_status,checksum_sha256)
 values(p_document_type,coalesce(v_match.competition_id,v_t.competition_id,v_t.id),p_tournament_id,p_match_id,v_version,p_storage_path,auth.uid(),v_code,'CURRENT',p_source_hash,coalesce(p_source_snapshot,'{}'::jsonb),coalesce(p_metadata,'{}'::jsonb),vrev,case when p_match_id is not null and exists(select 1 from public.match_verifications where match_id=p_match_id and verification_status='PUBLISHED') then 'PUBLIC' else 'PRIVATE' end,p_source_hash)
 returning * into v_doc;
 return jsonb_build_object('id',v_doc.id,'version',v_doc.version,'verification_code',v_doc.verification_code,'status',v_doc.status,'generated_at',v_doc.generated_at,'storage_path',v_doc.storage_path,'verification_revision',v_doc.verification_revision,'checksum_sha256',v_doc.checksum_sha256);
end $$;

create or replace function public.verify_official_document(p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$ declare d public.official_documents%rowtype; t public.tournaments%rowtype; m public.matches%rowtype; begin
 select * into d from public.official_documents where verification_code=upper(trim(p_code)); if not found then return jsonb_build_object('valid',false); end if;
 select * into t from public.tournaments where id=d.tournament_id; if d.match_id is not null then select * into m from public.matches where id=d.match_id; end if;
 insert into public.document_verification_logs(document_id,verification_code) values(d.id,d.verification_code);
 return jsonb_build_object('valid',true,'document_type',d.document_type,'competition',coalesce(t.name,''),'match',case when d.match_id is null then null else jsonb_build_object('id',m.id,'home_team',m.home_team_name,'away_team',m.away_team_name,'date',m.match_date) end,'version',d.version,'verification_revision',d.verification_revision,'generated_at',d.generated_at,'status',d.status,'publication_status',d.publication_status,'verification_code',d.verification_code,'checksum_sha256',d.checksum_sha256);
end $$;

-- Official ranking view: only verified/published match ratings contribute to official ranking.
create or replace view public.competition_player_rating_summary as
select r.tournament_id,max(r.competition_id) competition_id,r.tournament_player_id,max(p.player_name) player_name,max(p.team_id) team_id,
 count(*) filter(where r.eligible and v.verification_status in ('VERIFIED','PUBLISHED'))::int rated_appearances,
 coalesce(sum(r.minutes_played) filter(where r.eligible and v.verification_status in ('VERIFIED','PUBLISHED')),0)::int rated_minutes,
 round(avg(r.final_rating) filter(where r.eligible and v.verification_status in ('VERIFIED','PUBLISHED')),2) average_rating,
 max(r.final_rating) filter(where r.eligible and v.verification_status in ('VERIFIED','PUBLISHED')) highest_rating,
 count(distinct a.id) filter(where a.tournament_player_id=r.tournament_player_id and a.award_type='motm' and a.is_verified)::int motm_awards,
 max(r.rating_version)::int rating_version
from public.player_match_ratings r
left join public.player_match_records p on p.match_id=r.match_id and p.tournament_player_id=r.tournament_player_id
left join public.match_verifications v on v.match_id=r.match_id
left join public.match_player_awards a on a.match_id=r.match_id and a.tournament_player_id=r.tournament_player_id
group by r.tournament_id,r.tournament_player_id;

-- RLS and execution security.
alter table public.tournament_verification_settings enable row level security;
alter table public.match_verifications enable row level security;
alter table public.match_verification_issues enable row level security;
alter table public.match_verification_signoffs enable row level security;
alter table public.match_verification_revisions enable row level security;

create policy phase10_settings_read on public.tournament_verification_settings for select to authenticated using(private.can_manage_tournament(tournament_id) or private.current_user_is_admin());
create policy phase10_settings_manage on public.tournament_verification_settings for all to authenticated using(private.can_manage_tournament(tournament_id) or private.current_user_is_admin()) with check(private.can_manage_tournament(tournament_id) or private.current_user_is_admin());
create policy phase10_verification_read on public.match_verifications for select to authenticated using(private.phase5_can_read_match(match_id));
create policy phase10_issue_read on public.match_verification_issues for select to authenticated using(private.phase5_can_read_match(match_id));
create policy phase10_signoff_read on public.match_verification_signoffs for select to authenticated using(private.phase5_can_read_match(match_id));
create policy phase10_revision_read on public.match_verification_revisions for select to authenticated using(private.phase5_can_read_match(match_id));

revoke all on public.match_verifications,public.match_verification_issues,public.match_verification_signoffs,public.match_verification_revisions from anon;
revoke insert,update,delete on public.match_verifications,public.match_verification_issues,public.match_verification_signoffs,public.match_verification_revisions from authenticated;

revoke all on function public.reconcile_match_for_verification(text),public.start_match_verification_review(text,integer),public.signoff_match_verification(text,text,integer,text),public.verify_match_record(text,integer),public.publish_verified_match(text,integer),public.open_verified_match_correction(text,text,integer),public.get_match_verification_diagnostics(text) from public,anon;
grant execute on function public.reconcile_match_for_verification(text),public.start_match_verification_review(text,integer),public.signoff_match_verification(text,text,integer,text),public.verify_match_record(text,integer),public.publish_verified_match(text,integer),public.open_verified_match_correction(text,text,integer),public.get_match_verification_diagnostics(text) to authenticated;
grant execute on function public.get_public_match_verification(text) to anon,authenticated;

-- Realtime review state without exposing private tables publicly through SELECT grants.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_verifications') then alter publication supabase_realtime add table public.match_verifications; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_verification_issues') then alter publication supabase_realtime add table public.match_verification_issues; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_verification_signoffs') then alter publication supabase_realtime add table public.match_verification_signoffs; end if;
end $$;

-- Phase 10 final document-type constraint expansion.
alter table public.official_documents drop constraint if exists official_documents_document_type_check;
alter table public.official_documents add constraint official_documents_document_type_check check (
  document_type = any(array[
    'OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING',
    'MATCH_REPORT','STATISTICS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE'
  ]::text[])
);
