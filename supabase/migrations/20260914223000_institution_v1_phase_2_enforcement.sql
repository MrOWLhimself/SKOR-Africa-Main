-- Phase 2 enforcement and compatibility bridge.

create or replace function private.enforce_institution_team_player()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.team_sport_organization_links; person uuid; verdict jsonb;
begin
 select * into l from public.team_sport_organization_links
 where team_id=new.team_id and is_primary order by academic_session_id desc nulls last limit 1;
 if l.id is null then return new; end if;
 select sport_person_id into person from public.player_profiles
 where id=coalesce(nullif(to_jsonb(new)->>'profile_id',''),nullif(to_jsonb(new)->>'player_id','')) limit 1;
 if person is null then
  select sport_person_id into person from public.player_profiles where id=nullif(to_jsonb(new)->>'player_id','') limit 1;
 end if;
 if person is null then raise exception 'Institution roster requires a canonical sport_person identity'; end if;
 if l.academic_session_id is null then raise exception 'Institution team link requires an academic session'; end if;
 verdict:=public.institution_roster_eligibility_check(new.team_id,person,l.academic_session_id);
 if not coalesce((verdict->>'eligible')::boolean,false) then
  raise exception 'Institution roster eligibility rejected: %',verdict->>'reason';
 end if;
 return new;
end $$;

drop trigger if exists team_players_institution_eligibility on public.team_players;
create trigger team_players_institution_eligibility before insert or update of team_id,player_id,profile_id
on public.team_players for each row execute function private.enforce_institution_team_player();

drop trigger if exists match_squads_institution_eligibility on public.match_squads;
create trigger match_squads_institution_eligibility before insert or update of team_id,player_id
on public.match_squads for each row execute function private.enforce_institution_team_player();

drop trigger if exists basketball_rosters_institution_eligibility on public.basketball_rosters;
create trigger basketball_rosters_institution_eligibility before insert or update of team_id,player_id
on public.basketball_rosters for each row execute function private.enforce_institution_team_player();

create or replace function private.sync_legacy_follow()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid text; et text; eid text; prefs jsonb:='{}'; src text;
begin
 uid:=coalesce(to_jsonb(new)->>'user_id',to_jsonb(old)->>'user_id');
 if tg_table_name='club_followers' then et:='club';eid:=coalesce(to_jsonb(new)->>'club_id',to_jsonb(old)->>'club_id');src:='legacy_club_followers';
 elsif tg_table_name='tournament_followers' then et:='tournament';eid:=coalesce(to_jsonb(new)->>'tournament_id',to_jsonb(old)->>'tournament_id');src:='legacy_tournament_followers';
 elsif tg_table_name='player_followers' then et:='player';eid:=coalesce(to_jsonb(new)->>'player_id',to_jsonb(old)->>'player_id');src:='legacy_player_followers';
 else et:='single_match';eid:=coalesce(to_jsonb(new)->>'event_id',to_jsonb(old)->>'event_id');src:='legacy_single_match_followers'; end if;
 if uid is null or eid is null then return coalesce(new,old); end if;
 if tg_op='DELETE' then delete from public.entity_follows where user_id=uid and entity_type=et and entity_id=eid;
 else
  insert into public.entity_follows(user_id,entity_type,entity_id,notification_preferences,source,created_at,updated_at)
  values(uid,et,eid,prefs,src,coalesce((to_jsonb(new)->>'created_at')::timestamptz,now()),now())
  on conflict(user_id,entity_type,entity_id) do update set updated_at=now();
 end if;
 return coalesce(new,old);
end $$;

do $$ declare t text; begin
 foreach t in array array['club_followers','tournament_followers','player_followers','single_match_followers'] loop
  execute format('drop trigger if exists %I_entity_follow_sync on public.%I',t,t);
  execute format('create trigger %I_entity_follow_sync after insert or update or delete on public.%I for each row execute function private.sync_legacy_follow()',t,t);
 end loop;
end $$;

