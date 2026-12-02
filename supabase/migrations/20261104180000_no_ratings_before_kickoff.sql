-- Player ratings only for matches that have kicked off. Two stray ratings on an unplayed FUOYE fixture
-- (SVG v NAQSS, created 2026-10-28) put players who had not played into Best players.
create or replace function private.block_ratings_before_kickoff()
returns trigger language plpgsql security definer set search_path to '' as $$
declare m record;
begin
  select status, actual_kickoff_at, waug_event_id into m from public.matches where id = new.match_id;
  if found and m.waug_event_id is null and m.actual_kickoff_at is null
     and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', '', 'not started', 'open', 'postponed', 'cancelled') then
    return null; -- skip silently: nothing to rate before the match is played
  end if;
  return new;
end $$;
drop trigger if exists trg_00_block_ratings_before_kickoff on public.player_match_ratings;
create trigger trg_00_block_ratings_before_kickoff before insert or update of match_id on public.player_match_ratings
  for each row execute function private.block_ratings_before_kickoff();
