-- 1) TASFUED Fresher's Cup 7.0: 27 club registrations pointed at last edition's team, so the organiser saw 0 players
--    and "not submitted" while the players were registered on this edition's team. Point them at the right team.
update public.team_registrations r set team_id = cur.id, updated_at = now()
from (select r2.id reg_id, (select y.id from public.teams y where y.tournament_id = r2.tournament_id
                and ((r2.club_id is not null and y.club_id = r2.club_id) or lower(trim(y.name)) = lower(trim(r2.team_name)))
                order by (y.club_id is not distinct from r2.club_id) desc limit 1) id
      from public.team_registrations r2 left join public.teams t on t.id = r2.team_id
      where r2.team_id is not null and (t.id is null or t.tournament_id is distinct from r2.tournament_id)) cur
where r.id = cur.reg_id and cur.id is not null;

-- Their players are already registered: show those squads to the organiser as waiting for review.
update public.team_registrations r set squad_submission_status = 'submitted',
  submitted_players_count = (select count(*) from public.tournament_players x where x.team_id = r.team_id and x.tournament_id = r.tournament_id),
  players_submitted_at = coalesce(r.players_submitted_at, now()::text)
where r.tournament_id = '74e77cd2-57cb-4b07-9934-6cf2ae9f7681'
  and lower(coalesce(r.squad_submission_status, 'not_submitted')) = 'not_submitted'
  and exists (select 1 from public.tournament_players x where x.team_id = r.team_id and x.tournament_id = r.tournament_id);

-- Keep it right: a registration's team must belong to the registration's tournament.
create or replace function private.registration_team_in_tournament()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_tournament text; v_fix text;
begin
  if new.team_id is null or new.tournament_id is null then return new; end if;
  select tournament_id into v_tournament from public.teams where id = new.team_id;
  if v_tournament is not distinct from new.tournament_id then return new; end if;
  select y.id into v_fix from public.teams y where y.tournament_id = new.tournament_id
    and ((new.club_id is not null and y.club_id = new.club_id) or lower(trim(y.name)) = lower(trim(coalesce(new.team_name, new.display_name, ''))))
    order by (y.club_id is not distinct from new.club_id) desc limit 1;
  if v_fix is not null then new.team_id := v_fix; end if;
  return new;
end $function$;
drop trigger if exists trg_registration_team_in_tournament on public.team_registrations;
create trigger trg_registration_team_in_tournament before insert or update of team_id, tournament_id on public.team_registrations
  for each row execute function private.registration_team_in_tournament();

-- 2) Organiser reviews one registered player (approve, reject, or back to pending).
create or replace function public.organizer_review_tournament_player(p_player_id text, p_decision text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare p public.tournament_players; d text := lower(coalesce(p_decision, ''));
begin
  select * into p from public.tournament_players where id = p_player_id for update;
  if p.id is null then raise exception 'Player not found' using errcode = 'P0002'; end if;
  if auth.uid() is null or not private.can_manage_tournament(p.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  if d not in ('approved','rejected','pending') then raise exception 'Invalid decision'; end if;
  update public.tournament_players set
    registration_status = d,
    status = case d when 'approved' then 'active' when 'rejected' then 'rejected' else 'pending_approval' end
  where id = p.id;
  return jsonb_build_object('id', p.id, 'decision', d);
end $function$;
revoke all on function public.organizer_review_tournament_player(text,text) from public, anon;
grant execute on function public.organizer_review_tournament_player(text,text) to authenticated;
