-- Suspensions created after the team's later matches were already completed were never served.
-- serve_player_suspensions_on_match_completion only runs when a match BECOMES completed, so a card
-- recorded late (imported/synced after the fact, or corrected by an operator) left the player
-- suspended for the rest of the competition. This applies the same serving rule retroactively.
create or replace function private.serve_suspension_from_completed_matches(p_discipline_id uuid)
returns integer language plpgsql security definer set search_path to '' as $function$
declare d public.season_player_discipline%rowtype; src public.matches%rowtype; m record; served int; n int := 0;
begin
  select * into d from public.season_player_discipline where id = p_discipline_id;
  if not found or d.status <> 'active' or d.matches_served >= d.matches_suspended or d.source_match_id is null then return 0; end if;
  select * into src from public.matches where id::text = d.source_match_id;
  if not found or src.match_date is null then return 0; end if;
  served := d.matches_served;
  for m in
    select x.id from public.matches x
    where x.season_id::text = d.season_id
      and x.waug_event_id is null
      and lower(coalesce(x.status,'')) in ('completed','finished','full_time','ft')
      and lower(coalesce(x.result_type,'')) <> 'walkover'
      and d.team_id in (x.home_team_id::text, x.away_team_id::text)
      and x.id::text <> d.source_match_id
      and (x.match_date::date, coalesce(x.match_time::text,'')) > (src.match_date::date, coalesce(src.match_time::text,''))
    order by x.match_date, x.match_time nulls first, x.id
  loop
    exit when served >= d.matches_suspended;
    -- Same rule as serve_player_suspensions_on_match_completion: served unless named in that match squad.
    if not exists (select 1 from public.match_squads ms where ms.match_id::text = m.id::text and ms.team_id::text = d.team_id
                   and exists (select 1 from public.tournament_players tp where tp.id::text = ms.player_id::text and tp.profile_id::text = d.player_profile_id)) then
      insert into public.season_suspension_service(discipline_id, match_id) values (d.id, m.id) on conflict do nothing;
      if found then served := served + 1; n := n + 1; end if;
    end if;
  end loop;
  if n > 0 then
    update public.season_player_discipline
       set matches_served = least(served, matches_suspended),
           status = case when served >= matches_suspended then 'served' else status end,
           updated_at = now()
     where id = d.id;
  end if;
  return n;
end $function$;
revoke all on function private.serve_suspension_from_completed_matches(uuid) from public, anon, authenticated;

create or replace function private.trg_serve_late_suspension()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  perform private.serve_suspension_from_completed_matches(new.id);
  return null;
end $function$;
revoke all on function private.trg_serve_late_suspension() from public, anon, authenticated;

drop trigger if exists trg_serve_late_suspension on public.season_player_discipline;
create trigger trg_serve_late_suspension after insert on public.season_player_discipline
  for each row execute function private.trg_serve_late_suspension();
