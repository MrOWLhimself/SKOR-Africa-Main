-- "Upload the photo from this page" was shown to every player adding their own photo (club join,
-- photo gate) and to fans posting photos in a Fan League. Since v349 image uploads go through the media
-- library into the skor-media bucket (<uid>/library/<sha256>), but skor_add_my_player_photo and
-- skor_fl_post_create only accepted public/uploads/<uid>/ URLs.
--
-- Fix: private.is_own_upload(url) accepts the caller's own folder in either public bucket (uploads or
-- skor-media), still refusing other users' folders, other buckets and "..". Both functions use it.
--
-- Rollback: execute the old definitions stored in audit_logs (OWN_UPLOAD_CHECK_FIXED, old_value) and
--   drop function private.is_own_upload(text).

create or replace function private.is_own_upload(p_url text) returns boolean language sql stable set search_path to '' as $f$
  select p_url is not null and auth.uid() is not null and p_url !~ '\.\.'
    and (left(p_url, length('https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/' || auth.uid()::text || '/'))
           = 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/' || auth.uid()::text || '/'
      or left(p_url, length('https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/skor-media/' || auth.uid()::text || '/'))
           = 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/skor-media/' || auth.uid()::text || '/')
$f$;
revoke all on function private.is_own_upload(text) from public, anon, authenticated;

do $$
declare fn text; d text; n text; old jsonb := '{}'::jsonb;
begin
  foreach fn in array array['public.skor_add_my_player_photo(text)', 'public.skor_fl_post_create(uuid,text,text,text,text,text,text)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    old := old || jsonb_build_object(fn, d);
    n := regexp_replace(d, 'left\((p_[a-z]+), length\(prefix\)\) <> prefix', 'not private.is_own_upload(\1)', 'g');
    if n = d or position('length(prefix)) <> prefix' in n) > 0 then raise exception '% did not match the expected text', fn; end if;
    execute n;
  end loop;
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('OWN_UPLOAD_CHECK_FIXED', 'system', 'skor_add_my_player_photo,skor_fl_post_create',
    'Accept the caller''s own media-library photos (skor-media bucket) for player photos and Fan League posts', old, '{}'::jsonb);
end $$;
