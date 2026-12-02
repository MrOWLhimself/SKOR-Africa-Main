-- Public and shared context adapters use the Games result source.
create function public.waug_context_route_v1(p_context text,p_identity text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('sport_id',s.id,'slug',s.slug,'route','/waug2026/sports/'||s.slug) from public.game_sports s join public.multi_sport_games g on g.id=s.game_id and g.is_public
 left join public.competitions c on c.id=s.competition_id left join public.tournaments t on t.id=s.tournament_id
 where private.is_waug_game(s.game_id) and s.status not in('draft','cancelled') and case p_context when 'competition' then p_identity in(c.id,c.slug) when 'tournament' then p_identity in(t.id,t.slug) else false end limit 1;
$$;
create function public.waug_draw_v1(p_sport uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(q)) from(select e.id,e.title,e.stage,e.category,e.event_date,e.start_time,e.status,e.verification_status,e.published_at,e.home_name,e.away_name,e.home_score,e.away_score,e.next_event_id,e.next_slot,e.winner_institution_id,e.winner_athlete_id,e.source_match_id from private.waug_public_events e where e.sport_id=p_sport and e.next_event_id is not null order by e.event_date,e.start_time,e.id limit 500)q),'[]'),
 'qualifiers',coalesce((select jsonb_agg(to_jsonb(q)) from(select ep.event_id,ep.qualified_from_event_id,a.id athlete_id,a.full_name,i.name institution_name from public.game_event_participants ep join public.game_events e on e.id=ep.qualified_from_event_id and e.verification_status='official' and e.published_at is not null join private.waug_public_events visible on visible.id=e.id join public.game_athletes a on a.id=ep.athlete_id join public.game_institutions i on i.id=a.institution_id where e.sport_id=p_sport order by a.full_name,ep.id limit 500)q),'[]'));
$$;
create function private.waug_programme_publication() returns trigger language plpgsql security definer set search_path='' as $$
declare visible boolean; state text;begin
 if not private.is_waug_game(new.game_id) or new.competition_id is null then return new;end if;
 visible:=new.status in('active','completed') and exists(select 1 from public.multi_sport_games where id=new.game_id and is_public);
 state:=case when new.status='completed' then 'Completed' when visible then 'Active' else 'Draft' end;
 update public.competitions set is_public=visible,status=state where id=new.competition_id;
 update public.tournaments set is_public=visible,status=state where id=new.tournament_id;
 update public.seasons set is_public=visible,status=state where competition_id=new.competition_id and tournament_id=new.tournament_id;
 return new;
end$$;
create trigger waug_programme_publication after update of status on public.game_sports for each row execute function private.waug_programme_publication();
revoke all on function private.waug_programme_publication() from public,anon,authenticated;
revoke all on function public.waug_context_route_v1(text,text),public.waug_draw_v1(uuid) from public,anon,authenticated;
grant execute on function public.waug_context_route_v1(text,text),public.waug_draw_v1(uuid) to anon,authenticated;

