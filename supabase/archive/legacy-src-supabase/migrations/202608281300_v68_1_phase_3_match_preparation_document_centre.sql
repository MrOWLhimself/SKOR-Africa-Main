-- V68.1 Phase 3: match preparation + matchday document centre

create table if not exists public.match_document_submissions (
  id uuid primary key default gen_random_uuid(),
  competition_id text,
  tournament_id text not null,
  match_id text not null references public.matches(id) on delete cascade,
  document_type text not null,
  storage_path text not null,
  original_filename text,
  mime_type text,
  file_size bigint,
  status text not null default 'UPLOADED',
  submitted_by uuid default auth.uid(),
  submitted_at timestamptz not null default now(),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  constraint match_document_submissions_type_ck check (document_type in (
    'OFFICIAL_MATCH_SHEET','REFEREE_MATCH_REPORT','INCIDENT_REPORT','SCORE_SHEET','SUBSTITUTION_RECORD','MATCH_ANALYSIS_DOCUMENT'
  )),
  constraint match_document_submissions_status_ck check (status in ('UPLOADED','ACCEPTED','REJECTED','SUPERSEDED'))
);

create index if not exists match_document_submissions_match_idx
  on public.match_document_submissions(match_id, document_type, submitted_at desc);

alter table public.match_document_submissions enable row level security;

drop policy if exists match_document_submissions_read on public.match_document_submissions;
create policy match_document_submissions_read on public.match_document_submissions
for select to authenticated
using (
  private.can_manage_tournament(tournament_id)
  or exists (
    select 1 from public.matches m
    where m.id = match_id
      and (private.can_manage_team(m.home_team_id) or private.can_manage_team(m.away_team_id))
  )
  or exists (
    select 1 from public.match_assignments a
    where a.match_id = match_id
      and (a.user_id = auth.uid()::text or lower(a.user_email) = lower(coalesce(auth.jwt()->>'email','')))
      and lower(coalesce(a.status,'')) not in ('declined','revoked','replaced')
  )
);

drop policy if exists match_document_submissions_write on public.match_document_submissions;
create policy match_document_submissions_write on public.match_document_submissions
for insert to authenticated
with check (
  private.can_manage_tournament(tournament_id)
  or exists (
    select 1 from public.matches m
    where m.id = match_id
      and (private.can_manage_team(m.home_team_id) or private.can_manage_team(m.away_team_id))
  )
  or exists (
    select 1 from public.match_assignments a
    where a.match_id = match_id
      and (a.user_id = auth.uid()::text or lower(a.user_email) = lower(coalesce(auth.jwt()->>'email','')))
      and lower(coalesce(a.status,'')) not in ('declined','revoked','replaced')
  )
);

drop policy if exists match_document_submissions_manage on public.match_document_submissions;
create policy match_document_submissions_manage on public.match_document_submissions
for update to authenticated
using (private.can_manage_tournament(tournament_id))
with check (private.can_manage_tournament(tournament_id));

