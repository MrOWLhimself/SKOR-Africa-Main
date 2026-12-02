drop function public.waug_newsroom_v1(jsonb,text,integer);
create function public.waug_newsroom_v1(p_data jsonb default null,p_id text default null,p_offset integer default 0,p_sport uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid;s uuid;oldrow public.blog_posts%rowtype;newrow public.blog_posts%rowtype;key text;ident uuid;tab text;begin
 select id into g from public.multi_sport_games where slug='waug-2026';
 if not private.waug_can(g,'view',p_sport) then raise exception 'Games operator access required' using errcode='42501';end if;
 if p_data is not null then
 s:=nullif(p_data->>'game_sport_id','')::uuid;
 if not private.waug_can(g,'media',s) then raise exception 'WAUG media permission required' using errcode='42501';end if;
 if p_id is not null then select * into oldrow from public.blog_posts where id=p_id and game_id=g for update;if not found then raise exception 'Story not found';end if;if not private.waug_can(g,'media',oldrow.game_sport_id) then raise exception 'Story permission required' using errcode='42501';end if;end if;
 if jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>200000 or exists(select 1 from jsonb_object_keys(p_data) k where k not in('title','slug','content','excerpt','cover_image_url','status','game_sport_id','game_athlete_id','game_institution_id','game_event_id')) then raise exception 'Invalid story data';end if;
 if nullif(trim(p_data->>'title'),'') is null or nullif(trim(p_data->>'slug'),'') is null or p_data->>'slug'!~'^[a-z0-9]+(-[a-z0-9]+)*$' or coalesce(p_data->>'status','Draft') not in('Draft','Published') then raise exception 'A title, valid public slug and story status are required';end if;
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
 return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(t)) from(select id,title,slug,content,excerpt,cover_image_url,status,game_sport_id,game_athlete_id,game_institution_id,game_event_id,published_at from public.blog_posts where game_id=g and (p_sport is null or game_sport_id=p_sport) and private.waug_can(g,'view',game_sport_id) order by created_at desc,id limit 100 offset greatest(0,p_offset))t),'[]'));
end$$;

revoke all on function public.waug_newsroom_v1(jsonb,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.waug_newsroom_v1(jsonb,text,integer,uuid) to authenticated;
grant execute on function private.waug_sheet_access(text,text) to anon;
create function private.waug_progression_quality() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not private.is_waug_game(new.game_id) then return new;end if;
 if new.home_score::text in('NaN','Infinity','-Infinity') or new.away_score::text in('NaN','Infinity','-Infinity') then raise exception 'Scores must be finite';end if;
 if new.next_event_id is not null and exists(with recursive path as(select id,qualification_event_id,next_event_id,array[id] seen from public.game_events where id=new.next_event_id union all select e.id,e.qualification_event_id,e.next_event_id,p.seen||e.id from public.game_events e join path p on e.id in(p.qualification_event_id,p.next_event_id) where not e.id=any(p.seen)) select 1 from path where id=new.id or qualification_event_id=new.id or next_event_id=new.id) then raise exception 'Bracket progression cannot contain a cycle';end if;
 if new.home_athlete_id is not null and not exists(select 1 from public.game_athletes where id=new.home_athlete_id and game_id=new.game_id and institution_id=new.home_institution_id) or new.away_athlete_id is not null and not exists(select 1 from public.game_athletes where id=new.away_athlete_id and game_id=new.game_id and institution_id=new.away_institution_id) then raise exception 'Competitor and institution must agree';end if;
 return new;
end$$;
create trigger zz_waug_progression_quality before insert or update on public.game_events for each row execute function private.waug_progression_quality();
revoke all on function private.waug_progression_quality() from public,anon,authenticated;
