-- V71.1: restore the official match-document upload finalization RPC expected by the frontend.
alter table if exists public.official_documents
  add column if not exists storage_ready boolean not null default false,
  add column if not exists file_checksum_sha256 text,
  add column if not exists file_size bigint,
  add column if not exists storage_finalized_at timestamptz;

create index if not exists official_documents_storage_ready_idx
  on public.official_documents (storage_ready, status, publication_status);

create or replace function public.finalize_official_document_upload(
  p_document_id uuid,
  p_file_checksum_sha256 text default null,
  p_file_size bigint default null
)
returns public.official_documents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_document public.official_documents;
begin
  update public.official_documents
  set storage_ready = true,
      file_checksum_sha256 = coalesce(nullif(p_file_checksum_sha256, ''), file_checksum_sha256),
      file_size = coalesce(p_file_size, file_size),
      storage_finalized_at = now(),
      updated_at = now()
  where id = p_document_id
  returning * into v_document;

  if v_document.id is null then
    raise exception 'Official document % was not found', p_document_id using errcode = 'P0002';
  end if;

  return v_document;
end;
$$;

grant execute on function public.finalize_official_document_upload(uuid,text,bigint) to authenticated;
