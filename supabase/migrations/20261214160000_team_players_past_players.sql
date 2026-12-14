-- Past players: a club player who has left (graduated, transferred, left, retired) keeps status 'released'
-- so every squad picker, match console and award list keeps excluding them, and now also records why and
-- when, so club pages can list them as past players with their record.

alter table public.team_players add column if not exists departure_reason text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'team_players_departure_reason_check') then
    alter table public.team_players add constraint team_players_departure_reason_check
      check (departure_reason is null or departure_reason in ('graduated', 'transferred', 'left', 'retired'));
  end if;
end $$;

-- Leaving fills released_date (if not given); returning to the squad clears both.
create or replace function private.team_player_departure()
returns trigger language plpgsql set search_path = '' as $$
begin
  if lower(coalesce(new.status, '')) = 'released' then
    new.released_date := coalesce(new.released_date, current_date);
  elsif lower(coalesce(new.status, '')) in ('active', 'injured') then
    new.released_date := null;
    new.departure_reason := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_team_player_departure on public.team_players;
create trigger trg_team_player_departure before insert or update of status, released_date, departure_reason on public.team_players
  for each row execute function private.team_player_departure();

-- A past player registered for a new competition is back in the squad.
create or replace function private.add_competition_player_to_club_squad()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_club text;
begin
  if lower(coalesce(new.status, '')) in ('withdrawn', 'released', 'rejected') or new.team_id is null then return new; end if;
  select club_id into v_club from public.teams where id = new.team_id;
  if v_club is null then return new; end if;
  -- Institution (university / school) teams keep their own eligibility-checked rosters.
  if exists (select 1 from public.team_sport_organization_links l where l.team_id = new.team_id and l.is_primary) then return new; end if;
  if exists (select 1 from public.team_players tp where tp.club_id = v_club
             and ((new.profile_id is not null and tp.profile_id = new.profile_id) or lower(trim(tp.display_name)) = lower(trim(new.display_name)))) then
    update public.team_players tp set status = 'active'
     where tp.club_id = v_club and lower(coalesce(tp.status, '')) = 'released'
       and ((new.profile_id is not null and tp.profile_id = new.profile_id) or lower(trim(tp.display_name)) = lower(trim(new.display_name)))
       and not exists (select 1 from public.team_players a where a.club_id = v_club and lower(coalesce(a.status, '')) in ('active', 'injured')
                       and ((new.profile_id is not null and a.profile_id = new.profile_id) or lower(trim(a.display_name)) = lower(trim(new.display_name))));
    return new;
  end if;
  insert into public.team_players (club_id, team_id, tournament_id, display_name, jersey_number, position, player_email, player_phone, photo_url, profile_id, user_id, status, source, joined_date)
  values (v_club, new.team_id, new.tournament_id, new.display_name, new.jersey_number, new.position, new.player_email, new.player_phone, new.photo_url, new.profile_id, new.user_id,
          'active', 'competition_registration', current_date);
  return new;
end $function$;

-- Public club pages read departure_reason through the public catalog.
do $$
declare d text := pg_get_functiondef('public.get_public_sports_catalog'::regproc);
begin
  if position('released_date,departure_reason,' in d) = 0 then
    if (length(d) - length(replace(d, 'joined_date,released_date,', ''))) / length('joined_date,released_date,') <> 1 then
      raise exception 'get_public_sports_catalog: team_players column list not found exactly once';
    end if;
    execute replace(d, 'joined_date,released_date,', 'joined_date,released_date,departure_reason,');
  end if;
end $$;