-- Private supporting result sheets; never part of the public athlete dataset.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('waug-result-sheets','waug-result-sheets',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create function private.waug_sheet_access(p_path text,p_action text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare parts text[];e public.game_events%rowtype;begin
 parts:=string_to_array(p_path,'/');if array_length(parts,1)<>3 or parts[1]!~'^[0-9a-f-]{36}$' or parts[2]!~'^[0-9a-f-]{36}$' then return false;end if;
 select * into e from public.game_events where id=parts[2]::uuid and game_id=parts[1]::uuid;
 return e.id is not null and private.is_waug_game(e.game_id) and private.waug_can(e.game_id,p_action,e.sport_id) and (p_action='view' or e.verification_status in('draft','corrected'));
 exception when invalid_text_representation then return false;
end$$;
revoke all on function private.waug_sheet_access(text,text) from public,anon,authenticated;
grant execute on function private.waug_sheet_access(text,text) to authenticated;
-- Restrictive boundary also protects this bucket from any older broad storage policy.
create policy waug_sheet_boundary on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'waug-result-sheets' or private.waug_sheet_access(name,'view')) with check(bucket_id<>'waug-result-sheets' or private.waug_sheet_access(name,'result'));
create policy waug_sheet_read on storage.objects for select to authenticated using(bucket_id='waug-result-sheets' and private.waug_sheet_access(name,'view'));
create policy waug_sheet_upload on storage.objects for insert to authenticated with check(bucket_id='waug-result-sheets' and private.waug_sheet_access(name,'result'));
create table private.waug_result_sheets(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.game_events(id),path text unique not null,filename text not null,created_by uuid not null,created_at timestamptz not null default now());
alter table private.waug_result_sheets enable row level security;
revoke all on private.waug_result_sheets from public,anon,authenticated;
create function public.waug_result_sheets_v1(p_event uuid,p_path text default null,p_filename text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.game_events%rowtype;begin
 select * into e from public.game_events where id=p_event;
 if e.id is null or not private.is_waug_game(e.game_id) or not private.waug_can(e.game_id,'view',e.sport_id) then raise exception 'Operator access required' using errcode='42501';end if;
 if p_path is not null then
 if not private.waug_sheet_access(p_path,'result') or split_part(p_path,'/',2)<>e.id::text or nullif(trim(p_filename),'') is null or length(p_filename)>200 or not exists(select 1 from storage.objects where bucket_id='waug-result-sheets' and name=p_path) then raise exception 'Upload an authorised result sheet first';end if;
 insert into private.waug_result_sheets(event_id,path,filename,created_by) values(e.id,p_path,p_filename,auth.uid()) on conflict(path) do nothing;
 perform private.waug_audit(e.game_id,'result_sheet',e.id,'attach_result_sheet',null,jsonb_build_object('path',p_path,'filename',p_filename),null);
 end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'filename',filename,'path',path,'created_at',created_at) order by created_at desc) from private.waug_result_sheets where event_id=e.id),'[]'));
end$$;
revoke all on function public.waug_result_sheets_v1(uuid,text,text) from public,anon,authenticated;
grant execute on function public.waug_result_sheets_v1(uuid,text,text) to authenticated;

