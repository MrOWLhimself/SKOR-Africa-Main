-- One canonical player-per-match ledger for public statistics.
-- Registration rows never count as appearances. Evidence comes from lineups,
-- substitutions, match events, team sheets or an organizer confirmation.

create table if not exists public.player_match_records (
  id uuid primary key default gen_random_uuid(),
  record_key text not null unique,
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text,
  competition_id text,
  season_id text,
  team_id text,
  tournament_player_id text references public.tournament_players(id) on delete set null,
  profile_id text references public.player_profiles(id) on delete set null,
  player_name text not null,
  is_starter boolean not null default false,
  entered_minute integer,
  exited_minute integer,
  minutes_played integer,
  goals integer not null default 0,
  assists integer not null default 0,
  yellow_cards integer not null default 0,
  red_cards integer not null default 0,
  own_goals integer not null default 0,
  goalkeeper_saves integer not null default 0,
  appearance_confirmed boolean not null default true,
  evidence_source text not null check (evidence_source in ('lineup','substitution','match_event','team_sheet','organizer_confirmation')),
  verification_status text not null default 'reconstructed' check (verification_status in ('reconstructed','verified','organizer_confirmed','disputed')),
  confidence smallint not null default 60 check (confidence between 0 and 100),
  source_ids jsonb not null default '[]'::jsonb,
  evidence_url text,
  notes text,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_player_match_records_profile on public.player_match_records(profile_id, match_id);
create index if not exists idx_player_match_records_tournament_player on public.player_match_records(tournament_player_id, match_id);
create index if not exists idx_player_match_records_tournament on public.player_match_records(tournament_id, match_id);

create table if not exists public.player_appearance_confirmations (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  tournament_id text not null,
  team_id text,
  tournament_player_id text references public.tournament_players(id) on delete cascade,
  profile_id text references public.player_profiles(id) on delete set null,
  player_name text not null,
  appearance_confirmed boolean not null default true,
  is_starter boolean not null default false,
  entered_minute integer,
  exited_minute integer,
  minutes_played integer,
  evidence_type text not null default 'organizer_confirmation' check (evidence_type in ('team_sheet','match_report','organizer_confirmation')),
  evidence_url text,
  notes text,
  confirmed_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, tournament_player_id)
);

alter table public.player_match_records enable row level security;
alter table public.player_appearance_confirmations enable row level security;

drop policy if exists player_match_records_public_read on public.player_match_records;
create policy player_match_records_public_read
on public.player_match_records for select to anon, authenticated
using (
  verification_status in ('reconstructed','verified','organizer_confirmed')
  and appearance_confirmed = true
  and (profile_id is null or exists (
    select 1 from public.player_profiles p where p.id = profile_id and p.is_public = true
  ))
);

drop policy if exists player_confirmations_manager_read on public.player_appearance_confirmations;
create policy player_confirmations_manager_read
on public.player_appearance_confirmations for select to authenticated
using (private.can_manage_tournament(tournament_id));

drop policy if exists player_confirmations_manager_insert on public.player_appearance_confirmations;
create policy player_confirmations_manager_insert
on public.player_appearance_confirmations for insert to authenticated
with check (private.can_manage_tournament(tournament_id) and confirmed_by = (select auth.uid()));

drop policy if exists player_confirmations_manager_update on public.player_appearance_confirmations;
create policy player_confirmations_manager_update
on public.player_appearance_confirmations for update to authenticated
using (private.can_manage_tournament(tournament_id))
with check (private.can_manage_tournament(tournament_id) and confirmed_by = (select auth.uid()));

drop policy if exists player_confirmations_manager_delete on public.player_appearance_confirmations;
create policy player_confirmations_manager_delete
on public.player_appearance_confirmations for delete to authenticated
using (private.can_manage_tournament(tournament_id));

grant select on public.player_match_records to anon, authenticated;
grant select, insert, update, delete on public.player_appearance_confirmations to authenticated;

create or replace function private.player_record_identity(
  p_match_id text,
  p_tournament_player_id text,
  p_profile_id text,
  p_player_id text,
  p_player_name text
) returns text language sql immutable as $$
  select p_match_id || ':' || coalesce(
    nullif(p_tournament_player_id,''),
    nullif(p_profile_id,''),
    nullif(p_player_id,''),
    regexp_replace(lower(trim(coalesce(p_player_name,'unknown'))), '[^a-z0-9]+', '-', 'g')
  );
$$;

