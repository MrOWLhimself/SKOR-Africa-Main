-- Retain captions and credits for imported and directly uploaded gallery photos.
insert into public.media_library_metadata(object_id,original_name,caption,credit)
select distinct on(o.id) o.id,regexp_replace(o.name,'^.*/',''),coalesce(g.caption,''),coalesce(g.credit,'')
from storage.objects o join public.skor_media g on o.bucket_id='skor-media' and o.name=g.storage_path
order by o.id,g.created_at desc
on conflict(object_id) do nothing;
create index if not exists skor_media_library_path on public.skor_media(storage_path) where storage_path is not null;
