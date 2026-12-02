-- Authenticated bot setup and a separate channel outbox. No historical backfill.
create table if not exists public.telegram_channel_config (
 id text primary key check(id='main'), chat_id text check(chat_id ~ '^-100[0-9]+$'), title text, username text,
 enabled boolean not null default false, verified_at timestamptz, connected_by uuid,
 last_error text, last_sent_at timestamptz
);
insert into public.telegram_channel_config(id) values('main') on conflict do nothing;
create table if not exists public.telegram_channel_outbox (
 id uuid primary key default gen_random_uuid(), event_key text not null unique,
 match_id text not null, chat_id text not null, kind text not null, title text not null, message text not null,
 target_url text not null, status text not null default 'pending' check(status in('pending','processing','sent','failed','cancelled')),
 attempts integer not null default 0, due_at timestamptz not null default now(), locked_at timestamptz,
 sent_at timestamptz, message_id text, error text, created_at timestamptz not null default now()
);
create index if not exists telegram_channel_due on public.telegram_channel_outbox(due_at) where status in('pending','processing');
alter table public.telegram_channel_config enable row level security;
alter table public.telegram_channel_outbox enable row level security;
revoke all on public.telegram_channel_config,public.telegram_channel_outbox from anon,authenticated;
grant select on public.telegram_channel_config,public.telegram_channel_outbox to authenticated;
grant all on public.telegram_channel_config,public.telegram_channel_outbox to service_role;
create policy telegram_channel_admin_read on public.telegram_channel_config for select to authenticated using(private.current_user_is_admin());
create policy telegram_channel_outbox_admin_read on public.telegram_channel_outbox for select to authenticated using(private.current_user_is_admin());

create or replace function private.telegram_worker_authorized_v154(p_secret text) returns boolean
language sql security definer set search_path='' as $$
 select p_secret is not null and length(p_secret)>=32 and p_secret is not distinct from
 (select decrypted_secret from vault.decrypted_secrets where name='skor_communication_worker_key');
$$;
revoke all on function private.telegram_worker_authorized_v154(text) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.telegram_worker_authorized_v154(text) to service_role;
create or replace function public.telegram_worker_authorized_v154(p_secret text) returns boolean
language sql security invoker set search_path='' as $$select private.telegram_worker_authorized_v154(p_secret)$$;
revoke all on function public.telegram_worker_authorized_v154(text) from public,anon,authenticated;
grant execute on function public.telegram_worker_authorized_v154(text) to service_role;

create or replace function private.capture_telegram_channel_v154() returns trigger
language plpgsql security definer set search_path='' as $$
declare cfg public.telegram_channel_config%rowtype; kind text; v_event_key text; old_status text; new_status text; title text; message text;
begin
 select * into cfg from public.telegram_channel_config where id='main' and enabled and verified_at is not null and chat_id is not null;
 if not found then return new; end if;
 if new.waug_event_id is not null then return new; end if;
 if not exists(select 1 from public.tournaments t where t.id=new.tournament_id and t.is_public is true and lower(t.status) not in('draft','cancelled','canceled')) then return new; end if;
 old_status:=lower(coalesce(old.status,''));new_status:=lower(coalesce(new.status,''));
 if new_status in('completed','ended','finished','ft','full time') and old_status not in('completed','ended','finished','ft','full time') then
  kind:='full_time';title:='Full time';v_event_key:='full_time:'||new.id;
 elsif new_status in('live','half time','in progress') and old_status not in('live','half time','in progress') then
  kind:='kickoff';title:='Kickoff';v_event_key:='kickoff:'||new.id;
 elsif new_status in('live','half time','in progress') and
  (coalesce(new.home_score,0)+coalesce(new.away_score,0))>(coalesce(old.home_score,0)+coalesce(old.away_score,0)) then
  kind:='goal';title:='Goal';v_event_key:='goal:'||new.id||':'||coalesce(new.home_score,0)||':'||coalesce(new.away_score,0);
 else return new; end if;
 message:=coalesce(new.home_team_name,'Home')||' '||coalesce(new.home_score,0)||' - '||coalesce(new.away_score,0)||' '||coalesce(new.away_team_name,'Away');
 insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url)
 values(v_event_key,new.id,cfg.chat_id,kind,title,message,'https://skor.africa/match-centre?match='||new.id)
 on conflict(event_key) do nothing;
 return new;
end $$;
revoke all on function private.capture_telegram_channel_v154() from public,anon,authenticated;
create trigger capture_telegram_channel_v154 after update of status,home_score,away_score on public.matches
 for each row execute function private.capture_telegram_channel_v154();

create or replace function public.claim_telegram_channel_v154(p_limit integer default 20) returns setof public.telegram_channel_outbox
language sql security invoker set search_path='' as $$
 with candidates as (
  select o.id from public.telegram_channel_outbox o join public.telegram_channel_config c on c.id='main' and c.enabled and c.chat_id=o.chat_id
  where ((o.status='pending' and o.due_at<=now()) or (o.status='processing' and o.locked_at<now()-interval '10 minutes')) and o.attempts<5
  order by o.due_at for update of o skip locked limit least(greatest(p_limit,1),20)
 ) update public.telegram_channel_outbox o set status='processing',attempts=o.attempts+1,locked_at=now()
 from candidates c where o.id=c.id returning o.*;
$$;
revoke all on function public.claim_telegram_channel_v154(integer) from public,anon,authenticated;
grant execute on function public.claim_telegram_channel_v154(integer) to service_role;
notify pgrst,'reload schema';
