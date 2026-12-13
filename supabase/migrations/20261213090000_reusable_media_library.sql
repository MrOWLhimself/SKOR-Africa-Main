-- Reuse public editorial images without copying files. Private document buckets are excluded.
create table if not exists public.media_library_metadata (
 object_id uuid primary key references storage.objects(id) on delete cascade,
 original_name text not null default '', alt_text text not null default '',
 caption text not null default '', credit text not null default '',
 original_sha256 text, updated_at timestamptz not null default now()
);
alter table public.media_library_metadata enable row level security;
revoke all on public.media_library_metadata from anon, authenticated;
create or replace function private.media_library_allowed(o storage.objects)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
 and o.bucket_id in ('uploads','skor-media','gatig-athlete-photos','graphics-assets','institution-public')
 and coalesce(o.metadata->>'mimetype','') like 'image/%'
 and o.name !~ '-t\.(webp|jpg)$'
 and (split_part(o.name,'/',1)=auth.uid()::text or o.owner_id=auth.uid()::text
      or coalesce(private.current_user_is_admin(),false) or private.newsroom_role() is not null)
$$;
create or replace function public.media_library_list(p_search text default '',p_bucket text default '',p_month text default '',p_tournament text default '',p_offset int default 0,p_limit int default 48)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in to browse media' using errcode='42501'; end if;
 with filtered as (
 select o.id,o.bucket_id as bucket,o.name as path,o.created_at,
 coalesce((o.metadata->>'size')::bigint,0) as bytes,o.metadata->>'mimetype' as mime_type,
 coalesce(nullif(m.original_name,''),regexp_replace(o.name,'^.*/','')) as filename,
 coalesce(m.alt_text,'') as alt_text,coalesce(m.caption,'') as caption,coalesce(m.credit,'') as credit,
 coalesce(m.original_sha256,'') as original_sha256,
 (split_part(o.name,'/',1)=auth.uid()::text or o.owner_id=auth.uid()::text or coalesce(private.current_user_is_admin(),false) or private.newsroom_role()='publisher') as can_edit,
 coalesce((select jsonb_agg(jsonb_build_object('tournament_id',g.tournament_id,'match_id',g.match_id,'competition_id',g.competition_id,'caption',g.caption,'source',g.source)) from public.skor_media g where g.storage_path=o.name and o.bucket_id='skor-media' or g.source_ref like o.id::text||':%'),'[]') as galleries
 from storage.objects o left join public.media_library_metadata m on m.object_id=o.id
 where private.media_library_allowed(o)
 and (p_bucket='' or o.bucket_id=p_bucket)
 and (p_month='' or to_char(o.created_at at time zone 'Africa/Lagos','YYYY-MM')=p_month)
 and (p_search='' or strpos(lower(o.name||' '||coalesce(m.original_name,'')||' '||coalesce(m.caption,'')||' '||coalesce(m.credit,'')),lower(left(p_search,200)))>0)
 and (p_tournament='' or exists(select 1 from public.skor_media g where g.tournament_id=p_tournament and ((g.storage_path=o.name and o.bucket_id='skor-media') or g.source_ref like o.id::text||':%')))
 ), page as (select * from filtered order by created_at desc,id desc offset greatest(p_offset,0) limit least(greatest(p_limit,1),500))
 select jsonb_build_object('items',coalesce((select jsonb_agg(page order by created_at desc,id desc) from page),'[]'),'total',(select count(*) from filtered),'bytes',(select coalesce(sum(bytes),0) from filtered)) into result;
 return result;
end $$;
create or replace function public.media_library_save(p_object_id uuid,p_metadata jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare o storage.objects;
begin
 select * into o from storage.objects where id=p_object_id;
 if o.id is null or not coalesce(private.media_library_allowed(o),false)
 or not (split_part(o.name,'/',1)=auth.uid()::text or o.owner_id=auth.uid()::text or coalesce(private.current_user_is_admin(),false) or private.newsroom_role()='publisher') then raise exception 'You cannot edit this file' using errcode='42501'; end if;
 insert into public.media_library_metadata(object_id,original_name,alt_text,caption,credit,original_sha256)
 values(o.id,left(coalesce(p_metadata->>'original_name',''),250),left(coalesce(p_metadata->>'alt_text',''),500),left(coalesce(p_metadata->>'caption',''),300),left(coalesce(p_metadata->>'credit',''),120),case when p_metadata->>'original_sha256' ~ '^[a-f0-9]{64}$' then p_metadata->>'original_sha256' end)
 on conflict(object_id) do update set original_name=excluded.original_name,alt_text=excluded.alt_text,caption=excluded.caption,credit=excluded.credit,original_sha256=coalesce(media_library_metadata.original_sha256,excluded.original_sha256),updated_at=now();
end $$;
create or replace function public.media_library_find(p_bucket text,p_path text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o storage.objects;
begin
 select * into o from storage.objects where bucket_id=p_bucket and name=p_path;
 if o.id is null or not coalesce(private.media_library_allowed(o),false) then return null; end if;
 return jsonb_build_object('id',o.id,'bucket',o.bucket_id,'path',o.name,'bytes',o.metadata->>'size');
end $$;
create or replace function public.media_library_attach(p_object_id uuid,p_scope jsonb,p_caption text default '',p_credit text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare o storage.objects; t text:=nullif(p_scope->>'tournament_id',''); c text:=nullif(p_scope->>'competition_id','');
 m text:=nullif(p_scope->>'match_id',''); cl text:=nullif(p_scope->>'club_id',''); ref text; new_id uuid; u text;
begin
 if not coalesce(private.skor_media_can_manage(m,t,c,cl),false) then raise exception 'You cannot add media here' using errcode='42501'; end if;
 select * into o from storage.objects where id=p_object_id;
 if o.id is null or not coalesce(private.media_library_allowed(o),false) then raise exception 'Photo unavailable' using errcode='42501'; end if;
 if m is not null then select coalesce(t,matches.tournament_id),coalesce(c,matches.competition_id) into t,c from public.matches where id=m; end if;
 if t is not null and c is null then select competition_id into c from public.tournaments where id=t; end if;
 ref:=o.id::text||':'||md5(jsonb_build_array(m,t,c,cl)::text);
 -- Public bucket path segments are encoded by the browser for use in URLs.
 u:='https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/'||o.bucket_id||'/'||o.name;
 select id into new_id from public.skor_media where (source='library' and source_ref=ref)
 or (storage_path=o.name and o.bucket_id='skor-media' and match_id is not distinct from m and tournament_id is not distinct from t and competition_id is not distinct from c and club_id is not distinct from cl) limit 1;
 if new_id is not null then return jsonb_build_object('id',new_id,'reused',true); end if;
 insert into public.skor_media(kind,url,caption,credit,tournament_id,competition_id,match_id,club_id,source,source_ref)
 values('photo',u,left(p_caption,300),left(p_credit,120),t,c,m,cl,'library',ref)
 on conflict(source,source_ref) where source_ref is not null do update set source_ref=excluded.source_ref returning id into new_id;
 return jsonb_build_object('id',new_id,'reused',false);
end $$;
revoke all on function public.media_library_list(text,text,text,text,int,int),public.media_library_save(uuid,jsonb),public.media_library_find(text,text),public.media_library_attach(uuid,jsonb,text,text) from public,anon;
grant execute on function public.media_library_list(text,text,text,text,int,int),public.media_library_save(uuid,jsonb),public.media_library_find(text,text),public.media_library_attach(uuid,jsonb,text,text) to authenticated;
