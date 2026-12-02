-- SKOR Africa Phase 4: Official documents, PDF versioning and verification

create extension if not exists pgcrypto;

create table if not exists public.official_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in (
    'OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD',
    'SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING'
  )),
  competition_id text,
  tournament_id text,
  match_id text,
  version integer not null check (version > 0),
  storage_path text not null unique,
  generated_by uuid not null,
  generated_at timestamptz not null default now(),
  verification_code text not null unique,
  status text not null default 'CURRENT' check (status in ('CURRENT','SUPERSEDED')),
  source_hash text not null,
  source_snapshot jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists official_documents_version_ux
  on public.official_documents(document_type, coalesce(tournament_id,''), coalesce(match_id,''), version);
create index if not exists official_documents_match_idx on public.official_documents(match_id, document_type, version desc);
create index if not exists official_documents_tournament_idx on public.official_documents(tournament_id, document_type, version desc);
create index if not exists official_documents_verify_idx on public.official_documents(verification_code);
create index if not exists official_documents_current_idx on public.official_documents(tournament_id, match_id, document_type) where status='CURRENT';

create table if not exists public.document_templates (
  id uuid primary key default gen_random_uuid(),
  competition_id text,
  tournament_id text not null,
  document_type text not null check (document_type in (
    'OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD',
    'SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING'
  )),
  template_config jsonb not null default '{}'::jsonb,
  logo_config jsonb not null default '{}'::jsonb,
  sponsor_config jsonb not null default '{}'::jsonb,
  layout_config jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tournament_id, document_type)
);

create table if not exists public.document_verification_logs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.official_documents(id) on delete cascade,
  verification_code text not null,
  verified_at timestamptz not null default now(),
  ip_hash text,
  user_agent text
);
create index if not exists document_verification_logs_document_idx on public.document_verification_logs(document_id, verified_at desc);

alter table public.official_documents enable row level security;
alter table public.document_templates enable row level security;
alter table public.document_verification_logs enable row level security;

-- Direct document rows stay private. Authorized reads and writes go through Phase 4 RPCs.
revoke all on public.official_documents from anon, authenticated;
revoke all on public.document_verification_logs from anon, authenticated;
grant select, insert, update on public.document_templates to authenticated;

create policy document_templates_manage on public.document_templates
for all to authenticated
using (private.can_manage_tournament(tournament_id) or private.current_user_is_admin())
with check (private.can_manage_tournament(tournament_id) or private.current_user_is_admin());

create or replace function private.phase4_can_generate_document(p_tournament_id text, p_match_id text default null)
returns boolean
language sql
stable security definer
set search_path=''
as $$
  select auth.uid() is not null and (
    private.current_user_is_admin()
    or (p_match_id is not null and private.phase2_has_match_permission(p_match_id,'documents.generate'))
    or private.can_manage_tournament(p_tournament_id)
    or exists (
      select 1 from public.tournaments t
      where t.id=p_tournament_id
        and t.competition_id is not null
        and private.phase2_has_competition_permission(t.competition_id,'documents.generate')
    )
  );
$$;

create or replace function private.phase4_document_code()
returns text
language sql
volatile security definer
set search_path=''
as $$
  select 'SKR-' || upper(substr(encode(extensions.gen_random_bytes(10),'hex'),1,16));
$$;

