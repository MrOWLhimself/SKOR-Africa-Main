-- SKOR Organizer Acquisition System and match lineup deadline controls.

create table if not exists public.organizer_demo_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text,
  organization_name text,
  organizer_type text not null default 'competition_organizer',
  country_code text default 'NG',
  expected_teams integer,
  preferred_channel text not null default 'whatsapp',
  preferred_time text,
  message text,
  source_path text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  referral_code text,
  status text not null default 'new' check (status in ('new','contacted','demo_booked','qualified','won','lost')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizer_campaign_links (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  code text not null unique,
  destination_path text not null default '/organizers',
  utm_source text not null default 'organizer_referral',
  utm_medium text not null default 'referral',
  utm_campaign text,
  clicks integer not null default 0,
  registrations integer not null default 0,
  competitions_created integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizer_followup_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sequence_step smallint not null check (sequence_step between 1 and 5),
  channel text not null check (channel in ('email','whatsapp','in_app')),
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (status in ('pending','ready','sent','cancelled','failed')),
  template_key text not null,
  payload jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  unique(user_id, sequence_step, channel)
);

create table if not exists public.match_lineup_submissions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  team_id text not null references public.teams(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'submitted' check (status in ('draft','submitted','approved','returned')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(match_id, team_id)
);

alter table public.matches add column if not exists lineup_cutoff_minutes integer not null default 60;
alter table public.matches add constraint matches_lineup_cutoff_range check (lineup_cutoff_minutes between 60 and 70) not valid;
alter table public.matches validate constraint matches_lineup_cutoff_range;

create index if not exists organizer_demo_requests_status_created_idx on public.organizer_demo_requests(status, created_at desc);
create index if not exists organizer_campaign_links_owner_idx on public.organizer_campaign_links(owner_user_id, created_at desc);
create index if not exists organizer_followup_queue_due_idx on public.organizer_followup_queue(status, scheduled_for);
create index if not exists organizer_followup_queue_user_idx on public.organizer_followup_queue(user_id);
create index if not exists match_lineup_submissions_match_idx on public.match_lineup_submissions(match_id, team_id);

alter table public.organizer_demo_requests enable row level security;
alter table public.organizer_campaign_links enable row level security;
alter table public.organizer_followup_queue enable row level security;
alter table public.match_lineup_submissions enable row level security;

grant insert on public.organizer_demo_requests to anon, authenticated;
grant select, update, delete on public.organizer_demo_requests to authenticated;
grant select, insert, update, delete on public.organizer_campaign_links to authenticated;
grant select, update on public.organizer_followup_queue to authenticated;
grant select, insert, update on public.match_lineup_submissions to authenticated;

create policy demo_request_public_insert on public.organizer_demo_requests for insert to anon, authenticated with check (true);
create policy demo_request_admin_select on public.organizer_demo_requests for select to authenticated using ((select private.current_user_is_admin()));
create policy demo_request_admin_update on public.organizer_demo_requests for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));
create policy demo_request_admin_delete on public.organizer_demo_requests for delete to authenticated using ((select private.current_user_is_admin()));

create policy campaign_links_owner_select on public.organizer_campaign_links for select to authenticated using ((select auth.uid()) = owner_user_id or (select private.current_user_is_admin()));
create policy campaign_links_owner_insert on public.organizer_campaign_links for insert to authenticated with check ((select auth.uid()) = owner_user_id);
create policy campaign_links_owner_update on public.organizer_campaign_links for update to authenticated using ((select auth.uid()) = owner_user_id or (select private.current_user_is_admin())) with check ((select auth.uid()) = owner_user_id or (select private.current_user_is_admin()));
create policy campaign_links_owner_delete on public.organizer_campaign_links for delete to authenticated using ((select auth.uid()) = owner_user_id or (select private.current_user_is_admin()));

create policy followups_owner_select on public.organizer_followup_queue for select to authenticated using ((select auth.uid()) = user_id or (select private.current_user_is_admin()));
create policy followups_admin_update on public.organizer_followup_queue for update to authenticated using ((select private.current_user_is_admin())) with check ((select private.current_user_is_admin()));

create policy lineup_submission_team_select on public.match_lineup_submissions for select to authenticated using (private.can_manage_team(team_id) or private.can_manage_match(match_id) or (select private.current_user_is_admin()));
create policy lineup_submission_team_insert on public.match_lineup_submissions for insert to authenticated with check ((select auth.uid()) = submitted_by and private.can_manage_team(team_id));
create policy lineup_submission_team_update on public.match_lineup_submissions for update to authenticated using (private.can_manage_team(team_id) or private.can_manage_match(match_id)) with check (private.can_manage_team(team_id) or private.can_manage_match(match_id));

create or replace function public.match_lineup_window(p_match_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'match_id', m.id,
    'kickoff_at', case when m.match_date is not null and nullif(m.match_time,'') is not null then (m.match_date::text || ' ' || m.match_time)::timestamp at time zone coalesce(t.timezone,'Africa/Lagos') else null end,
    'cutoff_minutes', m.lineup_cutoff_minutes,
    'closes_at', case when m.match_date is not null and nullif(m.match_time,'') is not null then ((m.match_date::text || ' ' || m.match_time)::timestamp at time zone coalesce(t.timezone,'Africa/Lagos')) - make_interval(mins => m.lineup_cutoff_minutes) else null end,
    'is_open', case when m.match_date is null or nullif(m.match_time,'') is null then false else now() < (((m.match_date::text || ' ' || m.match_time)::timestamp at time zone coalesce(t.timezone,'Africa/Lagos')) - make_interval(mins => m.lineup_cutoff_minutes)) end
  )
  from public.matches m left join public.tournaments t on t.id=m.tournament_id where m.id=p_match_id;
