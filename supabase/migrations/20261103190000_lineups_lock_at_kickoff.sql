-- Lineups lock at kickoff.
-- Before: only a LOCKED lineup became on-pitch players (match_player_participation), and organisers rarely pressed
-- "Approve and lock" (24 finished matches still had SUBMITTED lineups), so the Match Desk never saw the lineup.
-- Now: when a match kicks off, every SUBMITTED / UNDER_REVIEW / APPROVED lineup for it is locked and its players
-- become participation rows (starters on the pitch, substitutes on the bench). Organisers can still approve earlier.
-- Also: a list of lineups waiting for the organiser, for the competition dashboard and the Match Desk.

create or replace function private.lock_match_lineups(p_match_id text, p_reason text default 'Locked at kickoff')
returns int language plpgsql security definer set search_path to '' as $function$
declare s record; n int := 0;
begin
  for s in select * from public.match_lineup_submissions
           where match_id = p_match_id and upper(coalesce(status, '')) in ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED') for update loop
    update public.match_lineup_submissions set status = 'LOCKED', locked_at = now(), updated_at = now(),
      approved_at = coalesce(approved_at, now()) where id = s.id;
    begin
      insert into public.match_lineup_audit (submission_id, match_id, team_id, action, actor_id, version_number, details)
      values (s.id, s.match_id, s.team_id, 'LOCK', auth.uid(), s.current_version, jsonb_build_object('note', p_reason, 'automatic', true));
    exception when others then null;
    end;
    -- Builds the on-pitch players (also done by the existing "locked after kickoff" trigger; this is idempotent).
    perform private.build_late_lineup_participation(p_match_id, s.team_id);
    n := n + 1;
  end loop;
  return n;
end $function$;

create or replace function private.trg_lock_lineups_at_kickoff()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.waug_event_id is null then perform private.lock_match_lineups(new.id); end if;
  return null;
exception when others then
  raise warning 'lock_match_lineups(%): %', new.id, sqlerrm;
  return null;
end $function$;
drop trigger if exists trg_lock_lineups_at_kickoff on public.matches;
create trigger trg_lock_lineups_at_kickoff after update on public.matches for each row
  when ((old.actual_kickoff_at is null and new.actual_kickoff_at is not null)
     or (lower(coalesce(new.status, '')) in ('live', '1st half', 'first half', 'in progress', 'half time', '2nd half', 'second half')
         and lower(coalesce(old.status, '')) not in ('live', '1st half', 'first half', 'in progress', 'half time', '2nd half', 'second half')))
  execute function private.trg_lock_lineups_at_kickoff();

-- Lineups waiting for the organiser: submitted (or approved but not yet locked) for matches that are not finished.
create or replace function public.skor_pending_lineups(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not private.can_manage_tournament(p_tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'date', x->>'time') from (
    select jsonb_build_object('submission_id', s.id, 'status', upper(s.status), 'submitted_at', s.submitted_at,
      'match_id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'date', m.match_date, 'time', m.match_time, 'match_status', m.status,
      'team_id', s.team_id, 'team', case when s.team_id = m.home_team_id then m.home_team_name else m.away_team_name end,
      'starters', (select count(*) from public.match_lineup_players lp where lp.lineup_id = s.id::text and lp.is_starting),
      'subs', (select count(*) from public.match_lineup_players lp where lp.lineup_id = s.id::text and not coalesce(lp.is_starting, false))) x
    from public.match_lineup_submissions s join public.matches m on m.id = s.match_id
    where m.tournament_id = p_tournament_id and upper(coalesce(s.status, '')) in ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED')
      and lower(coalesce(m.status, '')) not in ('completed', 'ft', 'finished', 'ended', 'full_time', 'cancelled', 'postponed', 'abandoned')) z), '[]'::jsonb);
end $function$;

revoke all on function private.lock_match_lineups(text, text) from public, anon, authenticated;
grant execute on function public.skor_pending_lineups(text) to authenticated;
revoke execute on function public.skor_pending_lineups(text) from anon;

-- Matches already in play with lineups that were never locked: lock them now so the desk can use them.
do $$ declare r record; begin
  for r in select distinct m.id from public.matches m join public.match_lineup_submissions s on s.match_id = m.id
           where m.waug_event_id is null and upper(coalesce(s.status, '')) in ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED')
             and lower(coalesce(m.status, '')) in ('live', '1st half', 'first half', 'in progress', 'half time', '2nd half', 'second half') loop
    perform private.lock_match_lineups(r.id, 'Locked during play (lineups lock at kickoff)');
  end loop;
end $$;
