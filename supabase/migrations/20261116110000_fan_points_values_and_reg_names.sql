-- 1) Fan XP point values (organiser request):
--    daily check-in 10 → 5, match check-in 30 → 15, fan MOTM vote 10 → 5, correct result 20 → 10, exact score 50 → 15.
--    Applies to new activity only; points already earned are kept.
do $$ declare d text; begin
  d := pg_get_functiondef('public.skor_fan_daily_checkin()'::regprocedure);
  if position($o$'daily_checkin', d::text, 10,$o$ in d) > 0 then execute replace(d, $o$'daily_checkin', d::text, 10,$o$, $n$'daily_checkin', d::text, 5,$n$); end if;
  d := pg_get_functiondef('private.trg_fan_points_checkin()'::regprocedure);
  if position($o$'match_checkin', new.match_id, 30,$o$ in d) > 0 then execute replace(d, $o$'match_checkin', new.match_id, 30,$o$, $n$'match_checkin', new.match_id, 15,$n$); end if;
  d := pg_get_functiondef('private.trg_fan_points_motm()'::regprocedure);
  if position($o$'motm_vote', new.match_id, 10,$o$ in d) > 0 then execute replace(d, $o$'motm_vote', new.match_id, 10,$o$, $n$'motm_vote', new.match_id, 5,$n$); end if;
  d := pg_get_functiondef('private.trg_fan_points_prediction()'::regprocedure);
  d := replace(d, $o$'prediction_exact', new.id::text, 50,$o$, $n$'prediction_exact', new.id::text, 15,$n$);
  d := replace(d, $o$'prediction_result', new.id::text, 20,$o$, $n$'prediction_result', new.id::text, 10,$n$);
  execute d;
end $$;

-- 2) Registrations saved without a team name showed as "Unnamed Club". Fill from the team (or club) and keep it filled.
create or replace function private.fill_registration_team_name() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if nullif(trim(coalesce(new.team_name, '')), '') is null then
    new.team_name := coalesce((select nullif(trim(x.name), '') from public.teams x where x.id = new.team_id),
                              (select nullif(trim(c.name), '') from public.clubs c where c.id::text = new.club_id::text), new.team_name);
  end if;
  return new;
end $$;
drop trigger if exists trg_00_fill_registration_team_name on public.team_registrations;
create trigger trg_00_fill_registration_team_name before insert or update of team_name, team_id, club_id on public.team_registrations
  for each row execute function private.fill_registration_team_name();
update public.team_registrations r set team_name = coalesce((select nullif(trim(x.name), '') from public.teams x where x.id = r.team_id),
                                                            (select nullif(trim(c.name), '') from public.clubs c where c.id::text = r.club_id::text))
 where nullif(trim(coalesce(r.team_name, '')), '') is null;