$$;
grant execute on function public.match_lineup_window(text) to anon, authenticated;

create or replace function public.submit_match_lineup(p_match_id text, p_team_id text, p_players jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_match public.matches%rowtype; v_tz text; v_closes timestamptz; v_lineup_id text; v_count int;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not private.can_manage_team(p_team_id) then raise exception 'You do not manage this team'; end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if p_team_id is distinct from v_match.home_team_id and p_team_id is distinct from v_match.away_team_id then raise exception 'Team is not playing in this match'; end if;
  if v_match.match_date is null or nullif(v_match.match_time,'') is null then raise exception 'Organizer must set match date and kickoff time first'; end if;
  select coalesce(timezone,'Africa/Lagos') into v_tz from public.tournaments where id=v_match.tournament_id;
  v_closes := ((v_match.match_date::text || ' ' || v_match.match_time)::timestamp at time zone coalesce(v_tz,'Africa/Lagos')) - make_interval(mins => v_match.lineup_cutoff_minutes);
  if now() >= v_closes then raise exception 'Lineup submission closed % minutes before kickoff', v_match.lineup_cutoff_minutes; end if;
  if jsonb_typeof(p_players) <> 'array' then raise exception 'Players must be an array'; end if;
  select count(*) into v_count from jsonb_array_elements(p_players);
  if v_count < 1 or v_count > 23 then raise exception 'Select between 1 and 23 players'; end if;
  if (select count(*) from jsonb_array_elements(p_players) x where coalesce((x->>'is_starting')::boolean,false)) > 11 then raise exception 'A football lineup cannot have more than 11 starters'; end if;
  select id into v_lineup_id from public.match_lineup_submissions where match_id=p_match_id and team_id=p_team_id;
  if v_lineup_id is null then
    insert into public.match_lineup_submissions(match_id,team_id,submitted_by) values(p_match_id,p_team_id,auth.uid()) returning id::text into v_lineup_id;
  else
    update public.match_lineup_submissions set submitted_by=auth.uid(),status='submitted',submitted_at=now(),updated_at=now() where id::text=v_lineup_id;
  end if;
  delete from public.match_lineup_players where match_id=p_match_id and team_id=p_team_id;
  insert into public.match_lineup_players(lineup_id,match_id,team_id,player_id,tournament_player_id,display_name,position,jersey_number,is_starting,is_substitute,is_captain,order_index,created_by)
  select v_lineup_id,p_match_id,p_team_id,x->>'player_id',coalesce(x->>'tournament_player_id',x->>'player_id'),x->>'display_name',x->>'position',nullif(x->>'jersey_number','')::numeric,coalesce((x->>'is_starting')::boolean,false),not coalesce((x->>'is_starting')::boolean,false),coalesce((x->>'is_captain')::boolean,false),ord-1,auth.uid()
  from jsonb_array_elements(p_players) with ordinality as a(x,ord);
  return jsonb_build_object('success',true,'submission_id',v_lineup_id,'player_count',v_count,'closes_at',v_closes);
end;
$$;
revoke all on function public.submit_match_lineup(text,text,jsonb) from public, anon;
grant execute on function public.submit_match_lineup(text,text,jsonb) to authenticated;

create or replace function private.queue_organizer_followups()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if coalesce(new.raw_user_meta_data->>'role','')='organizer' then
    insert into public.organizer_followup_queue(user_id,sequence_step,channel,scheduled_for,template_key,payload) values
      (new.id,1,'in_app',new.created_at + interval '2 hours','finish_setup',jsonb_build_object('email',new.email)),
      (new.id,2,'email',new.created_at + interval '1 day','create_first_competition',jsonb_build_object('email',new.email)),
      (new.id,3,'in_app',new.created_at + interval '3 days','book_onboarding',jsonb_build_object('email',new.email))
    on conflict do nothing;
  end if;
  return new;
end; $$;
drop trigger if exists queue_organizer_followups_on_signup on auth.users;
create trigger queue_organizer_followups_on_signup after insert on auth.users for each row execute function private.queue_organizer_followups();

create or replace function private.cancel_followups_after_competition()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.organizer_followup_queue set status='cancelled' where user_id=new.created_by and status in ('pending','ready');
  return new;
end; $$;
drop trigger if exists cancel_followups_after_competition on public.competitions;
create trigger cancel_followups_after_competition after insert on public.competitions for each row when (new.created_by is not null) execute function private.cancel_followups_after_competition();

create or replace function public.claim_due_organizer_followups()
returns integer language plpgsql security definer set search_path='' as $$
declare v_count int;
begin
  update public.organizer_followup_queue q set status='ready'
  where q.status='pending' and q.scheduled_for <= now()
    and not exists(select 1 from public.competitions c where c.created_by=q.user_id);
  get diagnostics v_count=row_count;
  return v_count;
end; $$;
revoke all on function public.claim_due_organizer_followups() from public, anon, authenticated;
grant execute on function public.claim_due_organizer_followups() to service_role;

do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='skor-organizer-followup-queue';
    perform cron.schedule('skor-organizer-followup-queue','*/15 * * * *','select public.claim_due_organizer_followups()');
  end if;
exception when undefined_table then null; end $$;