create or replace function public.publish_institution_story(
 p_institution_id uuid,p_unit_id uuid,p_title text,p_slug text,p_content text,p_excerpt text default null,p_cover_image_url text default null
) returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare id_out text:=gen_random_uuid()::text;
begin
 if not (public.has_institution_permission(p_institution_id,'news.manage') or (p_unit_id is not null and public.has_unit_permission(p_unit_id,'news.manage'))) then raise exception 'Permission denied'; end if;
 if p_unit_id is not null and not exists(select 1 from public.institution_units where id=p_unit_id and institution_id=p_institution_id) then raise exception 'Unit does not belong to Institution'; end if;
 insert into public.blog_posts(id,title,slug,content,excerpt,cover_image_url,status,created_by,author_id,institution_id,institution_unit_id,published_at,created_at,updated_at)
 values(id_out,p_title,p_slug,p_content,p_excerpt,p_cover_image_url,'published',(select auth.uid()),(select auth.uid())::text,p_institution_id,p_unit_id,now(),now(),now());
 insert into public.institution_activity_feed(institution_id,unit_id,activity_type,actor_user_id,target_type,target_id,title,summary,public_path)
 values(p_institution_id,p_unit_id,'story_published',(select auth.uid()),'blog_post',id_out,p_title,p_excerpt,'/blog/'||p_slug);
 return id_out;
end $$;

create or replace function public.refresh_institution_daily_analytics(p_institution_id uuid,p_date date default current_date)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
 if not public.has_institution_permission(p_institution_id,'analytics.manage') then raise exception 'Permission denied'; end if;
 insert into public.institution_daily_analytics(institution_id,unit_id,metric_date,page_views,unique_visitors,follower_count,athlete_count,eligible_athlete_count,team_count,competition_count)
 select p_institution_id,null,p_date,
  (select count(*) from public.page_views where entity_type='institution' and entity_id=p_institution_id::text and created_at::date=p_date),
  (select count(distinct visitor_id) from public.page_views where entity_type='institution' and entity_id=p_institution_id::text and created_at::date=p_date),
  public.entity_follower_count('institution',p_institution_id::text),
  (select count(distinct sport_person_id) from public.institution_academic_memberships where institution_id=p_institution_id and status='active'),
  (select count(distinct sport_person_id) from public.institution_athlete_eligibility where institution_id=p_institution_id and verification_status in ('verified','approved')),
  (select count(distinct team_id) from public.team_sport_organization_links where institution_id=p_institution_id),
  (select count(distinct competition_id) from public.institution_competition_scopes where institution_id=p_institution_id)
 on conflict(institution_id,(coalesce(unit_id,'00000000-0000-0000-0000-000000000000'::uuid)),metric_date)
 do nothing;
 select to_jsonb(a.*) into result from public.institution_daily_analytics a where institution_id=p_institution_id and unit_id is null and metric_date=p_date order by updated_at desc limit 1;
 return result;
end $$;

create unique index institution_daily_analytics_scope_unique
on public.institution_daily_analytics(institution_id,coalesce(unit_id,'00000000-0000-0000-0000-000000000000'::uuid),metric_date);

create or replace function public.public_athlete_institution_context(p_sport_person_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'institution',so.name,'institution_slug',ip.slug,'session',s.name,'faculty',f.name,'department',d.name,
  'academic_level',m.academic_level,'membership_status',m.status,'eligibility',e.verification_status
 ) order by s.starts_on desc),'[]')
 from public.institution_academic_memberships m
 join public.institution_profiles ip on ip.id=m.institution_id
 join public.sport_organizations so on so.id=ip.sport_organization_id
 join public.academic_sessions s on s.id=m.academic_session_id
 join public.institution_units f on f.id=m.faculty_unit_id
 join public.institution_units d on d.id=m.department_unit_id
 left join public.institution_athlete_eligibility e on e.institution_id=m.institution_id and e.academic_session_id=m.academic_session_id and e.sport_person_id=m.sport_person_id
 where m.sport_person_id=p_sport_person_id and m.status in ('active','graduated') and ip.status='active'
$$;

revoke all on function public.publish_institution_story(uuid,uuid,text,text,text,text,text),public.refresh_institution_daily_analytics(uuid,date),public.public_athlete_institution_context(uuid) from public;
grant execute on function public.publish_institution_story(uuid,uuid,text,text,text,text,text),public.refresh_institution_daily_analytics(uuid,date) to authenticated;
grant execute on function public.public_athlete_institution_context(uuid) to anon,authenticated;
