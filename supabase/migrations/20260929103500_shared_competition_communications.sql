-- Shared publication, verified-player following and match manager reminders.
create table if not exists private.communication_jobs (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  kind text not null,
  recipient_user_id uuid references auth.users(id),
  recipient_email text not null,
  subject text not null,
  body text not null,
  action_url text,
  status text not null default 'pending' check(status in ('pending','processing','sent','failed')),
  attempts integer not null default 0,
  claimed_at timestamptz,
  due_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists communication_jobs_due_idx on private.communication_jobs(status,due_at);
revoke all on private.communication_jobs from public,anon,authenticated;

create or replace function private.queue_publication_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare v_email text; v_url text;
begin
  if new.created_by is null or coalesce(new.is_public,false) is not true
    or lower(coalesce(new.status,'')) in ('draft','pending','prototype')
    or (coalesce(old.is_public,false) is true and lower(coalesce(old.status,'')) not in ('draft','pending','prototype'))
    then return new; end if;
  if tg_table_name='tournaments' and nullif(to_jsonb(new)->>'competition_id','') is not null then return new; end if;
  select email into v_email from auth.users where id=new.created_by and deleted_at is null;
  if v_email is null then return new; end if;
  v_url:=case when tg_table_name='competitions' then '/competition/'||coalesce(nullif(new.slug,''),new.id)
              else '/tournament/'||coalesce(nullif(new.slug,''),new.id) end;
  insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
    values('publication:'||tg_table_name||':'||new.id,'publication',new.created_by,v_email,
      new.name||' is published on SKOR Africa',
      'Your '||case when tg_table_name='competitions' then 'competition' else 'tournament' end||' '||new.name||' is now public. View and share its page: https://skor.africa'||v_url,v_url)
    on conflict(event_key) do nothing;
  if found then
    insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id)
      values(new.created_by,'publication',new.name||' is published','Your public page is ready to share.',v_url,tg_table_name,new.id);
  end if;
  return new;
end $$;
drop trigger if exists competition_publication_notice on public.competitions;
create trigger competition_publication_notice after update of is_public,status on public.competitions
  for each row execute function private.queue_publication_notice();
drop trigger if exists tournament_publication_notice on public.tournaments;
create trigger tournament_publication_notice after update of is_public,status on public.tournaments
  for each row execute function private.queue_publication_notice();

create or replace function private.follow_verified_tournament_player() returns trigger language plpgsql security definer set search_path='' as $$
declare v_competition text;
begin
  if new.claimed_by_user_id is null or lower(coalesce(new.claim_status,''))<>'claimed' then return new; end if;
  if tg_op='UPDATE' and old.claimed_by_user_id is not distinct from new.claimed_by_user_id
    and lower(coalesce(old.claim_status,''))='claimed' then return new; end if;
  v_competition:=coalesce(nullif(new.competition_id,''),(select nullif(t.competition_id,'') from public.tournaments t where t.id=new.tournament_id));
  if nullif(new.tournament_id,'') is not null then
    insert into public.tournament_followers(id,tournament_id,user_id,notify_push,notify_email,notify_telegram,created_at)
      values(gen_random_uuid()::text,new.tournament_id,new.claimed_by_user_id::text,true,false,false,now())
      on conflict(tournament_id,user_id) do nothing;
  end if;
  if v_competition is not null then
    insert into public.tournament_followers(id,competition_id,user_id,notify_push,notify_email,notify_telegram,created_at)
      values(gen_random_uuid()::text,v_competition,new.claimed_by_user_id::text,true,false,false,now())
      on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists verified_player_auto_follow on public.tournament_players;
create trigger verified_player_auto_follow after insert or update of claimed_by_user_id,claim_status on public.tournament_players
  for each row execute function private.follow_verified_tournament_player();

