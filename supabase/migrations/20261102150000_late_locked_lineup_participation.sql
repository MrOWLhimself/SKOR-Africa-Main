-- A lineup approved and locked after kick-off never reached the match-day player list (built only at kick-off),
-- so the Match Desk and match centre showed "no approved lineup". Build it whenever a lineup is locked after kick-off.
create or replace function private.build_late_lineup_participation(p_match_id text, p_team_id text)
returns integer language plpgsql security definer set search_path to '' as $function$
declare n integer;
begin
  insert into public.match_player_participation(
    match_id, lineup_submission_id, lineup_player_id, tournament_player_id, player_id,
    team_id, display_name, jersey_number, is_goalkeeper, is_captain, started,
    appearance_confirmed, state, entered_minute, entered_second, updated_by)
  select p_match_id, s.id, lp.id, lp.tournament_player_id, lp.player_id, lp.team_id,
    coalesce(lp.display_name, tp.display_name), lp.jersey_number::int, coalesce(lp.is_goalkeeper, false),
    coalesce(lp.is_captain, false), coalesce(lp.is_starting, false), coalesce(lp.is_starting, false),
    case when lp.is_starting then 'ACTIVE' else 'AVAILABLE_SUBSTITUTE' end,
    case when lp.is_starting then 0 end, case when lp.is_starting then 0 end, auth.uid()
  from public.match_lineup_submissions s
  join public.match_lineup_players lp on lp.lineup_id = s.id::text
  left join public.tournament_players tp on tp.id = lp.tournament_player_id
  where s.match_id = p_match_id and s.team_id = p_team_id and upper(s.status) = 'LOCKED'
  on conflict (match_id, lineup_player_id) do nothing;
  get diagnostics n = row_count;
  update public.match_lineup_submissions set status = 'MATCH_STARTED', updated_at = now()
  where match_id = p_match_id and team_id = p_team_id and upper(status) = 'LOCKED';
  return n;
end $function$;

create or replace function private.tg_lineup_locked_after_kickoff()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if upper(coalesce(new.status, '')) = 'LOCKED' and upper(coalesce(old.status, '')) <> 'LOCKED'
     and exists (select 1 from public.matches m where m.id = new.match_id and m.actual_kickoff_at is not null) then
    perform private.build_late_lineup_participation(new.match_id, new.team_id);
  end if;
  return null;
end $function$;

drop trigger if exists trg_lineup_locked_after_kickoff on public.match_lineup_submissions;
create trigger trg_lineup_locked_after_kickoff after update of status on public.match_lineup_submissions
  for each row execute function private.tg_lineup_locked_after_kickoff();

-- Repair matches already affected (locked lineups, kicked off, no player list).
do $$ declare r record; begin
  for r in select s.match_id, s.team_id from public.match_lineup_submissions s join public.matches m on m.id = s.match_id
           where m.actual_kickoff_at is not null and upper(s.status) = 'LOCKED'
             and not exists (select 1 from public.match_player_participation pp where pp.match_id = s.match_id and pp.team_id = s.team_id)
  loop perform private.build_late_lineup_participation(r.match_id, r.team_id); end loop;
end $$;
