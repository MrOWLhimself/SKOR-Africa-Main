-- Proper links between competitions, seasons and tournaments (and what hangs off them).
-- Part A: delete the records the owner asked to remove (none has fixtures).
do $$
declare
  t_ids text[] := array['1dfc680b-9d0c-48f7-8bb3-371dfbc8f252','3928e182-098a-4d4c-802f-56296ddc6eab','f66795c9-0a72-4ac0-bd3e-5cb78d3cd0cd',
                        '72dab32b-ac77-4ac6-8e97-22d830891f27','51891ffc-63e5-4df3-82c5-1555e392fabb']; -- chief eto, Sagamu, Hdfhfdhi, PRE-SEMESTER CUP, OOU SUG Games
  s_ids text[] := array['e9911890-aef9-4766-aad0-8cf661cd9f76','50a85b78-71b8-4811-a7ae-5feafe3cb2ec','529a12de-6afc-450f-88ab-699c0da11377'];
  c_ids text[] := array['b83851f2-895b-40cb-9b61-2d2797b37ec3','3aa2638d-75d3-4e7c-b5fc-8242453d50a5','46fd2d46-b15a-49b8-a373-281e3bcd0cd0','9b3cb3eb-cb13-4791-91c9-bce953c5b0c4'];
  all_ids text[]; r record;
begin
  if exists (select 1 from public.matches where tournament_id = any(t_ids) or season_id = any(s_ids)) then
    raise exception 'Refusing: a record marked for deletion has fixtures';
  end if;
  all_ids := t_ids || s_ids || c_ids;
  -- every row in any table that points at these ids by tournament_id / season_id / competition_id
  for r in select c.table_name, c.column_name from information_schema.columns c
           join information_schema.tables tb on tb.table_schema = 'public' and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.column_name in ('tournament_id','season_id','competition_id')
             and c.table_name not in ('competitions','seasons','tournaments')
  loop
    execute format('delete from public.%I where %I::text = any($1)', r.table_name, r.column_name) using all_ids;
  end loop;
  update public.competitions set current_season_id = null where current_season_id = any(s_ids);
  delete from public.seasons where id = any(s_ids);
  delete from public.tournaments where id = any(t_ids);
  delete from public.competitions where id = any(c_ids);
  -- stages whose parent no longer exists
  delete from public.competition_stages s where (s.tournament_id is not null and not exists (select 1 from public.tournaments x where x.id = s.tournament_id))
     or (s.season_id is not null and not exists (select 1 from public.seasons x where x.id = s.season_id))
     or (s.competition_id is not null and not exists (select 1 from public.competitions x where x.id = s.competition_id));
end $$;

-- Part B: foreign keys. Deleting a competition now removes its seasons and tournaments; deleting a tournament removes its
-- teams, fixtures, registrations, table and stages. Nothing can point at a record that does not exist any more.
create index if not exists competitions_current_season_idx on public.competitions(current_season_id);
create index if not exists season_clubs_competition_idx on public.season_clubs(competition_id);
create index if not exists competition_stages_competition_idx on public.competition_stages(competition_id);

do $$
declare fk record; ok text[] := '{}'; not_valid text[] := '{}';
begin
  for fk in select * from (values
    ('seasons','competition_id','competitions','cascade'),
    ('tournaments','competition_id','competitions','cascade'),
    ('tournaments','season_id','seasons','set null'),
    ('seasons','tournament_id','tournaments','set null'),
    ('competitions','current_season_id','seasons','set null'),
    ('teams','tournament_id','tournaments','cascade'),
    ('teams','season_id','seasons','set null'),
    ('matches','tournament_id','tournaments','cascade'),
    ('matches','season_id','seasons','set null'),
    ('matches','competition_id','competitions','set null'),
    ('tournament_players','tournament_id','tournaments','cascade'),
    ('tournament_players','team_id','teams','cascade'),
    ('standings','tournament_id','tournaments','cascade'),
    ('season_clubs','season_id','seasons','cascade'),
    ('season_clubs','competition_id','competitions','cascade'),
    ('competition_stages','competition_id','competitions','cascade'),
    ('competition_stages','season_id','seasons','cascade'),
    ('competition_stages','tournament_id','tournaments','cascade')
  ) v(tbl, col, ref, act)
  loop
    execute format('alter table public.%I drop constraint if exists %I', fk.tbl, fk.tbl||'_'||fk.col||'_fkey');
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I(id) on delete %s not valid',
                   fk.tbl, fk.tbl||'_'||fk.col||'_fkey', fk.col, fk.ref, fk.act);
    begin
      execute format('alter table public.%I validate constraint %I', fk.tbl, fk.tbl||'_'||fk.col||'_fkey');
      ok := ok || (fk.tbl||'.'||fk.col);
    exception when foreign_key_violation then
      not_valid := not_valid || (fk.tbl||'.'||fk.col); -- enforced for new and edited rows; old exceptions listed
    end;
  end loop;
  raise notice 'validated: % | enforced for new rows only: %', ok, not_valid;