create or replace function public.get_match_preparation_status(p_match_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_match public.matches%rowtype;
  v_home_status text;
  v_away_status text;
  v_official_count integer := 0;
  v_referee_count integer := 0;
  v_sheet_count integer := 0;
  v_can_manage boolean := false;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then raise exception 'Match not found'; end if;

  v_can_manage := private.can_manage_tournament(v_match.tournament_id)
    or private.can_manage_team(v_match.home_team_id)
    or private.can_manage_team(v_match.away_team_id)
    or exists (
      select 1 from public.match_assignments a
      where a.match_id=p_match_id
        and (a.user_id=auth.uid()::text or lower(a.user_email)=lower(coalesce(auth.jwt()->>'email','')))
        and lower(coalesce(a.status,'')) not in ('declined','revoked','replaced')
    );
  if not v_can_manage then raise exception 'Not authorized to view match preparation'; end if;

  select upper(status) into v_home_status
  from public.match_lineup_submissions
  where match_id=p_match_id and team_id=v_match.home_team_id
  order by updated_at desc nulls last, submitted_at desc nulls last
  limit 1;

  select upper(status) into v_away_status
  from public.match_lineup_submissions
  where match_id=p_match_id and team_id=v_match.away_team_id
  order by updated_at desc nulls last, submitted_at desc nulls last
  limit 1;

  select count(*), count(*) filter (where upper(role) in ('REFEREE','CENTRE_REFEREE'))
  into v_official_count, v_referee_count
  from public.match_assignments
  where match_id=p_match_id
    and lower(coalesce(status,'')) not in ('declined','revoked','replaced');

  select count(*) into v_sheet_count
  from public.official_documents
  where match_id=p_match_id and document_type='OFFICIAL_MATCH_SHEET' and status='CURRENT';

  return jsonb_build_object(
    'match_id',p_match_id,
    'match_status',v_match.status,
    'home_lineup_status',coalesce(v_home_status,'NOT_SUBMITTED'),
    'away_lineup_status',coalesce(v_away_status,'NOT_SUBMITTED'),
    'home_lineup_ready',coalesce(v_home_status,'') in ('LOCKED','MATCH_STARTED','FINALIZED'),
    'away_lineup_ready',coalesce(v_away_status,'') in ('LOCKED','MATCH_STARTED','FINALIZED'),
    'officials_assigned',v_official_count,
    'referee_assigned',v_referee_count > 0,
    'official_match_sheet_generated',v_sheet_count > 0,
    'ready_to_start',
      coalesce(v_home_status,'') in ('LOCKED','MATCH_STARTED','FINALIZED')
      and coalesce(v_away_status,'') in ('LOCKED','MATCH_STARTED','FINALIZED')
      and v_referee_count > 0
      and v_sheet_count > 0
  );
end;
$function$;

revoke all on function public.get_match_preparation_status(text) from public, anon;
grant execute on function public.get_match_preparation_status(text) to authenticated, service_role;

-- Extend the official-document registry with the two Phase 3 operational document types.
create or replace function public.register_official_document(
  p_document_type text,p_tournament_id text,p_match_id text,p_storage_path text,p_source_hash text,
  p_source_snapshot jsonb default '{}'::jsonb,p_metadata jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_t public.tournaments%rowtype; v_match public.matches%rowtype; v_version integer; v_code text;
  v_doc public.official_documents%rowtype; vrev integer; v_verified boolean:=false;
  v_requested_status text:=upper(coalesce(p_metadata->>'document_status','FINAL'));
  v_managed_locked_count integer:=0; v_imported_team_count integer:=0; v_validated_crawl boolean:=false;
begin
  if p_document_type not in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING','MATCH_REPORT','STATISTICS_REPORT','ADVANCED_MATCH_ANALYSIS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE','SUBSTITUTION_RECORD','MATCH_ANALYSIS_DOCUMENT') then raise exception 'Unsupported document type'; end if;
  select * into v_t from public.tournaments where id=p_tournament_id; if not found then raise exception 'Tournament not found'; end if;
  if not private.phase4_can_generate_document(p_tournament_id,p_match_id) then raise exception 'You cannot generate documents for this competition'; end if;
  if p_match_id is not null then
    select * into v_match from public.matches where id=p_match_id and tournament_id=p_tournament_id;
    if not found then raise exception 'Match does not belong to this tournament'; end if;
    select current_revision into vrev from public.match_verifications where match_id=p_match_id;
    v_verified:=exists(select 1 from public.match_verifications where match_id=p_match_id and verification_status in('VERIFIED','PUBLISHED'));
  end if;
  if p_document_type='OFFICIAL_MATCH_SHEET' and p_match_id is not null then
    select count(*) into v_managed_locked_count from public.match_lineup_submissions s where s.match_id=p_match_id and upper(s.status) in('LOCKED','MATCH_STARTED','FINALIZED');
    if v_managed_locked_count<2 then
      v_validated_crawl:=v_verified and exists(select 1 from public.match_result_submissions rs where rs.match_id=p_match_id and rs.status='VALIDATED' and (rs.submission_type='CRAWLED_RESULT' or rs.source_id is not null));
      select count(distinct mlp.team_id) into v_imported_team_count from public.match_lineup_players mlp where mlp.match_id=p_match_id and mlp.team_id in(v_match.home_team_id,v_match.away_team_id);
      if not(v_validated_crawl and v_imported_team_count=2) then raise exception 'Both Phase 3 lineups must be locked, or both imported lineups must be present for a validated crawled match'; end if;
    end if;
  end if;
  if p_document_type='VERIFICATION_CERTIFICATE' and p_match_id is not null and not v_verified then raise exception 'Verified match required for Verification Certificate'; end if;
  if p_document_type in('MATCH_REPORT','STATISTICS_REPORT','ADVANCED_MATCH_ANALYSIS_REPORT') and p_match_id is not null and not v_verified and v_requested_status<>'PROVISIONAL' then raise exception 'Verified match required for final document. Generate a PROVISIONAL version before verification.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_document_type||':'||p_tournament_id||':'||coalesce(p_match_id,'')));
  select coalesce(max(version),0)+1 into v_version from public.official_documents where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id;
  update public.official_documents set status='SUPERSEDED',superseded_at=now(),updated_at=now() where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id and status='CURRENT';
  loop v_code:=private.phase4_document_code(); exit when not exists(select 1 from public.official_documents where verification_code=v_code); end loop;
  insert into public.official_documents(document_type,competition_id,tournament_id,match_id,version,storage_path,generated_by,verification_code,status,source_hash,source_snapshot,metadata,verification_revision,publication_status,checksum_sha256)
  values(p_document_type,coalesce(v_match.competition_id,v_t.competition_id,v_t.id),p_tournament_id,p_match_id,v_version,p_storage_path,auth.uid(),v_code,'CURRENT',p_source_hash,coalesce(p_source_snapshot,'{}'::jsonb),coalesce(p_metadata,'{}'::jsonb),vrev,case when v_verified and exists(select 1 from public.match_verifications where match_id=p_match_id and verification_status='PUBLISHED') then 'PUBLIC' else 'PRIVATE' end,p_source_hash)
  returning * into v_doc;
  return jsonb_build_object('id',v_doc.id,'version',v_doc.version,'verification_code',v_doc.verification_code,'status',v_doc.status,'generated_at',v_doc.generated_at,'storage_path',v_doc.storage_path,'verification_revision',v_doc.verification_revision,'checksum_sha256',v_doc.checksum_sha256,'document_status',coalesce(v_doc.metadata->>'document_status',case when v_verified then 'FINAL' else 'PROVISIONAL' end));
end;
$function$;
