create table public.social_connections (
 platform text primary key check(platform in ('facebook','instagram')),
 account_id text not null, account_name text not null, token_cipher text not null,
 enabled boolean not null default false, auto_share boolean not null default false,
 connected_by uuid not null, connected_at timestamptz not null default now()
);
create table public.social_oauth_sessions (
 state_hash text primary key, user_id uuid not null, expires_at timestamptz not null,
 token_cipher text, consumed boolean not null default false
);
create table public.social_post_options (
 post_id text primary key references public.blog_posts(id) on delete cascade,
 options jsonb not null default '{}'::jsonb check(jsonb_typeof(options)='object')
);
create table public.social_publish_jobs (
 id uuid primary key default gen_random_uuid(), post_id text not null references public.blog_posts(id) on delete cascade,
 platform text not null check(platform in ('facebook','instagram')), account_id text not null,
 status text not null default 'queued' check(status in ('queued','processing','waiting','published','failed','uncertain','cancelled')),
 caption text not null, image_url text, image_alt text, article_url text not null,
 attempts integer not null default 0, available_at timestamptz not null default now(),
 claimed_at timestamptz, container_id text, remote_id text, remote_url text, error text,
 created_at timestamptz not null default now(), published_at timestamptz,
 unique(post_id,platform)
);
create index social_publish_jobs_due on public.social_publish_jobs(available_at) where status in ('queued','waiting');
alter table public.social_connections enable row level security;
alter table public.social_oauth_sessions enable row level security;
alter table public.social_post_options enable row level security;
alter table public.social_publish_jobs enable row level security;
revoke all on public.social_connections,public.social_oauth_sessions,public.social_post_options,public.social_publish_jobs from anon,authenticated;
grant all on public.social_connections,public.social_oauth_sessions,public.social_post_options,public.social_publish_jobs to service_role;
grant select on public.social_post_options,public.social_publish_jobs to authenticated;
create policy social_options_read on public.social_post_options for select to authenticated using(private.newsroom_role() in ('editor','publisher'));
create policy social_jobs_read on public.social_publish_jobs for select to authenticated using(private.newsroom_role() in ('editor','publisher'));

create function public.newsroom_save_social_post(p_id text,p_post jsonb,p_options jsonb) returns public.blog_posts
language plpgsql security definer set search_path='' as $$
declare r public.blog_posts; k text; o jsonb;
begin
 if auth.uid() is null or coalesce(private.newsroom_role(),'') not in ('editor','publisher') then raise exception 'Editor access required' using errcode='42501'; end if;
 if jsonb_typeof(p_options) <> 'object' then raise exception 'Invalid sharing options'; end if;
 for k,o in select * from jsonb_each(p_options) loop
  if k not in ('facebook','instagram') or jsonb_typeof(o)<>'object' or coalesce(o->>'mode','default') not in ('default','on','off') then raise exception 'Invalid platform options'; end if;
  if length(coalesce(o->>'caption',''))>2200 then raise exception 'Caption is too long'; end if;
 end loop;
 if p_id is null then
  r:=public.newsroom_save_post(null,p_post || '{"status":"Draft"}'::jsonb);
  p_id:=r.id;
 else
  perform 1 from public.blog_posts where id=p_id for update;
  if not found then raise exception 'Story not found'; end if;
 end if;
 insert into public.social_post_options(post_id,options) values(p_id,p_options) on conflict(post_id) do update set options=excluded.options;
 r:=public.newsroom_save_post(p_id,p_post);
 return r;
end $$;
revoke all on function public.newsroom_save_social_post(text,jsonb,jsonb) from public;
grant execute on function public.newsroom_save_social_post(text,jsonb,jsonb) to authenticated;

create function private.queue_story_social() returns trigger language plpgsql security definer set search_path='' as $$
declare c record; opts jsonb; opt jsonb; caption text; image text;
begin
 if lower(coalesce(new.status,''))<>'published' then
  update public.social_publish_jobs set status='cancelled',error='Article is no longer published' where post_id=new.id and status in ('queued','waiting');
  return new;
 end if;
 if tg_op='UPDATE' then if lower(coalesce(old.status,''))='published' then return new; end if; end if;
 select options into opts from public.social_post_options where post_id=new.id;
 for c in select * from public.social_connections where enabled loop
  opt:=coalesce(opts->c.platform,'{}'::jsonb);
  if coalesce(opt->>'mode','default')='off' or (coalesce(opt->>'mode','default')='default' and not c.auto_share) then continue; end if;
  caption:=coalesce(nullif(trim(opt->>'caption'),''),new.title || case when nullif(new.excerpt,'') is not null then E'\n\n' || new.excerpt else '' end);
  if c.platform='instagram' and nullif(trim(opt->>'caption'),'') is null then caption:=left(caption,2100)||E'\n\nRead the full story through the link in our bio.'; end if;
  image:=coalesce(nullif(opt->>'image_url',''),nullif(new.cover_image_url,''),new.cover_image);
  insert into public.social_publish_jobs(post_id,platform,account_id,caption,image_url,image_alt,article_url,available_at)
   values(new.id,c.platform,c.account_id,caption,image,new.cover_image_alt,'https://skor.africa/blog/'||new.slug,greatest(now(),coalesce(new.published_at,now()))) on conflict(post_id,platform) do nothing;
 end loop;
 return new;
end $$;
revoke all on function private.queue_story_social() from public;
create trigger queue_story_social after insert or update of status on public.blog_posts for each row execute function private.queue_story_social();

create function public.social_claim_job() returns setof public.social_publish_jobs language plpgsql security invoker set search_path='' as $$
begin
 -- Never blindly resend a request whose outcome is unknown after a worker crash.
 update public.social_publish_jobs set status='uncertain',error='Worker interrupted. Check the social account before taking further action.' where status='processing' and claimed_at < now()-interval '5 minutes';
 return query update public.social_publish_jobs set status='processing',claimed_at=now(),attempts=attempts+1
 where id=(select id from public.social_publish_jobs where status in ('queued','waiting') and available_at<=now() order by available_at for update skip locked limit 1) returning *;
end $$;
revoke all on function public.social_claim_job() from public,anon,authenticated;
grant execute on function public.social_claim_job() to service_role;

-- Explicit revocations also cover project-specific default function grants.
revoke all on function public.newsroom_save_social_post(text,jsonb,jsonb) from anon;
revoke all on function private.queue_story_social() from anon,authenticated;