create or replace function public.register_official_document(
  p_document_type text,
  p_tournament_id text,
  p_match_id text,
  p_storage_path text,
  p_source_hash text,
  p_source_snapshot jsonb default '{}'::jsonb,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_t public.tournaments%rowtype;
  v_match public.matches%rowtype;
  v_version integer;
  v_code text;
  v_doc public.official_documents%rowtype;
begin
  if p_document_type not in ('OFFICIAL_MATCH_SHEET','TEAM_LIST','PLAYER_LIST','MEMBERSHIP_CARD','SCORE_SHEET','FIXTURE_LIST','LEADERBOARD','PLAYER_RANKING') then
    raise exception 'Unsupported document type';
  end if;
  select * into v_t from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;
  if not private.phase4_can_generate_document(p_tournament_id,p_match_id) then raise exception 'You cannot generate documents for this competition'; end if;

  if p_match_id is not null then
    select * into v_match from public.matches where id=p_match_id and tournament_id=p_tournament_id;
    if not found then raise exception 'Match does not belong to this tournament'; end if;
  end if;

  if p_document_type='OFFICIAL_MATCH_SHEET' then
    if p_match_id is null then raise exception 'Official Match Sheet requires a match'; end if;
    if (select count(*) from public.match_lineup_submissions s where s.match_id=p_match_id and upper(s.status) in ('LOCKED','MATCH_STARTED','FINALIZED')) < 2 then
      raise exception 'Both Phase 3 lineups must be locked before an Official Match Sheet can be generated';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_document_type || ':' || p_tournament_id || ':' || coalesce(p_match_id,'')));
  select coalesce(max(version),0)+1 into v_version
  from public.official_documents
  where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id;

  update public.official_documents
    set status='SUPERSEDED', updated_at=now()
    where document_type=p_document_type and tournament_id=p_tournament_id and match_id is not distinct from p_match_id and status='CURRENT';

  loop
    v_code:=private.phase4_document_code();
    exit when not exists(select 1 from public.official_documents where verification_code=v_code);
  end loop;

  insert into public.official_documents(
    document_type,competition_id,tournament_id,match_id,version,storage_path,generated_by,verification_code,status,source_hash,source_snapshot,metadata
  ) values (
    p_document_type,coalesce(v_match.competition_id,v_t.competition_id,v_t.id),p_tournament_id,p_match_id,v_version,p_storage_path,auth.uid(),v_code,'CURRENT',p_source_hash,coalesce(p_source_snapshot,'{}'::jsonb),coalesce(p_metadata,'{}'::jsonb)
  ) returning * into v_doc;

  return jsonb_build_object('id',v_doc.id,'version',v_doc.version,'verification_code',v_doc.verification_code,'status',v_doc.status,'generated_at',v_doc.generated_at,'storage_path',v_doc.storage_path);
end;
$$;

create or replace function public.list_official_documents(p_tournament_id text, p_match_id text default null, p_document_type text default null)
returns table(id uuid,document_type text,competition_id text,tournament_id text,match_id text,version integer,storage_path text,generated_at timestamptz,verification_code text,status text,source_hash text,metadata jsonb)
language plpgsql
stable security definer
set search_path=''
as $$
begin
  if not private.phase4_can_generate_document(p_tournament_id,p_match_id) then raise exception 'You cannot view these documents'; end if;
  return query
  select d.id,d.document_type,d.competition_id,d.tournament_id,d.match_id,d.version,d.storage_path,d.generated_at,d.verification_code,d.status,d.source_hash,d.metadata
  from public.official_documents d
  where d.tournament_id=p_tournament_id
    and (p_match_id is null or d.match_id=p_match_id)
    and (p_document_type is null or d.document_type=p_document_type)
  order by d.generated_at desc;
end;
$$;

create or replace function public.verify_official_document(p_code text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare d public.official_documents%rowtype; t public.tournaments%rowtype; m public.matches%rowtype;
begin
  select * into d from public.official_documents where verification_code=upper(trim(p_code));
  if not found then return jsonb_build_object('valid',false); end if;
  select * into t from public.tournaments where id=d.tournament_id;
  if d.match_id is not null then select * into m from public.matches where id=d.match_id; end if;
  insert into public.document_verification_logs(document_id,verification_code) values(d.id,d.verification_code);
  return jsonb_build_object(
    'valid',true,
    'document_type',d.document_type,
    'competition',coalesce(t.name,''),
    'match',case when d.match_id is null then null else jsonb_build_object('id',m.id,'home_team',m.home_team_name,'away_team',m.away_team_name,'date',m.match_date) end,
    'version',d.version,
    'generated_at',d.generated_at,
    'status',d.status,
    'verification_code',d.verification_code
  );
end;
$$;

revoke all on function public.register_official_document(text,text,text,text,text,jsonb,jsonb) from public;
grant execute on function public.register_official_document(text,text,text,text,text,jsonb,jsonb) to authenticated;
revoke all on function public.list_official_documents(text,text,text) from public;
grant execute on function public.list_official_documents(text,text,text) to authenticated;
grant execute on function public.verify_official_document(text) to anon, authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('official-documents','official-documents',false,15728640,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists official_documents_storage_insert on storage.objects;
create policy official_documents_storage_insert on storage.objects
for insert to authenticated
with check (bucket_id='official-documents' and private.can_manage_tournament(split_part(name,'/',1)));

drop policy if exists official_documents_storage_read on storage.objects;
create policy official_documents_storage_read on storage.objects
for select to authenticated
using (bucket_id='official-documents' and private.can_manage_tournament(split_part(name,'/',1)));

drop policy if exists official_documents_storage_delete on storage.objects;
create policy official_documents_storage_delete on storage.objects
for delete to authenticated
using (bucket_id='official-documents' and private.current_user_is_admin());
