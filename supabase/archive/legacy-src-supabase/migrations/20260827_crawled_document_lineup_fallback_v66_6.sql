-- V66.6: allow verified crawled matches to use imported lineups for official documents
create or replace function public.get_official_locked_lineup(p_match_id text)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
  v_match public.matches%rowtype;
  v_can_read boolean;
  v_is_validated_crawl boolean := false;
begin
  select * into v_match from public.matches where id=p_match_id;
  if not found then return jsonb_build_object('match_id',p_match_id,'teams','[]'::jsonb); end if;
  v_can_read := private.phase3_can_review_lineup(p_match_id)
    or private.phase2_has_match_permission(p_match_id,'lineups.read_approved')
    or private.phase5_can_read_match(p_match_id);
  if not v_can_read then return jsonb_build_object('match_id',p_match_id,'teams','[]'::jsonb); end if;

  select jsonb_build_object('match_id',p_match_id,'teams',coalesce(jsonb_agg(jsonb_build_object(
    'team_id',s.team_id,'status',s.status,'version',s.current_version,
    'players',(select coalesce(jsonb_agg(to_jsonb(lp) order by lp.order_index),'[]'::jsonb)
               from public.match_lineup_players lp where lp.lineup_id=s.id::text)
  ) order by case when s.team_id=v_match.home_team_id then 0 when s.team_id=v_match.away_team_id then 1 else 2 end),'[]'::jsonb))
  into v_result
  from public.match_lineup_submissions s
  where s.match_id=p_match_id and upper(s.status) in('APPROVED','LOCKED','MATCH_STARTED','FINALIZED');
  if jsonb_array_length(coalesce(v_result->'teams','[]'::jsonb))>0 then return v_result; end if;

  v_is_validated_crawl := exists(select 1 from public.match_result_submissions rs
    where rs.match_id=p_match_id and rs.status='VALIDATED'
      and (rs.submission_type='CRAWLED_RESULT' or rs.source_id is not null))
    and exists(select 1 from public.match_verifications mv
      where mv.match_id=p_match_id and mv.verification_status in ('VERIFIED','PUBLISHED'));
  if not v_is_validated_crawl then return jsonb_build_object('match_id',p_match_id,'teams','[]'::jsonb); end if;

  select jsonb_build_object('match_id',p_match_id,'teams',coalesce(jsonb_agg(jsonb_build_object(
    'team_id',x.team_id,'status','IMPORTED_VERIFIED','version',1,'players',x.players
  ) order by case when x.team_id=v_match.home_team_id then 0 when x.team_id=v_match.away_team_id then 1 else 2 end),'[]'::jsonb))
  into v_result
  from (
    select mlp.team_id,jsonb_agg(jsonb_build_object(
      'id',mlp.id,'player_id',mlp.player_id,'team_player_id',mlp.team_player_id,
      'tournament_player_id',mlp.tournament_player_id,'display_name',coalesce(mlp.display_name,ml.player_name,mlp.player_id),
      'photo_url',mlp.photo_url,'position',mlp.position,'jersey_number',mlp.jersey_number,
      'is_starting',coalesce(mlp.is_starting,ml.is_starter,false),
      'is_substitute',coalesce(mlp.is_substitute,not coalesce(mlp.is_starting,ml.is_starter,false)),
      'is_captain',coalesce(mlp.is_captain,ml.is_captain,false),'is_goalkeeper',coalesce(mlp.is_goalkeeper,false),
      'order_index',coalesce(mlp.order_index,mlp.bench_order,999)
    ) order by coalesce(mlp.is_starting,ml.is_starter,false) desc,coalesce(mlp.order_index,mlp.bench_order,999),mlp.jersey_number nulls last,mlp.display_name) players
    from public.match_lineup_players mlp
    left join public.match_lineups ml on ml.id=mlp.lineup_id
    where mlp.match_id=p_match_id and mlp.team_id in(v_match.home_team_id,v_match.away_team_id)
    group by mlp.team_id
  ) x;
  return coalesce(v_result,jsonb_build_object('match_id',p_match_id,'teams','[]'::jsonb));
end;
$function$;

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
  if p_document_type not in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING','MATCH_REPORT','STATISTICS_REPORT','ADVANCED_MATCH_ANALYSIS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE') then raise exception 'Unsupported document type'; end if;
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
