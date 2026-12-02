-- Keep a season's settings in step with its tournament (the tournament is what organisers edit).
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
