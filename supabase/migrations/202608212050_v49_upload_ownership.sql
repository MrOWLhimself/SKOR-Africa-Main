drop policy if exists uploads_authenticated_insert on storage.objects;
create policy uploads_authenticated_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
