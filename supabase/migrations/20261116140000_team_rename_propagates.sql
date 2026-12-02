-- Renaming a team (e.g. "Awatown FA" → "Awatown") now updates the name on its fixtures/results and table rows.
-- Only rows that showed the OLD team name are changed, so deliberate short names (e.g. FUOYE's "NACOSS") are kept.
-- Matches store their own copy of team names, which was never refreshed after a rename.
-- Each match is updated on its own; a match that a lock or guard refuses to change is skipped, never blocking the rename.
create or replace function private.team_rename_propagate() returns trigger
language plpgsql security definer set search_path to '' as $$
declare mid text;
begin
  if nullif(trim(coalesce(new.name, '')), '') is null or new.name is not distinct from old.name then return null; end if;
  for mid in select id from public.matches where new.id in (home_team_id, away_team_id) loop
    begin
      update public.matches set
        home_team_name = case when home_team_id = new.id and lower(trim(home_team_name)) = lower(trim(old.name)) then new.name else home_team_name end,
        away_team_name = case when away_team_id = new.id and lower(trim(away_team_name)) = lower(trim(old.name)) then new.name else away_team_name end
      where id = mid and ((home_team_id = new.id and lower(trim(home_team_name)) = lower(trim(old.name))) or (away_team_id = new.id and lower(trim(away_team_name)) = lower(trim(old.name))));
    exception when others then
      raise warning 'team rename: match % not updated: %', mid, sqlerrm;
    end;
  end loop;
  begin
    update public.standings set team_name = new.name where team_id = new.id and lower(trim(team_name)) = lower(trim(old.name));
  exception when others then raise warning 'team rename: standings not updated: %', sqlerrm;
  end;
  update public.team_registrations set team_name = new.name where team_id = new.id and (team_name is null or lower(trim(team_name)) = lower(trim(old.name)));
  return null;
end $$;
drop trigger if exists trg_team_rename_propagate on public.teams;
create trigger trg_team_rename_propagate after update of name on public.teams
  for each row execute function private.team_rename_propagate();

-- One-off fix: SKOR AFRICA XMAS CUP fixtures still showing "Awatown FA" after the team was renamed to "Awatown".
do $$ declare mid text; begin
  for mid in select id from public.matches where '7d75a068-f93b-40fb-9ae6-c76f01e1cf07' in (home_team_id, away_team_id) loop
    begin
      update public.matches set
        home_team_name = case when home_team_id = '7d75a068-f93b-40fb-9ae6-c76f01e1cf07' and home_team_name = 'Awatown FA' then 'Awatown' else home_team_name end,
        away_team_name = case when away_team_id = '7d75a068-f93b-40fb-9ae6-c76f01e1cf07' and away_team_name = 'Awatown FA' then 'Awatown' else away_team_name end
      where id = mid;
    exception when others then raise warning 'fixture % not updated: %', mid, sqlerrm;
    end;
  end loop;
  update public.standings set team_name = 'Awatown' where team_id = '7d75a068-f93b-40fb-9ae6-c76f01e1cf07' and team_name = 'Awatown FA';
end $$;

-- Renaming a club also renames its teams that carried the club's old name (which then updates their fixtures).
create or replace function private.club_rename_to_teams() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if nullif(trim(coalesce(new.name, '')), '') is not null and lower(trim(new.name)) is distinct from lower(trim(old.name)) then
    update public.teams t set name = trim(new.name) where t.club_id::text = new.id::text and lower(trim(t.name)) = lower(trim(old.name));
  end if;
  return null;
end $$;
drop trigger if exists trg_club_rename_to_teams on public.clubs;
create trigger trg_club_rename_to_teams after update of name on public.clubs
  for each row execute function private.club_rename_to_teams();
