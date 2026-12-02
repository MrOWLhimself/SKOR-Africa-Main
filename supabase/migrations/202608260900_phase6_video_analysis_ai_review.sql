-- SKOR Africa Phase 6: video synchronization and human-reviewed AI suggestions.
-- public.match_events remains the canonical official event store.

create table if not exists public.match_video_sources (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  provider text not null default 'YOUTUBE' check (provider in ('YOUTUBE')),
  source_url text not null,
  provider_video_id text,
  title text,
  is_primary boolean not null default false,
  match_start_offset_seconds integer not null default 0 check (match_start_offset_seconds >= 0),
  is_enabled boolean not null default true,
  created_by uuid not null default auth.uid(),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_match_video_sources_match on public.match_video_sources(match_id, is_enabled, is_primary desc, created_at desc);
create unique index if not exists uq_match_video_primary on public.match_video_sources(match_id) where is_primary and is_enabled;

create table if not exists public.match_video_sync_points (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  video_source_id uuid not null references public.match_video_sources(id) on delete cascade,
  match_period text,
  match_minute integer not null check (match_minute between 0 and 150),
  match_second integer not null default 0 check (match_second between 0 and 59),
  video_seconds integer not null check (video_seconds >= 0),
  note text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique(video_source_id, match_minute, match_second)
);
create index if not exists idx_match_video_sync_points_clock on public.match_video_sync_points(video_source_id, match_minute, match_second);

create table if not exists public.match_ai_event_suggestions (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  video_source_id uuid references public.match_video_sources(id) on delete set null,
  event_type text not null,
  suggested_video_seconds integer check (suggested_video_seconds is null or suggested_video_seconds >= 0),
  suggested_match_minute integer not null default 0 check (suggested_match_minute between 0 and 150),
  suggested_match_second integer not null default 0 check (suggested_match_second between 0 and 59),
  suggested_period text,
  team_id text,
  player_id text,
  related_player_id text,
  confidence numeric(5,4) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  position_x numeric(6,3) check (position_x is null or (position_x >= 0 and position_x <= 100)),
  position_y numeric(6,3) check (position_y is null or (position_y >= 0 and position_y <= 100)),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING' check (status in ('PENDING','CONFIRMED','REJECTED')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  official_event_id text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_match_ai_suggestions_review on public.match_ai_event_suggestions(match_id, status, created_at desc);

alter table public.match_video_sources enable row level security;
alter table public.match_video_sync_points enable row level security;
alter table public.match_ai_event_suggestions enable row level security;

create or replace function private.phase6_can_analyse_match(p_match_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.phase5_can_operate_match(p_match_id) or private.can_manage_match(p_match_id);
$$;

create policy match_video_sources_read on public.match_video_sources for select to authenticated using (private.phase6_can_analyse_match(match_id));
create policy match_video_sync_points_read on public.match_video_sync_points for select to authenticated using (private.phase6_can_analyse_match(match_id));
create policy match_ai_event_suggestions_read on public.match_ai_event_suggestions for select to authenticated using (private.phase6_can_analyse_match(match_id));

create or replace function public.save_match_video_source(
  p_match_id text,
  p_source_url text,
  p_provider_video_id text default null,
  p_title text default null,
  p_is_primary boolean default true,
  p_match_start_offset_seconds integer default 0
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.match_video_sources%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase6_can_analyse_match(p_match_id) then raise exception 'You cannot manage video for this match'; end if;
  if coalesce(trim(p_source_url),'')='' then raise exception 'Video URL required'; end if;
  if p_match_start_offset_seconds < 0 then raise exception 'Invalid video offset'; end if;
  if p_is_primary then update public.match_video_sources set is_primary=false, updated_at=now(), updated_by=auth.uid() where match_id=p_match_id and is_primary; end if;
  insert into public.match_video_sources(match_id,source_url,provider_video_id,title,is_primary,match_start_offset_seconds,created_by,updated_by)
  values(p_match_id,trim(p_source_url),nullif(trim(coalesce(p_provider_video_id,'')),''),nullif(trim(coalesce(p_title,'')),''),p_is_primary,p_match_start_offset_seconds,auth.uid(),auth.uid())
  returning * into v;
  return to_jsonb(v);
end$$;

create or replace function public.add_match_video_sync_point(
  p_match_id text,
  p_video_source_id uuid,
  p_match_period text,
  p_match_minute integer,
  p_match_second integer default 0,
  p_video_seconds integer default 0,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.match_video_sync_points%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase6_can_analyse_match(p_match_id) then raise exception 'You cannot synchronize this match'; end if;
  if not exists(select 1 from public.match_video_sources s where s.id=p_video_source_id and s.match_id=p_match_id and s.is_enabled) then raise exception 'Video source not found'; end if;
  insert into public.match_video_sync_points(match_id,video_source_id,match_period,match_minute,match_second,video_seconds,note,created_by)
  values(p_match_id,p_video_source_id,p_match_period,p_match_minute,p_match_second,p_video_seconds,p_note,auth.uid())
  on conflict(video_source_id,match_minute,match_second) do update set match_period=excluded.match_period,video_seconds=excluded.video_seconds,note=excluded.note,created_by=auth.uid(),created_at=now()
  returning * into v;
  return to_jsonb(v);
end$$;

create or replace function private.phase6_video_seconds(
  p_source_id uuid, p_minute integer, p_second integer
) returns integer language plpgsql stable security definer set search_path='' as $$
declare s public.match_video_sources%rowtype; sp public.match_video_sync_points%rowtype; event_clock integer;
begin
  select * into s from public.match_video_sources where id=p_source_id and is_enabled;
  if not found then return null; end if;
  event_clock := greatest(coalesce(p_minute,0),0)*60 + greatest(coalesce(p_second,0),0);
  select * into sp from public.match_video_sync_points where video_source_id=p_source_id
    order by abs((match_minute*60+match_second)-event_clock), created_at desc limit 1;
  if found then return greatest(0, sp.video_seconds + event_clock - (sp.match_minute*60+sp.match_second)); end if;
  return greatest(0, s.match_start_offset_seconds + event_clock);
end$$;

create or replace function public.get_match_video_timeline(p_match_id text, p_video_source_id uuid default null)
returns table(
  event_id text, event_type text, minute integer, second integer, period text, team_id text, player_id text,
  related_player_id text, position_x numeric, position_y numeric, video_source_id uuid, video_seconds integer, source_url text, provider_video_id text
)
language plpgsql stable security definer set search_path='' as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase6_can_analyse_match(p_match_id) then raise exception 'You cannot view this match video timeline'; end if;
  sid := p_video_source_id;
  if sid is null then select s.id into sid from public.match_video_sources s where s.match_id=p_match_id and s.is_enabled order by s.is_primary desc,s.created_at desc limit 1; end if;
  return query
  select e.id,e.event_type,e.minute,e.event_second,e.period,e.team_id,e.player_id,e.related_player_id,e.position_x,e.position_y,
         s.id,private.phase6_video_seconds(s.id,e.minute,e.event_second),s.source_url,s.provider_video_id
  from public.match_events e join public.match_video_sources s on s.id=sid and s.match_id=e.match_id
  where e.match_id=p_match_id order by e.minute,e.event_second,e.created_at;
end$$;

create or replace function public.submit_match_ai_event_suggestion(
  p_match_id text,
  p_video_source_id uuid,
  p_event_type text,
  p_suggested_video_seconds integer,
  p_suggested_match_minute integer,
  p_suggested_match_second integer default 0,
  p_suggested_period text default null,
  p_team_id text default null,
  p_player_id text default null,
  p_related_player_id text default null,
  p_confidence numeric default null,
  p_position_x numeric default null,
  p_position_y numeric default null,
  p_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.match_ai_event_suggestions%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.phase6_can_analyse_match(p_match_id) then raise exception 'You cannot add AI suggestions to this match'; end if;
  insert into public.match_ai_event_suggestions(match_id,video_source_id,event_type,suggested_video_seconds,suggested_match_minute,suggested_match_second,suggested_period,team_id,player_id,related_player_id,confidence,position_x,position_y,payload,created_by)
  values(p_match_id,p_video_source_id,lower(trim(p_event_type)),p_suggested_video_seconds,p_suggested_match_minute,p_suggested_match_second,p_suggested_period,p_team_id,p_player_id,p_related_player_id,p_confidence,p_position_x,p_position_y,coalesce(p_payload,'{}'::jsonb),auth.uid()) returning * into v;
  return to_jsonb(v);
end$$;

create or replace function public.review_match_ai_event_suggestion(
  p_suggestion_id uuid,
  p_action text,
  p_session_id uuid default null,
  p_note text default null,
  p_team_id text default null,
  p_player_id text default null,
  p_related_player_id text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.match_ai_event_suggestions%rowtype; ev jsonb; action_name text:=upper(trim(coalesce(p_action,'')));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into s from public.match_ai_event_suggestions where id=p_suggestion_id for update;
  if not found then raise exception 'Suggestion not found'; end if;
  if not private.phase6_can_analyse_match(s.match_id) then raise exception 'You cannot review this suggestion'; end if;
  if s.status<>'PENDING' then raise exception 'Suggestion already reviewed'; end if;
  if action_name='REJECT' then
    update public.match_ai_event_suggestions set status='REJECTED',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,updated_at=now() where id=s.id returning * into s;
    return to_jsonb(s);
  elsif action_name<>'CONFIRM' then raise exception 'Action must be CONFIRM or REJECT'; end if;
  if p_session_id is null then raise exception 'Active operator session required to confirm an AI suggestion'; end if;
  ev := public.operator_record_match_event(
    s.match_id,p_session_id,coalesce(p_team_id,s.team_id),coalesce(p_player_id,s.player_id),coalesce(p_related_player_id,s.related_player_id),
    s.event_type,s.suggested_match_minute,s.suggested_match_second,s.suggested_period,null,null,s.position_x,s.position_y,
    coalesce(s.payload,'{}'::jsonb)||jsonb_build_object('ai_suggestion_id',s.id,'ai_confidence',s.confidence,'ai_reviewed',true)
  );
  update public.match_ai_event_suggestions set status='CONFIRMED',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,official_event_id=ev->>'id',updated_at=now() where id=s.id returning * into s;
  return to_jsonb(s);
end$$;

revoke all on function public.save_match_video_source(text,text,text,text,boolean,integer) from public;
revoke all on function public.add_match_video_sync_point(text,uuid,text,integer,integer,integer,text) from public;
revoke all on function public.get_match_video_timeline(text,uuid) from public;
revoke all on function public.submit_match_ai_event_suggestion(text,uuid,text,integer,integer,integer,text,text,text,text,numeric,numeric,numeric,jsonb) from public;
revoke all on function public.review_match_ai_event_suggestion(uuid,text,uuid,text,text,text,text) from public;
grant execute on function public.save_match_video_source(text,text,text,text,boolean,integer) to authenticated;
grant execute on function public.add_match_video_sync_point(text,uuid,text,integer,integer,integer,text) to authenticated;
grant execute on function public.get_match_video_timeline(text,uuid) to authenticated;
grant execute on function public.submit_match_ai_event_suggestion(text,uuid,text,integer,integer,integer,text,text,text,text,numeric,numeric,numeric,jsonb) to authenticated;
grant execute on function public.review_match_ai_event_suggestion(uuid,text,uuid,text,text,text,text) to authenticated;

-- Explicit API grant hardening. PostgREST anon must never manage or review match video intelligence.
revoke execute on function public.save_match_video_source(text,text,text,text,boolean,integer) from anon;
revoke execute on function public.add_match_video_sync_point(text,uuid,text,integer,integer,integer,text) from anon;
revoke execute on function public.get_match_video_timeline(text,uuid) from anon;
revoke execute on function public.submit_match_ai_event_suggestion(text,uuid,text,integer,integer,integer,text,text,text,text,numeric,numeric,numeric,jsonb) from anon;
revoke execute on function public.review_match_ai_event_suggestion(uuid,text,uuid,text,text,text,text) from anon;