-- Shared newsroom identity and tagging, with authorised human publication.
alter table public.blog_posts add column game_sport_id uuid references public.game_sports(id);
alter table public.blog_posts add column game_athlete_id uuid references public.game_athletes(id);
alter table public.blog_posts add column game_institution_id uuid references public.game_institutions(id);
alter table public.blog_posts add column game_event_id uuid references public.game_events(id);
create index waug_blog_games_public_idx on public.blog_posts(game_id,published_at desc) where game_id is not null and lower(status)='published';
create function public.waug_newsroom_v1(p_data jsonb default null,p_id text default null,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid;s uuid;oldrow public.blog_posts%rowtype;newrow public.blog_posts%rowtype;key text;ident uuid;tab text;begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view') then raise exception 'Games operator access required' using errcode='42501';end if;
 if p_data is not null then
 s:=nullif(p_data->>'game_sport_id','')::uuid;
 if not private.waug_can(g,'media',s) then raise exception 'WAUG media permission required' using errcode='42501';end if;
 if p_id is not null then select * into oldrow from public.blog_posts where id=p_id and game_id=g for update;if not found then raise exception 'Story not found';end if;end if;
 if jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>200000 or exists(select 1 from jsonb_object_keys(p_data) k where k not in('title','slug','content','excerpt','cover_image_url','status','game_sport_id','game_athlete_id','game_institution_id','game_event_id')) then raise exception 'Invalid story data';end if;
 if nullif(trim(p_data->>'title'),'') is null or p_data->>'slug'!~'^[a-z0-9]+(-[a-z0-9]+)*$' or coalesce(p_data->>'status','Draft') not in('Draft','Published') then raise exception 'A title, valid public slug and story status are required';end if;
 for key,tab in values('game_sport_id','game_sports'),('game_athlete_id','game_athletes'),('game_institution_id','game_institutions'),('game_event_id','game_events') loop
 ident:=nullif(p_data->>key,'')::uuid;if ident is not null then execute format('select id from public.%I where id=$1 and game_id=$2',tab) into ident using ident,g;if ident is null then raise exception 'Story link must belong to WAUG';end if;end if;
 end loop;
 perform set_config('skor.waug_news_operation','enabled',true);
 if p_id is null then
 insert into public.blog_posts(id,game_id,title,slug,content,excerpt,cover_image_url,status,author_id,created_by,published_at,tags,game_sport_id,game_athlete_id,game_institution_id,game_event_id)
 values(gen_random_uuid()::text,g,p_data->>'title',p_data->>'slug',p_data->>'content',p_data->>'excerpt',p_data->>'cover_image_url',coalesce(p_data->>'status','Draft'),auth.uid()::text,auth.uid(),case when p_data->>'status'='Published' then now() end,array['WAUG 2026'],s,nullif(p_data->>'game_athlete_id','')::uuid,nullif(p_data->>'game_institution_id','')::uuid,nullif(p_data->>'game_event_id','')::uuid) returning * into newrow;
 else
 update public.blog_posts set title=p_data->>'title',slug=p_data->>'slug',content=p_data->>'content',excerpt=p_data->>'excerpt',cover_image_url=p_data->>'cover_image_url',status=p_data->>'status',game_sport_id=s,game_athlete_id=nullif(p_data->>'game_athlete_id','')::uuid,game_institution_id=nullif(p_data->>'game_institution_id','')::uuid,game_event_id=nullif(p_data->>'game_event_id','')::uuid,published_at=case when p_data->>'status'='Published' then coalesce(published_at,now()) end,updated_at=now() where id=p_id returning * into newrow;
 end if;
 perform private.waug_audit(g,'story',null,'save_story',to_jsonb(oldrow),to_jsonb(newrow),case when newrow.status='Published' then 'Published by authorised human editor' end);
 perform set_config('skor.waug_news_operation','',true);
 end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(t)) from(select id,title,slug,content,excerpt,cover_image_url,status,game_sport_id,game_athlete_id,game_institution_id,game_event_id,published_at from public.blog_posts where game_id=g order by created_at desc,id limit 100 offset greatest(0,p_offset))t),'[]'));
end$$;
create function private.waug_news_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (tg_op<>'DELETE' and private.is_waug_game(new.game_id)) or (tg_op<>'INSERT' and private.is_waug_game(old.game_id)) then
 if coalesce(current_setting('skor.waug_news_operation',true),'')<>'enabled' then raise exception 'Use WAUG newsroom operations' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;
create trigger waug_news_guard before insert or update or delete on public.blog_posts for each row execute function private.waug_news_guard();
create policy waug_story_boundary on public.blog_posts as restrictive for select to anon,authenticated using(not private.is_waug_game(game_id) or lower(status)='published' or private.waug_can(game_id,'media',game_sport_id));
revoke all on function private.waug_news_guard(),public.waug_newsroom_v1(jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.waug_newsroom_v1(jsonb,text,integer) to authenticated;

-- Update public counts and profile stories through their existing API.
do $$declare f text;begin
 f:=pg_get_functiondef('public.waug_public_v1(text,jsonb,integer)'::regprocedure);
 f:=replace(f,'where m.athlete_id=a.id and e.verification_status','where (m.athlete_id=a.id or exists(select 1 from private.waug_medal_athletes member where member.medal_id=m.id and member.athlete_id=a.id)) and e.verification_status');
 f:=replace(f,'gatig_sport_id=sid','coalesce(game_sport_id,gatig_sport_id)=sid');f:=replace(f,'gatig_institution_id=iid','coalesce(game_institution_id,gatig_institution_id)=iid');f:=replace(f,'gatig_athlete_id=aid','coalesce(game_athlete_id,gatig_athlete_id)=aid');
 execute f;
end$$;
