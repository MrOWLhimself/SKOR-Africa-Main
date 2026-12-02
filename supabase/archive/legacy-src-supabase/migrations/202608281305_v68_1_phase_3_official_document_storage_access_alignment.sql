-- V68.1 Phase 3: align official-documents bucket access with canonical document permissions.
drop policy if exists official_documents_storage_insert on storage.objects;
create policy official_documents_storage_insert on storage.objects
for insert to authenticated
with check (
  bucket_id='official-documents'
  and private.phase4_can_generate_document(
    split_part(name,'/',1),
    case when split_part(name,'/',2)='tournament' then null else nullif(split_part(name,'/',2),'') end
  )
);

drop policy if exists official_documents_storage_read on storage.objects;
create policy official_documents_storage_read on storage.objects
for select to authenticated
using (
  bucket_id='official-documents'
  and private.phase4_can_generate_document(
    split_part(name,'/',1),
    case when split_part(name,'/',2)='tournament' then null else nullif(split_part(name,'/',2),'') end
  )
);
