-- Club logos should show wherever a team appears (fixtures, results, tables...). Many teams were created without a logo
-- while their club has one. Teams now take the club's logo when they have none, and stay in step when the club logo changes.
create or replace function private.team_logo_from_club() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if nullif(trim(coalesce(new.logo_url, '')), '') is null and new.club_id is not null then
    new.logo_url := (select nullif(trim(c.logo_url), '') from public.clubs c where c.id::text = new.club_id::text);
  end if;
  return new;
end $$;
drop trigger if exists trg_00_team_logo_from_club on public.teams;
create trigger trg_00_team_logo_from_club before insert or update of club_id, logo_url on public.teams
  for each row execute function private.team_logo_from_club();

create or replace function private.club_logo_to_teams() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.logo_url is distinct from old.logo_url and nullif(trim(coalesce(new.logo_url, '')), '') is not null then
    update public.teams t set logo_url = new.logo_url
     where t.club_id::text = new.id::text and (nullif(trim(coalesce(t.logo_url, '')), '') is null or t.logo_url = old.logo_url);
  end if;
  return null;
end $$;
drop trigger if exists trg_club_logo_to_teams on public.clubs;
create trigger trg_club_logo_to_teams after update of logo_url on public.clubs
  for each row execute function private.club_logo_to_teams();

update public.teams t set logo_url = c.logo_url from public.clubs c
 where c.id::text = t.club_id::text and nullif(trim(coalesce(t.logo_url, '')), '') is null and nullif(trim(coalesce(c.logo_url, '')), '') is not null;
