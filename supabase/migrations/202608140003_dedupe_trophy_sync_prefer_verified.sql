-- Prefer verified/manual championship records over generated fallback records.
-- Automatic trophy sync must never create a second trophy for the same tournament.

create or replace function public.sync_tournament_champion_trophy()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_club_id text;
  v_club_name text;
  v_team_name text;
  v_comp_name text;
  v_year numeric;
  v_history_id text;
begin
  if tg_op = 'DELETE' then
    delete from public.competition_hall_of_fames
    where source='trophy_sync' and tournament_id=old.id and historical_season_id is null;
    return old;
  end if;

  select hs.id into v_history_id from public.historical_seasons hs where hs.tournament_id=new.id limit 1;
  if v_history_id is not null then
    delete from public.competition_hall_of_fames where source='trophy_sync' and tournament_id=new.id and historical_season_id is null;
    return new;
  end if;

  delete from public.competition_hall_of_fames where source='trophy_sync' and tournament_id=new.id and historical_season_id is null;

  if lower(coalesce(new.status,'')) not in ('ended','completed','finished','closed') or new.champion_team_id is null then return new; end if;

  select tm.club_id,tm.name into v_club_id,v_team_name from public.teams tm where tm.id=new.champion_team_id limit 1;
  if v_club_id is null then return new; end if;

  if exists (
    select 1 from public.competition_hall_of_fames h
    where h.club_id=v_club_id and h.tournament_id=new.id
      and lower(coalesce(h.record_type,'')) in ('season_champion','champion','cup_winner')
      and coalesce(h.source,'') <> 'trophy_sync'
  ) then return new; end if;

  select name into v_club_name from public.clubs where id=v_club_id;
  select name into v_comp_name from public.competitions where id=new.competition_id;
  v_year := coalesce(extract(year from new.end_date),extract(year from new.start_date),extract(year from now()));

  insert into public.competition_hall_of_fames(
    competition_id,season_id,club_id,record_type,value,notes,season_year,season_name,club_name,tournament_id,team_id,team_name,title,competition_name,source,verified,created_by
  ) values (
    new.competition_id,new.season_id,v_club_id,'season_champion',1,
    coalesce(v_comp_name,new.name,'Competition') || ' champions' || case when v_year is not null then ' · '||v_year::int::text else '' end,
    v_year,new.name,v_club_name,new.id,new.champion_team_id,coalesce(new.champion_team_name,v_team_name),'Champions',v_comp_name,'trophy_sync',true,new.created_by
  );
  return new;
end;
$function$;

create or replace function public.sync_historical_champion_trophy()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_club_id text;
  v_club_name text;
  v_team_id text;
  v_team_name text;
  v_comp_name text;
  v_year numeric;
begin
  if tg_op='DELETE' then
    delete from public.competition_hall_of_fames where source='trophy_sync' and historical_season_id=old.id;
    return old;
  end if;

  delete from public.competition_hall_of_fames where source='trophy_sync' and historical_season_id=new.id;
  if coalesce(new.was_held,true)=false then return new; end if;

  v_club_id := new.champion_club_id;
  v_team_id := new.champion_team_id;
  v_team_name := coalesce(new.champion_team,new.champion_name);
  if v_club_id is null and v_team_id is not null then
    select tm.club_id,coalesce(v_team_name,tm.name) into v_club_id,v_team_name from public.teams tm where tm.id=v_team_id limit 1;
  end if;
  if v_club_id is null then return new; end if;

  if exists (
    select 1 from public.competition_hall_of_fames h
    where h.club_id=v_club_id
      and lower(coalesce(h.record_type,'')) in ('season_champion','champion','cup_winner')
      and coalesce(h.source,'') <> 'trophy_sync'
      and (h.historical_season_id=new.id or (new.tournament_id is not null and h.tournament_id=new.tournament_id) or (new.season_id is not null and h.season_id=new.season_id and h.competition_id=new.competition_id))
  ) then return new; end if;

  select name into v_club_name from public.clubs where id=v_club_id;
  select name into v_comp_name from public.competitions where id=new.competition_id;
  v_comp_name := coalesce(new.competition_name,v_comp_name);
  v_year := coalesce(new.season_year,new.year,new.start_year,new.end_year);

  insert into public.competition_hall_of_fames(
    competition_id,season_id,club_id,record_type,value,notes,season_year,season_name,club_name,tournament_id,historical_season_id,team_id,team_name,title,competition_name,source,verified,created_by
  ) values (
    new.competition_id,new.season_id,v_club_id,'season_champion',1,
    coalesce(v_comp_name,new.season_name,'Competition') || ' champions' || case when v_year is not null then ' · '||v_year::int::text else '' end,
    v_year,coalesce(new.season_name,new.season_label),v_club_name,new.tournament_id,new.id,v_team_id,v_team_name,'Champions',v_comp_name,'trophy_sync',true,new.created_by
  );
  return new;
end;
$function$;

create unique index if not exists uq_trophy_sync_tournament
on public.competition_hall_of_fames (club_id,tournament_id)
where source='trophy_sync' and tournament_id is not null and lower(coalesce(record_type,'')) in ('season_champion','champion','cup_winner');

create unique index if not exists uq_trophy_sync_historical
on public.competition_hall_of_fames (club_id,historical_season_id)
where source='trophy_sync' and historical_season_id is not null and lower(coalesce(record_type,'')) in ('season_champion','champion','cup_winner');