end $$;

-- Part C: a competition or tournament with played matches cannot be deleted by organisers (archive instead).
create or replace function private.guard_played_competition_delete()
returns trigger language plpgsql set search_path to '' as $function$
declare played boolean;
begin
  if coalesce((select auth.role()), '') = 'service_role' or current_user in ('postgres','supabase_admin') or private.current_user_is_admin() then
    return old;
  end if;
  if tg_table_name = 'competitions' then
    played := exists (select 1 from public.matches m join public.tournaments t on t.id = m.tournament_id
                      where t.competition_id = old.id and lower(coalesce(m.status,'')) in ('completed','finished','ended','full_time','live','in_progress'));
  else
    played := exists (select 1 from public.matches m where m.tournament_id = old.id
                      and lower(coalesce(m.status,'')) in ('completed','finished','ended','full_time','live','in_progress'));
  end if;
  if played then
    raise exception 'This % has played matches, so it cannot be deleted. Mark it as ended instead, or ask SKOR support.',
      case when tg_table_name = 'competitions' then 'competition' else 'tournament' end using errcode = '42501';
  end if;
  return old;
end $function$;

drop trigger if exists trg_guard_played_competition_delete on public.competitions;
create trigger trg_guard_played_competition_delete before delete on public.competitions
  for each row execute function private.guard_played_competition_delete();
drop trigger if exists trg_guard_played_tournament_delete on public.tournaments;
create trigger trg_guard_played_tournament_delete before delete on public.tournaments
  for each row execute function private.guard_played_competition_delete();

-- Part D: keep a season's settings in step with its tournament (season -> tournament status/identity sync already exists).
create or replace function private.sync_tournament_settings_to_season()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.season_id is null then return new; end if;
  begin
    update public.seasons s set
      registration_open = new.registration_open,
      registration_fee = coalesce(new.registration_fee, s.registration_fee),
      period_duration_minutes = case when coalesce(new.period_duration_minutes,0) > 0 then new.period_duration_minutes else s.period_duration_minutes end,
      victory_points = coalesce(new.victory_points, s.victory_points),
      draw_points = coalesce(new.draw_points, s.draw_points),
      defeat_points = coalesce(new.defeat_points, s.defeat_points),
      updated_at = now()
    where s.id = new.season_id and s.tournament_id = new.id
      and (s.registration_open is distinct from new.registration_open
        or s.registration_fee is distinct from coalesce(new.registration_fee, s.registration_fee)
        or (coalesce(new.period_duration_minutes,0) > 0 and s.period_duration_minutes is distinct from new.period_duration_minutes)
        or (s.victory_points, s.draw_points, s.defeat_points) is distinct from
           (coalesce(new.victory_points, s.victory_points), coalesce(new.draw_points, s.draw_points), coalesce(new.defeat_points, s.defeat_points)));
  exception when insufficient_privilege then null;
  end;
  return new;
end $function$;

drop trigger if exists trg_sync_tournament_settings_to_season on public.tournaments;
create trigger trg_sync_tournament_settings_to_season
  after update of registration_open, registration_fee, period_duration_minutes, victory_points, draw_points, defeat_points, season_id
  on public.tournaments for each row execute function private.sync_tournament_settings_to_season();

-- Part E: when a fixture is created or moved, fill its season and competition from the tournament.
create or replace function private.fill_match_hierarchy()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.tournament_id is not null and (tg_op = 'INSERT' or new.tournament_id is distinct from old.tournament_id or new.season_id is null or new.competition_id is null) then
    select coalesce(new.season_id, t.season_id), coalesce(new.competition_id, t.competition_id) into new.season_id, new.competition_id
    from public.tournaments t where t.id = new.tournament_id;
    if tg_op = 'UPDATE' and new.tournament_id is distinct from old.tournament_id then
      select t.season_id, t.competition_id into new.season_id, new.competition_id from public.tournaments t where t.id = new.tournament_id;
    end if;
  end if;
  return new;
end $function$;
drop trigger if exists trg_fill_match_hierarchy on public.matches;
create trigger trg_fill_match_hierarchy before insert or update of tournament_id, season_id, competition_id on public.matches
  for each row execute function private.fill_match_hierarchy();
drop trigger if exists trg_fill_team_hierarchy on public.teams;
create or replace function private.fill_team_hierarchy()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.tournament_id is not null and (new.season_id is null or new.competition_id is null or tg_op = 'INSERT' or new.tournament_id is distinct from old.tournament_id) then
    select coalesce(t.season_id, new.season_id), coalesce(t.competition_id, new.competition_id) into new.season_id, new.competition_id
    from public.tournaments t where t.id = new.tournament_id;
  end if;
  return new;
end $function$;
create trigger trg_fill_team_hierarchy before insert or update of tournament_id, season_id, competition_id on public.teams
  for each row execute function private.fill_team_hierarchy();
