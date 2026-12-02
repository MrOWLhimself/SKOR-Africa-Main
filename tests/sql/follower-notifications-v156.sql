begin;
create temp table matches (like public.matches including defaults);
create temp table tournaments (like public.tournaments including defaults);
create temp table tournament_followers (like public.tournament_followers including defaults);
alter table pg_temp.tournament_followers add column if not exists notify_in_app boolean default true;
create temp table notification_preferences (like public.notification_preferences including defaults);
alter table pg_temp.notification_preferences add column if not exists telegram boolean default true;
create temp table telegram_admins (like public.telegram_admins including defaults);
create temp table app_notifications (like public.app_notifications including defaults);
create temp table communication_jobs (like private.communication_jobs including defaults);
alter table pg_temp.communication_jobs add column if not exists recipient_chat_id bigint;
create unique index on pg_temp.communication_jobs(event_key);
create temp table users(id uuid,email text,email_confirmed_at timestamptz,deleted_at timestamptz);
create or replace function pg_temp.follower_match_notice_v156(p_match text,p_kind text,p_key text,p_detail text default '')
returns void language plpgsql security definer set search_path='' as $$
declare m pg_temp.matches%rowtype; r record; k text; title text; body text; url text;
begin
 select * into m from pg_temp.matches where id=p_match;
 if not found or upper(coalesce(m.publication_status,''))='DRAFT' or not exists(select 1 from pg_temp.tournaments t where t.id=m.tournament_id and t.is_public is true and lower(coalesce(t.status,'')) not in ('draft','cancelled','canceled')) then return; end if;
 perform pg_advisory_xact_lock(hashtext('follower-notice:'||p_key));
 title:=case p_kind when 'live' then 'Kickoff' when 'goals' then 'Goal' when 'halftime' then 'Half time' when 'fulltime' then 'Full time' else null end;
 if title is null then return; end if;
 body:=coalesce(m.home_team_name,'Home')||' '||coalesce(m.home_score,0)||' - '||coalesce(m.away_score,0)||' '||coalesce(m.away_team_name,'Away')||case when p_detail<>'' then '. '||p_detail else '' end;
 if p_kind='goals' then body:=coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away')||'. '||p_detail; end if;
 url:='/matches/'||m.id;
 for r in
  select u.id uid,u.email,u.email_confirmed_at,
   bool_or(f.notify_in_app) and coalesce(np.in_app,true) app,
   bool_or(f.notify_email) and coalesce(np.email,true) mail,
   bool_or(f.notify_telegram) and coalesce(np.telegram,true) telegram,
   (select a.chat_id from pg_temp.telegram_admins a where a.user_id=u.id limit 1) chat
  from pg_temp.tournament_followers f join pg_temp.users u on u.id::text=f.user_id and u.deleted_at is null
  left join pg_temp.notification_preferences np on np.user_id=u.id
  where ((f.competition_id is not null and f.competition_id=coalesce(m.competition_id,(select t.competition_id from pg_temp.tournaments t where t.id=m.tournament_id))) or f.tournament_id=m.tournament_id)
   and case p_kind when 'live' then coalesce(f.notify_live,true) when 'goals' then coalesce(f.notify_goals,true) when 'halftime' then coalesce(f.notify_halftime,true) when 'fulltime' then coalesce(f.notify_fulltime,true) else false end
   and coalesce(np.competition_updates,true) and (p_kind<>'fulltime' or coalesce(np.results,true))
  group by u.id,u.email,u.email_confirmed_at,np.in_app,np.email,np.telegram
 loop
  k:='follower:'||p_key||':'||r.uid;
  if r.app then
   insert into pg_temp.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id,metadata)
   select r.uid,'match_'||p_kind,title,body,url,'match',m.id,jsonb_build_object('delivery_key',k)
   where not exists(select 1 from pg_temp.app_notifications n where n.user_id=r.uid and n.metadata->>'delivery_key'=k);
  end if;
  if r.mail and r.email_confirmed_at is not null then
   insert into pg_temp.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
   values(k||':email','follower_email',r.uid,r.email,title||': '||m.home_team_name||' vs '||m.away_team_name,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
  if r.telegram and r.chat is not null then
   insert into pg_temp.communication_jobs(event_key,kind,recipient_user_id,recipient_email,recipient_chat_id,subject,body,action_url)
   values(k||':telegram','follower_telegram',r.uid,'',r.chat,title,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
 end loop;
end $$;

do $test$
declare uid uuid:='11111111-1111-4111-8111-111111111111';
begin
 insert into pg_temp.users values(uid,'test@example.invalid',now(),null);
 insert into pg_temp.tournaments(id,name,is_public,status) values('test-t','Test',true,'Active');
 insert into pg_temp.matches(id,tournament_id,competition_id,publication_status,home_team_name,away_team_name) values('test-m','test-t','test-c','LIVE','Home','Away');
 insert into pg_temp.telegram_admins(chat_id,user_id) values(-123,uid);
 insert into pg_temp.tournament_followers(id,tournament_id,user_id,notify_email,notify_telegram,notify_in_app,notify_goals) values('test-f','test-t',uid::text,true,true,true,true);
 perform pg_temp.follower_match_notice_v156('test-m','goals','test-event','Test scorer');
 perform pg_temp.follower_match_notice_v156('test-m','goals','test-event','Test scorer');
 if (select count(*) from pg_temp.app_notifications)<>1 or (select count(*) from pg_temp.communication_jobs)<>2 then raise exception 'Expected exactly one inbox alert and two channel jobs';end if;
 update pg_temp.tournament_followers set notify_goals=false;
 perform pg_temp.follower_match_notice_v156('test-m','goals','muted-event','Test scorer');
 if (select count(*) from pg_temp.communication_jobs)<>2 then raise exception 'Muted goals must not enqueue';end if;
 update pg_temp.tournament_followers set notify_goals=true;
 update pg_temp.matches set publication_status='DRAFT';
 perform pg_temp.follower_match_notice_v156('test-m','goals','draft-event','Test scorer');
 if (select count(*) from pg_temp.communication_jobs)<>2 then raise exception 'Draft events must not enqueue';end if;
end $test$;
rollback;
select 'PASS: isolated follower fanout, dedupe, muted moments and draft guard' result;
