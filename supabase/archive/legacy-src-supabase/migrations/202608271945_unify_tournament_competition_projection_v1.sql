alter table public.competition_hall_of_fames add column if not exists season_start_date date;
alter table public.competition_hall_of_fames add column if not exists season_end_date date;

create or replace function public.sync_tournament_to_competition_projection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_active boolean;
  v_year numeric;
begin
  if new.season_id is not null then
    update public.seasons s
       set name = coalesce(new.name, s.name),
           tournament_id = new.id,
           competition_id = coalesce(new.competition_id, s.competition_id),
           status = case when lower(coalesce(new.status,'')) in ('ended','completed') then 'Ended' else new.status end,
           start_date = coalesce(new.start_date, s.start_date),
           end_date = coalesce(new.end_date, s.end_date),
           champion_team_id = coalesce(new.champion_team_id, s.champion_team_id),
           champion_team_name = coalesce(new.champion_team_name, s.champion_team_name),
           top_scorer_name = coalesce(new.top_scorer_name, s.top_scorer_name),
           top_scorer_goals = coalesce(new.top_scorer_goals, s.top_scorer_goals),
           awards = coalesce(new.awards, s.awards),
           updated_at = now()
     where s.id = new.season_id or s.tournament_id = new.id;
  end if;

  update public.competition_hall_of_fames h
     set season_start_date = coalesce(new.start_date, h.season_start_date),
         season_end_date = coalesce(new.end_date, h.season_end_date),
         season_name = coalesce(new.name, h.season_name),
         updated_at = now()
   where h.tournament_id = new.id
      or (new.season_id is not null and h.season_id = new.season_id);

  if new.competition_id is not null then
    select exists(
      select 1 from public.tournaments t
       where t.competition_id = new.competition_id
         and t.id <> new.id
         and lower(coalesce(t.status,'')) not in ('ended','completed','cancelled','canceled')
    ) into v_has_active;

    update public.competitions c
       set status = case
         when lower(coalesce(new.status,'')) in ('ended','completed') and not v_has_active then 'Completed'
         when lower(coalesce(new.status,'')) not in ('ended','completed','cancelled','canceled') then 'Active'
         else c.status
       end,
       updated_at = now()
     where c.id = new.competition_id;
  end if;

  if lower(coalesce(new.status,'')) in ('ended','completed') and new.competition_id is not null and new.champion_team_name is not null then
    v_year := coalesce(extract(year from new.end_date), extract(year from new.start_date), extract(year from now()));
    insert into public.competition_hall_of_fames(
      id, competition_id, season_id, tournament_id, team_id, club_id, record_type, value,
      notes, season_year, season_name, team_name, club_name, title, competition_name,
      is_all_time, source, verified, season_start_date, season_end_date, created_at, updated_at
    )
    select
      coalesce((select id from public.competition_hall_of_fames where competition_id=new.competition_id and tournament_id=new.id and record_type='season_champion' limit 1), gen_random_uuid()::text),
      new.competition_id, new.season_id, new.id, new.champion_team_id,
      (select club_id from public.teams where id=new.champion_team_id limit 1),
      'season_champion',1, coalesce(new.name,'Tournament') || ' champions', v_year, new.name,
      new.champion_team_name,
      (select name from public.teams where id=new.champion_team_id limit 1),
      'Champions', (select name from public.competitions where id=new.competition_id), false,'tournament_projection',true,
      new.start_date,new.end_date,now(),now()
    on conflict (id) do update set
      team_id=excluded.team_id, club_id=excluded.club_id, team_name=excluded.team_name, club_name=excluded.club_name,
      season_name=excluded.season_name, season_year=excluded.season_year, season_start_date=excluded.season_start_date,
      season_end_date=excluded.season_end_date, verified=true, updated_at=now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_tournament_to_competition_projection on public.tournaments;
create trigger trg_sync_tournament_to_competition_projection
after insert or update of status,start_date,end_date,champion_team_id,champion_team_name,top_scorer_name,top_scorer_goals,awards,name,competition_id,season_id
on public.tournaments
for each row execute function public.sync_tournament_to_competition_projection();
