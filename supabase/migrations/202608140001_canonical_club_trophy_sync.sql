-- Canonical club trophy synchronization.
-- competition_hall_of_fames is the identifiable trophy ledger; clubs.total_trophies is derived.
create or replace function public.recount_club_trophies(p_club_id text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_club_id is null then return; end if;
  update public.clubs c
  set total_trophies = coalesce(c.legacy_trophy_count,0) + coalesce((
    select count(distinct coalesce(
      nullif(h.tournament_id,''),
      case when h.historical_season_id is not null then 'history:'||h.historical_season_id end,
      case when h.season_id is not null then 'season:'||h.season_id end,
      case when h.competition_id is not null and h.season_year is not null then 'competition:'||h.competition_id||':year:'||h.season_year::text end,
      'hof:'||h.id
    ))::integer
    from public.competition_hall_of_fames h
    where h.club_id=p_club_id and lower(coalesce(h.record_type,'')) in ('season_champion','champion')
  ),0), last_history_sync_at=now()
  where c.id=p_club_id;
end; $$;

create or replace function public.hof_recount_club_trophies_trigger()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.recount_club_trophies(old.club_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.recount_club_trophies(new.club_id); end if;
  return coalesce(new,old);
end; $$;

drop trigger if exists trg_hof_recount_club_trophies on public.competition_hall_of_fames;
create trigger trg_hof_recount_club_trophies after insert or update or delete on public.competition_hall_of_fames for each row execute function public.hof_recount_club_trophies_trigger();

create or replace function public.sync_historical_champion_trophy()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_club_id text; v_club_name text; v_team_id text; v_team_name text; v_comp_name text; v_year numeric;
begin
  if tg_op='DELETE' then
    delete from public.competition_hall_of_fames where source='trophy_sync' and (historical_season_id=old.id or (old.tournament_id is not null and tournament_id=old.tournament_id));
    return old;
  end if;
  delete from public.competition_hall_of_fames where source='trophy_sync' and (historical_season_id=new.id or (new.tournament_id is not null and tournament_id=new.tournament_id));
  if coalesce(new.was_held,true)=false then return new; end if;
  v_club_id:=new.champion_club_id; v_team_id:=new.champion_team_id; v_team_name:=coalesce(new.champion_team,new.champion_name);
  if v_club_id is null and v_team_id is not null then select tm.club_id,coalesce(v_team_name,tm.name) into v_club_id,v_team_name from public.teams tm where tm.id=v_team_id limit 1; end if;
  if v_club_id is null then return new; end if;
  select name into v_club_name from public.clubs where id=v_club_id;
  select name into v_comp_name from public.competitions where id=new.competition_id;
  v_comp_name:=coalesce(new.competition_name,v_comp_name); v_year:=coalesce(new.season_year,new.year,new.start_year,new.end_year);
  insert into public.competition_hall_of_fames(competition_id,season_id,club_id,record_type,value,notes,season_year,season_name,club_name,tournament_id,historical_season_id,team_id,team_name,title,competition_name,source,verified,created_by)
  values(new.competition_id,new.season_id,v_club_id,'season_champion',1,'Automatically synchronized from historical season champion.',v_year,coalesce(new.season_name,new.season_label),v_club_name,new.tournament_id,new.id,v_team_id,v_team_name,'Champions',v_comp_name,'trophy_sync',true,new.created_by);
  return new;
end; $$;

drop trigger if exists trg_sync_historical_champion_trophy on public.historical_seasons;
create trigger trg_sync_historical_champion_trophy after insert or update of champion_club_id,champion_team_id,champion_team,champion_name,tournament_id,season_id,competition_id,was_held on public.historical_seasons for each row execute function public.sync_historical_champion_trophy();
drop trigger if exists trg_delete_historical_champion_trophy on public.historical_seasons;
create trigger trg_delete_historical_champion_trophy after delete on public.historical_seasons for each row execute function public.sync_historical_champion_trophy();

create or replace function public.sync_tournament_champion_trophy()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_club_id text; v_club_name text; v_team_name text; v_comp_name text; v_year numeric; v_history_id text;
begin
  if tg_op='DELETE' then delete from public.competition_hall_of_fames where source='trophy_sync' and tournament_id=old.id and historical_season_id is null; return old; end if;
  select hs.id into v_history_id from public.historical_seasons hs where hs.tournament_id=new.id limit 1;
  if v_history_id is not null then return new; end if;
  delete from public.competition_hall_of_fames where source='trophy_sync' and tournament_id=new.id and historical_season_id is null;
  if lower(coalesce(new.status,'')) not in ('ended','completed','finished','closed') or new.champion_team_id is null then return new; end if;
  select tm.club_id,tm.name into v_club_id,v_team_name from public.teams tm where tm.id=new.champion_team_id limit 1;
  if v_club_id is null then return new; end if;
  select name into v_club_name from public.clubs where id=v_club_id; select name into v_comp_name from public.competitions where id=new.competition_id;
  v_year:=coalesce(extract(year from new.end_date),extract(year from new.start_date),extract(year from now()));
  insert into public.competition_hall_of_fames(competition_id,season_id,club_id,record_type,value,notes,season_year,season_name,club_name,tournament_id,team_id,team_name,title,competition_name,source,verified,created_by)
  values(new.competition_id,new.season_id,v_club_id,'season_champion',1,'Automatically synchronized from completed tournament champion.',v_year,new.name,v_club_name,new.id,new.champion_team_id,coalesce(new.champion_team_name,v_team_name),'Champions',v_comp_name,'trophy_sync',true,new.created_by);
  return new;
end; $$;

drop trigger if exists trg_sync_tournament_champion_trophy on public.tournaments;
create trigger trg_sync_tournament_champion_trophy after insert or update of champion_team_id,champion_team_name,status,competition_id,season_id on public.tournaments for each row execute function public.sync_tournament_champion_trophy();
drop trigger if exists trg_delete_tournament_champion_trophy on public.tournaments;
create trigger trg_delete_tournament_champion_trophy after delete on public.tournaments for each row execute function public.sync_tournament_champion_trophy();