create or replace function private.enqueue_match_manager_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare m record; v_kickoff timestamptz; v_zone text; v_uid uuid; v_email text; v_count integer:=0; v_key text;
begin
  for m in select x.*,coalesce(t.timezone,c.timezone,'Africa/Lagos') timezone
    from public.matches x left join public.tournaments t on t.id=x.tournament_id
    left join public.competitions c on c.id=coalesce(x.competition_id,t.competition_id)
    where x.match_date between current_date and current_date+2
      and lower(coalesce(x.status,'')) not in ('completed','finished','full_time','ft','cancelled','canceled','postponed')
      and coalesce(x.match_time,'') ~* '^(([01]?[0-9]|2[0-3]):[0-5][0-9]|(0?[1-9]|1[0-2]):[0-5][0-9] ?[AP]M)$'
      and x.match_time not in ('00:00','0:00')
  loop
    begin
      v_zone:=case when exists(select 1 from pg_catalog.pg_timezone_names z where z.name=m.timezone) then m.timezone else 'Africa/Lagos' end;
      v_kickoff:=(m.match_date+m.match_time::time) at time zone v_zone;
    exception when others then continue; end;
    if v_kickoff<=now()+interval '1 hour' or v_kickoff>now()+interval '24 hours' then continue; end if;
    for v_uid in
      select distinct raw.uid::uuid from (
        select tm.manager_user_id uid from public.teams tm where tm.id in (m.home_team_id,m.away_team_id)
        union all select tr.manager_user_id from public.team_registrations tr where tr.team_id in (m.home_team_id,m.away_team_id)
        union all select cr.user_id from public.club_roles cr where cr.club_id in (m.home_club_id,m.away_club_id)
          and lower(coalesce(cr.status,''))='active' and lower(coalesce(cr.role,'')) in ('owner','manager','admin','coach')
        union all select cl.owner_user_id from public.clubs cl where cl.id in (m.home_club_id,m.away_club_id)
      ) raw where raw.uid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    loop
      select email into v_email from auth.users where id=v_uid and deleted_at is null;
      if v_email is null then continue; end if;
      v_key:='match-reminder:'||m.id||':'||v_uid::text||':'||to_char(v_kickoff at time zone 'UTC','YYYYMMDDHH24MI');
      insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
        values(v_key,'match_reminder',v_uid,v_email,
          'Match tomorrow: '||coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away'),
          'Your match is scheduled for '||to_char(v_kickoff at time zone v_zone,'FMDay, FMDD FMMonth at HH12:MI AM')||' ('||v_zone||'). Open Match Center: https://skor.africa/match-day?match='||m.id,
          '/match-day?match='||m.id)
        on conflict(event_key) do nothing;
      if found then
        insert into public.app_notifications(user_id,type,title,body,action_url,entity_type,entity_id)
          values(v_uid,'match_reminder','Match coming up',coalesce(m.home_team_name,'Home')||' vs '||coalesce(m.away_team_name,'Away')||' starts within 24 hours.',
            '/match-day?match='||m.id,'match',m.id);
        v_count:=v_count+1;
      end if;
    end loop;
  end loop;
  return v_count;
end $$;
revoke all on function private.enqueue_match_manager_reminders() from public,anon,authenticated;

-- A secret stored in Vault authenticates the scheduled worker without a public API key.
select vault.create_secret(encode(gen_random_bytes(32),'hex'),'skor_communication_worker_key');
create or replace function public.claim_communication_jobs(p_secret text,p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_jobs jsonb;
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')
    then raise exception 'Worker authentication required'; end if;
  with claimed as (
    select j.id from private.communication_jobs j where
      (j.status in ('pending','failed') and j.due_at<=now() or j.status='processing' and j.claimed_at<now()-interval '10 minutes')
      and j.attempts<5
    order by j.due_at,j.created_at for update skip locked limit least(greatest(p_limit,1),50)
  ), updated as (update private.communication_jobs j set status='processing',attempts=j.attempts+1,claimed_at=now()
    from claimed where j.id=claimed.id returning j.id,j.recipient_email,j.subject,j.body)
    select coalesce(jsonb_agg(to_jsonb(updated)),'[]'::jsonb) into v_jobs from updated;
  return v_jobs;
end $$;
create or replace function public.complete_communication_job(p_secret text,p_job_id uuid,p_sent boolean,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')
    then raise exception 'Worker authentication required'; end if;
  update private.communication_jobs set status=case when p_sent then 'sent' else 'failed' end,
    sent_at=case when p_sent then now() else null end,last_error=case when p_sent then null else left(p_error,500) end,
    due_at=case when p_sent then due_at else now()+make_interval(mins=>least(60,5*attempts)) end
    where id=p_job_id and status='processing';
end $$;
revoke all on function public.claim_communication_jobs(text,integer) from public,anon,authenticated;
revoke all on function public.complete_communication_job(text,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.claim_communication_jobs(text,integer) to service_role;
grant execute on function public.complete_communication_job(text,uuid,boolean,text) to service_role;

select cron.schedule('skor-general-match-manager-reminders','*/10 * * * *',
  'select private.enqueue_match_manager_reminders();');
select cron.schedule('skor-general-communication-worker','*/5 * * * *',
  $$select net.http_post(
    url:='https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/skor-communications-worker',
    headers:=jsonb_build_object('Content-Type','application/json','X-Worker-Secret',
      (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key')),
    body:='{}'::jsonb,timeout_milliseconds:=15000);$$);
