-- Phase 10 follow-up hardening applied after the core verification migration.
-- Keeps revision audit, final document types and the publication document gate in source parity with production.

alter table public.official_documents drop constraint if exists official_documents_document_type_check;
alter table public.official_documents add constraint official_documents_document_type_check check (
  document_type = any(array[
    'OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING',
    'MATCH_REPORT','STATISTICS_REPORT','REFEREE_MATCH_REPORT','MATCH_OFFICIALS_SHEET','INCIDENT_REPORT','VERIFICATION_CERTIFICATE'
  ]::text[])
);

create or replace function private.phase10_audit_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb; o jsonb; mid text; tid text; eid text; act text; begin
 n:=case when tg_op='DELETE' then null else to_jsonb(new) end;
 o:=case when tg_op='INSERT' then null else to_jsonb(old) end;
 mid:=coalesce(n->>'match_id',o->>'match_id'); tid:=coalesce(n->>'tournament_id',o->>'tournament_id'); eid:=coalesce(n->>'id',o->>'id',mid);
 act:=case tg_table_name
  when 'match_verifications' then 'MATCH_VERIFICATION_'||coalesce(n->>'verification_status',o->>'verification_status',tg_op)
  when 'match_verification_signoffs' then 'MATCH_SIGNOFF_'||coalesce(n->>'status',o->>'status',tg_op)
  when 'match_verification_issues' then 'VERIFICATION_ISSUE_'||coalesce(n->>'status',o->>'status',tg_op)
  when 'match_verification_revisions' then 'VERIFICATION_REVISION_'||coalesce(n->>'status',o->>'status',tg_op)
  else 'PHASE10_'||tg_op end;
 insert into public.audit_logs(action_type,entity_type,entity_id,tournament_id,match_id,performed_by,performed_by_role,old_value,new_value,summary)
 values(act,tg_table_name,eid,tid,mid,auth.uid(),'phase10',o,n,'Phase 10 verification/publication change');
 return coalesce(new,old);
end $$;

drop trigger if exists trg_phase10_audit_verifications on public.match_verifications;
create trigger trg_phase10_audit_verifications after insert or update or delete on public.match_verifications for each row execute function private.phase10_audit_change();
drop trigger if exists trg_phase10_audit_signoffs on public.match_verification_signoffs;
create trigger trg_phase10_audit_signoffs after insert or update or delete on public.match_verification_signoffs for each row execute function private.phase10_audit_change();
drop trigger if exists trg_phase10_audit_issues on public.match_verification_issues;
create trigger trg_phase10_audit_issues after insert or update or delete on public.match_verification_issues for each row execute function private.phase10_audit_change();
drop trigger if exists trg_phase10_audit_revisions on public.match_verification_revisions;
create trigger trg_phase10_audit_revisions after insert or update or delete on public.match_verification_revisions for each row execute function private.phase10_audit_change();

create or replace function private.phase10_refresh_document_state()
returns trigger language plpgsql security definer set search_path='' as $$
declare mid text; v public.match_verifications%rowtype; cfg public.tournament_verification_settings%rowtype; missing int; begin
 mid:=coalesce(new.match_id,old.match_id); if mid is null then return coalesce(new,old); end if;
 select * into v from public.match_verifications where match_id=mid; if not found then return coalesce(new,old); end if;
 cfg:=private.phase10_settings(v.tournament_id);
 select count(*) into missing from unnest(cfg.required_documents) req where not exists(
   select 1 from public.official_documents d where d.match_id=mid and d.verification_revision=v.current_revision and d.document_type=req and d.status='CURRENT'
 );
 update public.match_verifications set documents_generated=(missing=0),updated_at=now() where match_id=mid;
 return coalesce(new,old);
end $$;

drop trigger if exists trg_phase10_document_state on public.official_documents;
create trigger trg_phase10_document_state after insert or update on public.official_documents for each row execute function private.phase10_refresh_document_state();

create or replace function public.publish_verified_match(p_match_id text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.match_verifications%rowtype; cfg public.tournament_verification_settings%rowtype; missing text[]; begin
 if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 select * into v from public.match_verifications where match_id=p_match_id for update;
 if not found or v.verification_status<>'VERIFIED' then raise exception 'Match must be VERIFIED before publication'; end if;
 if p_expected_revision<>v.current_revision then raise exception 'REVISION_CONFLICT'; end if;
 cfg:=private.phase10_settings(v.tournament_id);
 select array_agg(req) into missing from unnest(cfg.required_documents) req where not exists(
   select 1 from public.official_documents d where d.match_id=p_match_id and d.verification_revision=v.current_revision and d.document_type=req and d.status='CURRENT'
 );
 if coalesce(array_length(missing,1),0)>0 then raise exception 'REQUIRED_DOCUMENTS_MISSING: %',array_to_string(missing,', '); end if;
 update public.match_verification_revisions set status='SUPERSEDED',superseded_at=now() where match_id=p_match_id and revision<>v.current_revision and status='PUBLISHED';
 update public.match_verification_revisions set status='PUBLISHED',published_by=auth.uid(),published_at=now() where match_id=p_match_id and revision=v.current_revision;
 update public.match_verifications set verification_status='PUBLISHED',published_at=now(),published_by=auth.uid(),documents_generated=true,updated_at=now() where match_id=p_match_id;
 update public.matches set publication_status='PUBLISHED',publication_revision=v.current_revision,updated_at=now() where id=p_match_id;
 update public.player_match_ratings set publication_status='FINAL' where match_id=p_match_id and status='CURRENT';
 update public.official_documents set publication_status='PUBLIC' where match_id=p_match_id and verification_revision=v.current_revision and status='CURRENT';
 return jsonb_build_object('match_id',p_match_id,'status','PUBLISHED','revision',v.current_revision);
end $$;
