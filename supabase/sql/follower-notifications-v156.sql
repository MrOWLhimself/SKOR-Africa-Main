-- Future events only. No replay of yesterday's alerts.
alter table public.tournament_followers add column if not exists notify_in_app boolean not null default true;
alter table public.notification_preferences add column if not exists telegram boolean not null default true;
alter table private.communication_jobs add column if not exists recipient_chat_id bigint;

create or replace function private.follower_match_notice_v156(p_match text,p_kind text,p_key text,p_detail text default '')
returns void language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype; r record; k text; title text; body text; url text;
begin
 select * into m from public.matches where id=p_match;
 if not found or upper(coalesce(m.publication_status,''))='DRAFT' or not exists(select 1 from public.tournaments t where t.id=m.tournament_id and t.is_public is true and lower(coalesce(t.status,'')) not in ('draft','cancelled','canceled')) then return; end if;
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
   (select a.chat_id from public.telegram_admins a where a.user_id=u.id limit 1) chat
  from public.tournament_followers f join auth.users u on u.id::text=f.user_id and u.deleted_at is null
  left join public.notification_preferences np on np.user_id=u.id
  where ((f.competition_id is not null and f.competition_id=coalesce(m.competition_id,(select t.competition_id from public.tournaments t where t.id=m.tournament_id))) or f.tournament_id=m.tournament_id)
   and case p_kind when 'live' then coalesce(f.notify_live,true) when 'goals' then coalesce(f.notify_goals,true) when 'halftime' then coalesce(f.notify_halftime,true) when 'fulltime' then coalesce(f.notify_fulltime,true) else false end
   and coalesce(np.competition_updates,true) and (p_kind<>'fulltime' or coalesce(np.results,true))
  group by u.id,u.email,u.email_confirmed_at,np.in_app,np.email,np.telegram
 loop
  k:='follower:'||p_key||':'||r.uid;
  if r.app then
   insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id,metadata)
   select r.uid,'match_'||p_kind,title,body,url,'match',m.id,jsonb_build_object('delivery_key',k)
   where not exists(select 1 from public.app_notifications n where n.user_id=r.uid and n.metadata->>'delivery_key'=k);
  end if;
  if r.mail and r.email_confirmed_at is not null then
   insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
   values(k||':email','follower_email',r.uid,r.email,title||': '||m.home_team_name||' vs '||m.away_team_name,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
  if r.telegram and r.chat is not null then
   insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,recipient_chat_id,subject,body,action_url)
   values(k||':telegram','follower_telegram',r.uid,'',r.chat,title,body||E'\nhttps://skor.africa'||url,url) on conflict(event_key) do nothing;
  end if;
 end loop;
end $$;
revoke all on function private.follower_match_notice_v156(text,text,text,text) from public,anon,authenticated;

create or replace function private.capture_follower_notice_v156() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='matches' then
  if lower(new.status) in ('completed','finished','full_time','ft') and lower(coalesce(old.status,'')) not in ('completed','finished','full_time','ft') then
   perform private.follower_match_notice_v156(new.id,'fulltime','fulltime:'||new.id);
  elsif lower(new.status)='live' and lower(coalesce(old.status,'')) not in ('live','half time','halftime','half_time') then
   perform private.follower_match_notice_v156(new.id,'live','live:'||new.id);
  end if;
 else
  if lower(coalesce(new.status,'')) not in ('approved','confirmed') then return new; end if;
  if new.event_type in ('goal','penalty_goal','penalty','own_goal') then
   perform private.follower_match_notice_v156(new.match_id,'goals','event:'||new.id,coalesce(new.player_name,'Goal recorded'));
  elsif new.event_type in ('half_time','halftime') then
   perform private.follower_match_notice_v156(new.match_id,'halftime','halftime:'||new.match_id);
  end if;
 end if;
 return new;
end $$;
revoke all on function private.capture_follower_notice_v156() from public,anon,authenticated;
create trigger follower_match_notice_v156 after update of status on public.matches for each row execute function private.capture_follower_notice_v156();
create trigger follower_event_notice_v156 after insert or update of status on public.match_events for each row execute function private.capture_follower_notice_v156();

create or replace function public.claim_communication_jobs(p_secret text,p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_jobs jsonb;
begin
 if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key') then raise exception 'Worker authentication required'; end if;
 with claimed as (
  select j.id from private.communication_jobs j where
   ((j.status in ('pending','failed') and j.due_at<=now()) or (j.status='processing' and j.claimed_at<now()-interval '10 minutes')) and j.attempts<5
  order by j.due_at,j.created_at for update skip locked limit least(greatest(p_limit,1),50)
 ), updated as (update private.communication_jobs j set status='processing',attempts=j.attempts+1,claimed_at=now() from claimed where j.id=claimed.id
 returning j.id,j.event_key,j.kind,j.recipient_user_id,j.recipient_email,j.recipient_chat_id,j.subject,j.body,j.action_url)
 select coalesce(jsonb_agg(to_jsonb(updated)),'[]'::jsonb) into v_jobs from updated;
 return v_jobs;
end $$;
revoke all on function public.claim_communication_jobs(text,integer) from public,anon,authenticated;
grant execute on function public.claim_communication_jobs(text,integer) to service_role;

create or replace function private.my_telegram_link_v156() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.telegram_admins where user_id=auth.uid());
$$;
revoke all on function private.my_telegram_link_v156() from public,anon;
grant execute on function private.my_telegram_link_v156() to authenticated;
create or replace function public.my_telegram_link_v156() returns boolean language sql stable security invoker set search_path='' as $$select private.my_telegram_link_v156()$$;
revoke all on function public.my_telegram_link_v156() from public,anon;
grant execute on function public.my_telegram_link_v156() to authenticated;

alter table private.communication_jobs drop constraint communication_jobs_status_check;
alter table private.communication_jobs add constraint communication_jobs_status_check check(status in ('pending','processing','sent','failed','cancelled'));
create or replace function public.cancel_communication_job_v156(p_secret text,p_job_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key') then raise exception 'Worker authentication required'; end if;
 update private.communication_jobs set status='cancelled',claimed_at=null,last_error='Recipient no longer subscribed to this delivery' where id=p_job_id and status='processing';
end $$;
revoke all on function public.cancel_communication_job_v156(text,uuid) from public,anon,authenticated;
grant execute on function public.cancel_communication_job_v156(text,uuid) to service_role;
