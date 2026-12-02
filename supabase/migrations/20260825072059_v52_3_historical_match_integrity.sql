-- V52.3: evidence-based historical match reconciliation.
-- Scores without player evidence remain visible, but never create player appearances.

create table if not exists public.match_data_integrity (
  match_id text primary key references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  match_status text,
  home_score integer not null default 0,
  away_score integer not null default 0,
  score_goal_total integer not null default 0,
  verified_goal_events integer not null default 0,
  goal_gap integer not null default 0,
  lineup_player_count integer not null default 0,
  legacy_lineup_count integer not null default 0,
  report_count integer not null default 0,
  event_count integer not null default 0,
  linked_major_event_count integer not null default 0,
  player_record_count integer not null default 0,
  confirmed_appearance_count integer not null default 0,
  data_status text not null default 'pending'
    check (data_status in ('full_verified','partial_verified','score_only','mismatch','pending')),
  score_confirmation_status text not null default 'unconfirmed'
    check (score_confirmation_status in ('unconfirmed','organizer_confirmed','disputed')),
  requires_review boolean not null default true,
  enrichment_required boolean not null default true,
  review_reasons text[] not null default '{}',
  organizer_notes text,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_match_data_integrity_tournament
  on public.match_data_integrity(tournament_id, data_status);
create index if not exists idx_match_data_integrity_review
  on public.match_data_integrity(requires_review, calculated_at);

alter table public.match_data_integrity enable row level security;

drop policy if exists match_data_integrity_public_read on public.match_data_integrity;
create policy match_data_integrity_public_read
on public.match_data_integrity for select to anon, authenticated
using (true);

revoke all on public.match_data_integrity from public, anon, authenticated;
grant select (
  match_id,tournament_id,competition_id,match_status,home_score,away_score,
  score_goal_total,verified_goal_events,goal_gap,lineup_player_count,
  legacy_lineup_count,report_count,event_count,linked_major_event_count,
  player_record_count,confirmed_appearance_count,data_status,
  score_confirmation_status,requires_review,enrichment_required,review_reasons,
  confirmed_at,calculated_at,updated_at
) on public.match_data_integrity to anon, authenticated;

create or replace function private.refresh_match_data_integrity(p_match_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  v_goals integer := 0;
  v_events integer := 0;
  v_linked_major integer := 0;
  v_lineups integer := 0;
  v_legacy integer := 0;
  v_reports integer := 0;
  v_records integer := 0;
  v_confirmed integer := 0;
  v_score_total integer := 0;
  v_status text := 'pending';
  v_reasons text[] := '{}';
begin
  select * into m from public.matches where id = p_match_id;
  if not found then
    delete from public.match_data_integrity where match_id = p_match_id;
    return;
  end if;

  v_score_total := coalesce(m.home_score,0) + coalesce(m.away_score,0);

  select
    count(*)::integer,
    count(*) filter (where e.event_type in ('goal','penalty_goal','own_goal'))::integer,
    count(*) filter (
      where e.event_type in ('goal','penalty_goal','own_goal','yellow_card','red_card')
        and e.player_id is not null
    )::integer
  into v_events,v_goals,v_linked_major
  from public.match_events e
  where e.match_id = p_match_id
    and (e.status is null or lower(e.status) in ('approved','confirmed','verified','published'));

  select count(*)::integer into v_lineups
  from public.match_lineup_players where match_id = p_match_id;

  select
    (select count(*) from public.match_lineups where match_id = p_match_id)
    + (select count(*) from public.match_squads where match_id = p_match_id)
  into v_legacy;

  select
    (select count(*) from public.match_report_documents where match_id = p_match_id)
    + (select count(*) from public.referee_match_reports where match_id = p_match_id)
  into v_reports;

  select count(*)::integer,
         count(*) filter (where appearance_confirmed and verification_status <> 'disputed')::integer
  into v_records,v_confirmed
  from public.player_match_records where match_id = p_match_id;

  if v_events > 0 and v_score_total <> v_goals then
    v_status := 'mismatch';
    v_reasons := array_append(v_reasons,'score_goal_event_mismatch');
  elsif v_confirmed > 0 and (v_lineups + v_legacy) > 0 and v_score_total = v_goals then
    v_status := 'full_verified';
  elsif v_records > 0 or v_events > 0 or v_lineups > 0 or v_legacy > 0 or v_reports > 0 then
    v_status := 'partial_verified';
    if v_confirmed = 0 then v_reasons := array_append(v_reasons,'appearances_unconfirmed'); end if;
    if v_score_total <> v_goals then v_reasons := array_append(v_reasons,'score_not_fully_attributed'); end if;
  elsif lower(trim(coalesce(m.status,''))) in
    ('completed','complete','finished','full time','full_time','ended') then
    v_status := 'score_only';
    v_reasons := array_append(v_reasons,'no_player_evidence');
  else
    v_status := 'pending';
    v_reasons := array_append(v_reasons,'match_not_completed');
  end if;

  insert into public.match_data_integrity (
    match_id,tournament_id,competition_id,match_status,home_score,away_score,
    score_goal_total,verified_goal_events,goal_gap,lineup_player_count,
    legacy_lineup_count,report_count,event_count,linked_major_event_count,
    player_record_count,confirmed_appearance_count,data_status,
    requires_review,enrichment_required,review_reasons,calculated_at,updated_at
  ) values (
    m.id,m.tournament_id,m.competition_id,m.status,coalesce(m.home_score,0),coalesce(m.away_score,0),
    v_score_total,v_goals,v_score_total-v_goals,v_lineups,v_legacy,v_reports,v_events,
    v_linked_major,v_records,v_confirmed,v_status,
    v_status in ('mismatch','pending'),v_status <> 'full_verified',v_reasons,now(),now()
  )
  on conflict (match_id) do update set
    tournament_id=excluded.tournament_id,competition_id=excluded.competition_id,
    match_status=excluded.match_status,home_score=excluded.home_score,away_score=excluded.away_score,
    score_goal_total=excluded.score_goal_total,verified_goal_events=excluded.verified_goal_events,
    goal_gap=excluded.goal_gap,lineup_player_count=excluded.lineup_player_count,
    legacy_lineup_count=excluded.legacy_lineup_count,report_count=excluded.report_count,
    event_count=excluded.event_count,linked_major_event_count=excluded.linked_major_event_count,
    player_record_count=excluded.player_record_count,
    confirmed_appearance_count=excluded.confirmed_appearance_count,
    data_status=excluded.data_status,requires_review=excluded.requires_review,
    enrichment_required=excluded.enrichment_required,review_reasons=excluded.review_reasons,
    calculated_at=now(),updated_at=now();
end;
$$;

revoke all on function private.refresh_match_data_integrity(text) from public, anon, authenticated;
grant execute on function private.refresh_match_data_integrity(text) to service_role;

create table if not exists private.match_data_integrity_queue (
  match_id text primary key,
  queued_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text
);
revoke all on private.match_data_integrity_queue from public, anon, authenticated;

create or replace function private.enqueue_match_data_integrity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_match_id text;
begin
  v_match_id := case when tg_table_name = 'matches' then coalesce(new.id,old.id)
                     else coalesce(new.match_id,old.match_id) end;
  if v_match_id is not null then
    insert into private.match_data_integrity_queue(match_id,queued_at)
    values(v_match_id,now())
    on conflict(match_id) do update set queued_at=excluded.queued_at;
  end if;
  return coalesce(new,old);
end;
$$;
revoke all on function private.enqueue_match_data_integrity() from public, anon, authenticated;

create or replace function private.process_match_data_integrity_queue(p_limit integer default 100)
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_processed integer := 0;
begin
  for r in
    select match_id from private.match_data_integrity_queue
    order by queued_at limit greatest(1,least(p_limit,500)) for update skip locked
  loop
    begin
      perform private.refresh_match_data_integrity(r.match_id);
      delete from private.match_data_integrity_queue where match_id=r.match_id;
      v_processed := v_processed + 1;
    exception when others then
      update private.match_data_integrity_queue
      set attempts=attempts+1,last_error=sqlerrm,queued_at=now()
      where match_id=r.match_id;
    end;
  end loop;
  return v_processed;
end;
$$;
revoke all on function private.process_match_data_integrity_queue(integer) from public, anon, authenticated;
grant execute on function private.process_match_data_integrity_queue(integer) to service_role;

drop trigger if exists z_queue_match_integrity_from_matches on public.matches;
create trigger z_queue_match_integrity_from_matches
after insert or update of status,home_score,away_score on public.matches
for each row execute function private.enqueue_match_data_integrity();

drop trigger if exists z_queue_match_integrity_from_events on public.match_events;
create trigger z_queue_match_integrity_from_events
after insert or update or delete on public.match_events
for each row execute function private.enqueue_match_data_integrity();

drop trigger if exists z_queue_match_integrity_from_records on public.player_match_records;
create trigger z_queue_match_integrity_from_records
after insert or update or delete on public.player_match_records
for each row execute function private.enqueue_match_data_integrity();

create or replace function public.confirm_historical_match_data(
  p_match_id text,
  p_confirmation_type text,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype; i public.match_data_integrity%rowtype;
begin
  select * into m from public.matches where id=p_match_id;
  if not found then raise exception 'Match not found'; end if;
  if not private.can_manage_tournament(m.tournament_id) and not private.current_user_is_admin() then
    raise exception 'Not authorized';
  end if;
  if p_confirmation_type not in ('score_only','partial_evidence','full_record') then
    raise exception 'Unsupported confirmation type';
  end if;

  perform private.refresh_match_data_integrity(p_match_id);
  select * into i from public.match_data_integrity where match_id=p_match_id;

  if p_confirmation_type='partial_evidence' and i.player_record_count=0 then
    raise exception 'Player evidence is required for a partial evidence confirmation';
  end if;
  if p_confirmation_type='full_record' and i.data_status<>'full_verified' then
    raise exception 'A full record requires aligned goals, player appearances and a lineup or team sheet';
  end if;

  update public.match_data_integrity set
    score_confirmation_status='organizer_confirmed',organizer_notes=nullif(trim(p_notes),''),
    confirmed_by=(select auth.uid()),confirmed_at=now(),updated_at=now(),
    requires_review=case when data_status='mismatch' then true else false end
  where match_id=p_match_id;

  return jsonb_build_object(
    'ok',true,'match_id',p_match_id,'confirmation_type',p_confirmation_type,
    'data_status',i.data_status,
    'player_stats_created',false,
    'message','Score confirmation does not create player appearances or goal scorers.'
  );
end;
$$;
revoke all on function public.confirm_historical_match_data(text,text,text) from public,anon;
grant execute on function public.confirm_historical_match_data(text,text,text) to authenticated;

do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    if not exists(select 1 from cron.job where jobname='match-data-integrity-every-minute') then
      perform cron.schedule(
        'match-data-integrity-every-minute','* * * * *',
        'select private.process_match_data_integrity_queue(200)'
      );
    end if;
  end if;
end $$;

do $$ declare r record; begin
  for r in select id from public.matches loop
    perform private.refresh_match_data_integrity(r.id);
  end loop;
end $$;