create or replace function private.rebuild_player_match_records(p_match_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then return; end if;

  delete from public.player_match_records
  where match_id = p_match_id and evidence_source <> 'organizer_confirmation';

  -- Modern lineups. A named substitute counts only after an entry minute exists.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(lp.match_id,tp.id,tp.profile_id,lp.player_id,lp.display_name),
    lp.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,lp.team_id,
    tp.id,tp.profile_id,coalesce(nullif(lp.display_name,''),tp.display_name,'Unknown player'),
    coalesce(lp.is_starting,false),
    case when lp.is_starting then 0 else lp.subbed_in_minute::int end,
    lp.subbed_out_minute::int,
    greatest(0,coalesce(lp.subbed_out_minute::int,v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),90) - coalesce(case when lp.is_starting then 0 else lp.subbed_in_minute::int end,0)),
    case when lp.is_starting then 'lineup' else 'substitution' end,
    'verified',case when lp.is_starting then 95 else 100 end,jsonb_build_array(lp.id)
  from public.match_lineup_players lp
  left join public.tournament_players tp on tp.id = lp.tournament_player_id or tp.id = lp.player_id
  where lp.match_id = p_match_id and (lp.is_starting = true or lp.subbed_in_minute is not null)
  on conflict (record_key) do update set
    is_starter = excluded.is_starter, entered_minute = excluded.entered_minute,
    exited_minute = excluded.exited_minute, minutes_played = excluded.minutes_played,
    evidence_source = excluded.evidence_source, verification_status = excluded.verification_status,
    confidence = excluded.confidence, source_ids = excluded.source_ids, updated_at = now();

  -- Legacy starting lineups and imported team sheets.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(l.match_id,tp.id,tp.profile_id,l.player_id,l.player_name),
    l.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,l.team_id,
    tp.id,tp.profile_id,coalesce(nullif(l.player_name,''),tp.display_name,'Unknown player'),true,0,
    v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),
    'team_sheet','reconstructed',85,jsonb_build_array(l.id)
  from public.match_lineups l
  left join public.tournament_players tp on tp.id = l.player_id
  where l.match_id = p_match_id and l.is_starter = true
  on conflict (record_key) do nothing;

  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,
    minutes_played,evidence_source,verification_status,confidence,source_ids
  )
  select private.player_record_identity(s.match_id,tp.id,tp.profile_id,s.player_id,s.player_name),
    s.match_id,v_match.tournament_id,v_match.competition_id,v_match.season_id,s.team_id,
    tp.id,tp.profile_id,coalesce(nullif(s.player_name,''),tp.display_name,'Unknown player'),true,0,
    v_match.period_duration_minutes * coalesce(v_match.regulation_periods,2),
    'team_sheet','reconstructed',80,jsonb_build_array(s.id)
  from public.match_squads s
  left join public.tournament_players tp on tp.id = s.player_id
  where s.match_id = p_match_id and s.is_starter = true
  on conflict (record_key) do nothing;

  -- Approved events prove that the named player entered the match. They do not prove minutes.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,evidence_source,
    verification_status,confidence,source_ids,goals,assists,yellow_cards,red_cards,own_goals,goalkeeper_saves
  )
  select private.player_record_identity(e.match_id,tp.id,coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name),
    e.match_id,coalesce(e.tournament_id,v_match.tournament_id),coalesce(e.competition_id,v_match.competition_id),
    coalesce(e.season_id,v_match.season_id),e.team_id,tp.id,coalesce(e.profile_id,tp.profile_id),
    coalesce(nullif(e.player_name,''),tp.display_name,'Unknown player'),false,'match_event','reconstructed',70,
    jsonb_agg(e.id order by e.created_at),
    count(*) filter (where e.event_type in ('goal','penalty_goal')),
    count(*) filter (where e.event_type = 'assist'),
    count(*) filter (where e.event_type = 'yellow_card'),
    count(*) filter (where e.event_type = 'red_card'),
    count(*) filter (where e.event_type = 'own_goal'),
    count(*) filter (where e.event_type = 'goalkeeper_save')
  from public.match_events e
  left join public.tournament_players tp on tp.id = e.player_id
  where e.match_id = p_match_id and (e.status is null or e.status = 'approved')
    and e.player_id is not null
  group by e.match_id,e.tournament_id,e.competition_id,e.season_id,e.team_id,tp.id,
    coalesce(e.profile_id,tp.profile_id),e.player_id,e.player_name,tp.display_name
  on conflict (record_key) do update set
    goals = excluded.goals, assists = excluded.assists,
    yellow_cards = excluded.yellow_cards, red_cards = excluded.red_cards,
    own_goals = excluded.own_goals, goalkeeper_saves = excluded.goalkeeper_saves,
    source_ids = public.player_match_records.source_ids || excluded.source_ids,
    confidence = greatest(public.player_match_records.confidence, excluded.confidence),
    updated_at = now();

  -- Organizer confirmations override reconstructed evidence.
  insert into public.player_match_records (
    record_key,match_id,tournament_id,competition_id,season_id,team_id,
    tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,
    minutes_played,appearance_confirmed,evidence_source,verification_status,confidence,
    evidence_url,notes,confirmed_by,confirmed_at,source_ids
  )
  select private.player_record_identity(c.match_id,c.tournament_player_id,c.profile_id,c.tournament_player_id,c.player_name),
    c.match_id,c.tournament_id,v_match.competition_id,v_match.season_id,c.team_id,
    c.tournament_player_id,coalesce(c.profile_id,tp.profile_id),c.player_name,c.is_starter,
    c.entered_minute,c.exited_minute,c.minutes_played,c.appearance_confirmed,
    'organizer_confirmation','organizer_confirmed',100,c.evidence_url,c.notes,c.confirmed_by,c.confirmed_at,
    jsonb_build_array(c.id)
  from public.player_appearance_confirmations c
  left join public.tournament_players tp on tp.id = c.tournament_player_id
  where c.match_id = p_match_id
  on conflict (record_key) do update set
    is_starter=excluded.is_starter,entered_minute=excluded.entered_minute,
    exited_minute=excluded.exited_minute,minutes_played=excluded.minutes_played,
    appearance_confirmed=excluded.appearance_confirmed,evidence_source=excluded.evidence_source,
    verification_status=excluded.verification_status,confidence=100,evidence_url=excluded.evidence_url,
    notes=excluded.notes,confirmed_by=excluded.confirmed_by,confirmed_at=excluded.confirmed_at,
    updated_at=now();

  -- Keep tournament and permanent profile totals connected to the canonical ledger.
  update public.tournament_players tp set appearances = s.appearances
  from (
    select tournament_player_id,count(distinct match_id)::int appearances
    from public.player_match_records
    where tournament_player_id is not null and appearance_confirmed and verification_status <> 'disputed'
    group by tournament_player_id
  ) s where tp.id = s.tournament_player_id;

  update public.player_profiles pp set
    career_appearances = s.appearances,
    career_goals = s.goals,
    career_assists = s.assists,
    career_yellow_cards = s.yellow_cards,
    career_red_cards = s.red_cards,
    updated_at = now()
  from (
    select totals.profile_id,
      coalesce(apps.appearances,0)::int appearances,
      totals.goals,totals.assists,totals.yellow_cards,totals.red_cards
    from (
      select profile_id,
        coalesce(sum(goals),0)::int goals,
        coalesce(sum(assists),0)::int assists,
        coalesce(sum(yellow_cards),0)::int yellow_cards,
        coalesce(sum(red_cards),0)::int red_cards
      from public.tournament_players
      where profile_id is not null
      group by profile_id
    ) totals
    left join (
      select tp.profile_id,count(distinct r.match_id)::int appearances
      from public.tournament_players tp
      join public.player_match_records r on r.tournament_player_id=tp.id
        and r.appearance_confirmed and r.verification_status <> 'disputed'
      where tp.profile_id is not null
      group by tp.profile_id
    ) apps on apps.profile_id=totals.profile_id
  ) s where pp.id = s.profile_id;
