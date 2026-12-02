-- A standalone event owns exactly one canonical match and one sport-engine event.
-- Existing lineup rows remain in place and acquire the canonical identifier.
create unique index if not exists matches_single_match_event_unique
  on public.matches (single_match_event_id) where single_match_event_id is not null;

alter table public.sport_engine_events add column if not exists match_id text references public.matches(id) on delete set null;
create unique index if not exists sport_engine_events_single_match_unique
  on public.sport_engine_events (match_id) where match_id is not null;

create or replace function private.sync_single_match_canonical(p_event_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  e public.single_match_events%rowtype;
  v_match_id text;
  v_sport_id uuid;
  v_engine_id uuid;
  v_binding_id uuid;
begin
  select * into e from public.single_match_events where id = p_event_id for update;
  if not found then raise exception 'Single match % does not exist', p_event_id; end if;

  select id into v_match_id from public.matches where single_match_event_id = e.id limit 1;
  if v_match_id is null and e.match_id is not null then
    select id into v_match_id from public.matches where id = e.match_id and (single_match_event_id = e.id or single_match_event_id is null);
  end if;
  if v_match_id is null then
    insert into public.matches (single_match_event_id, tournament_id, match_mode, source_type,
      event_slug, event_name, home_team_id, away_team_id, home_club_id, away_club_id,
      home_team_name, away_team_name, home_score, away_score, status, match_date, match_time,
      venue, city, state, sport, stage, round_name, info, description, banner_url,
      poster_url, accent_color, livestream_link, ticket_link, is_public, organizer_email,
      organizer_id, created_by)
    values (e.id, null, 'single', 'single_match', e.event_slug, e.event_name,
      nullif(e.home_team_id,''), nullif(e.away_team_id,''), nullif(e.home_club_id,''), nullif(e.away_club_id,''),
      e.home_team_name, e.away_team_name, coalesce(e.home_score,0)::integer,
      coalesce(e.away_score,0)::integer,
      case lower(coalesce(e.status,'')) when 'live' then 'Live' when 'completed' then 'Completed' else 'Scheduled' end,
      e.kickoff_datetime::date, to_char(e.kickoff_datetime,'HH24:MI'), e.venue_name,
      e.venue_city, e.venue_state, e.sport, 'Single Match', e.event_type,
      e.description, e.description, e.banner_url, e.poster_url, e.accent_color,
      e.livestream_link, e.ticket_link, coalesce(e.is_public,true), e.organizer_email,
      nullif(e.organizer_id,'')::uuid, e.created_by)
    returning id into v_match_id;
  else
    update public.matches set single_match_event_id=e.id, event_name=e.event_name,
      home_team_name=e.home_team_name, away_team_name=e.away_team_name,
      home_score=coalesce(e.home_score,0)::integer, away_score=coalesce(e.away_score,0)::integer,
      status=case lower(coalesce(e.status,'')) when 'live' then 'Live' when 'completed' then 'Completed' else 'Scheduled' end,
      match_date=e.kickoff_datetime::date, match_time=to_char(e.kickoff_datetime,'HH24:MI'),
      sport=e.sport, venue=e.venue_name, is_public=coalesce(e.is_public,true)
    where id=v_match_id;
  end if;

  update public.single_match_events set match_id=v_match_id where id=e.id and match_id is distinct from v_match_id;
  update public.single_match_lineups set match_id=v_match_id
    where event_id=e.id and match_id is distinct from v_match_id;

  select ps.id, se.id into v_sport_id, v_engine_id
  from public.platform_sports ps join public.sport_engines se on se.platform_sport_id=ps.id
  where lower(ps.name)=lower(e.sport) or ps.slug=lower(replace(e.sport,' ','-'))
  order by case se.lifecycle_status when 'production_verified' then 0 else 1 end limit 1;
  if v_engine_id is null then raise exception 'No sport engine registered for %', e.sport; end if;

  insert into public.sport_engine_bindings (platform_sport_id, engine_id, context_type, context_id, status, config, created_by)
  values (v_sport_id, v_engine_id, 'single_match', e.id, 'active', jsonb_build_object('match_id',v_match_id),e.created_by)
  on conflict (context_type, context_id) do update set config=public.sport_engine_bindings.config || jsonb_build_object('match_id',v_match_id)
  returning id into v_binding_id;

  insert into public.sport_engine_events (binding_id,platform_sport_id,match_id,title,stage,event_date,start_time,
    home_participant_id,away_participant_id,home_name,away_name,home_score,away_score,status,created_by)
  values (v_binding_id,v_sport_id,v_match_id,coalesce(e.event_name,e.home_team_name||' vs '||e.away_team_name),
    'Single Match',e.kickoff_datetime::date,to_char(e.kickoff_datetime,'HH24:MI'),
    nullif(e.home_team_id,''),nullif(e.away_team_id,''),e.home_team_name,e.away_team_name,
    coalesce(e.home_score,0),coalesce(e.away_score,0),
    case lower(coalesce(e.status,'')) when 'live' then 'live' when 'completed' then 'completed' else 'scheduled' end,e.created_by)
  on conflict (match_id) where match_id is not null do update set title=excluded.title,
    event_date=excluded.event_date,start_time=excluded.start_time,
    home_name=excluded.home_name,away_name=excluded.away_name;
  return v_match_id;
end $$;
revoke all on function private.sync_single_match_canonical(text) from public, anon, authenticated;

create or replace function private.single_match_canonical_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_single_match_canonical(new.id);
  return new;
end $$;
revoke all on function private.single_match_canonical_trigger() from public, anon, authenticated;

drop trigger if exists single_match_canonical_insert on public.single_match_events;
create trigger single_match_canonical_insert after insert on public.single_match_events
for each row execute function private.single_match_canonical_trigger();

-- Synchronize when a fixture or result changes, but never recurse on match_id backfill.
drop trigger if exists single_match_canonical_update on public.single_match_events;
create trigger single_match_canonical_update after update of event_name,sport,home_team_name,away_team_name,
  home_score,away_score,status,kickoff_datetime,venue_name,is_public on public.single_match_events
for each row execute function private.single_match_canonical_trigger();

do $$ declare r record; begin
  for r in select id from public.single_match_events loop
    perform private.sync_single_match_canonical(r.id);
  end loop;
end $$;