end;
$$;

create or replace function private.sync_player_match_record_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.rebuild_player_match_records(coalesce(new.match_id,old.match_id));
  return coalesce(new,old);
end;
$$;

drop trigger if exists sync_player_records_from_events on public.match_events;
create trigger sync_player_records_from_events after insert or update or delete on public.match_events
for each row execute function private.sync_player_match_record_trigger();
drop trigger if exists sync_player_records_from_lineup_players on public.match_lineup_players;
create trigger sync_player_records_from_lineup_players after insert or update or delete on public.match_lineup_players
for each row execute function private.sync_player_match_record_trigger();
drop trigger if exists sync_player_records_from_lineups on public.match_lineups;
create trigger sync_player_records_from_lineups after insert or update or delete on public.match_lineups
for each row execute function private.sync_player_match_record_trigger();
drop trigger if exists sync_player_records_from_squads on public.match_squads;
create trigger sync_player_records_from_squads after insert or update or delete on public.match_squads
for each row execute function private.sync_player_match_record_trigger();
drop trigger if exists sync_player_records_from_confirmations on public.player_appearance_confirmations;
create trigger sync_player_records_from_confirmations after insert or update or delete on public.player_appearance_confirmations
for each row execute function private.sync_player_match_record_trigger();

-- Reconstruct all matches that currently contain evidence.
do $$ declare r record; begin
  for r in
    select distinct match_id from (
      select match_id from public.match_events
      union all select match_id from public.match_lineup_players
      union all select match_id from public.match_lineups
      union all select match_id from public.match_squads
    ) evidence where match_id is not null
  loop
    perform private.rebuild_player_match_records(r.match_id);
  end loop;
end $$;
