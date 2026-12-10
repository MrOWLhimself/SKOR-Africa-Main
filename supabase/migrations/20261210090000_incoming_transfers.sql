-- v348: players who join a team from outside the competition (for example a student who moved from a department
-- that is not playing). The old team is kept as a name only, so no team or club is created for it.
-- Shown publicly in the competition's Transfers tab as "Joined from outside the league". Safe to re-run.
alter table public.tournament_players add column if not exists transferred_from_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tournament_players_transferred_from_name_len') then
    alter table public.tournament_players add constraint tournament_players_transferred_from_name_len
      check (transferred_from_name is null or length(transferred_from_name) between 2 and 120);
  end if;
end $$;

-- Public list for one tournament: player, position, the old team's name, the new team, and when.
create or replace function public.skor_incoming_transfers(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'player_id', tp.id, 'name', tp.display_name, 'position', tp.position, 'photo', tp.photo_url,
      'from', tp.transferred_from_name, 'to_team_id', tp.team_id, 'to', tm.name, 'to_logo', tm.logo_url,
      'at', coalesce(tp.transfer_effective_at, tp.created_at))
    order by coalesce(tp.transfer_effective_at, tp.created_at) desc, tp.display_name), '[]'::jsonb)
  from public.tournament_players tp
  join public.tournaments t on t.id = tp.tournament_id and coalesce(t.is_public, true)
  left join public.teams tm on tm.id = tp.team_id
  where tp.tournament_id = p_tournament_id and tp.transferred_from_name is not null
    and lower(coalesce(tp.status, 'active')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out');
$$;
revoke all on function public.skor_incoming_transfers(text) from public;
grant execute on function public.skor_incoming_transfers(text) to anon, authenticated;

-- Organisers record (or clear) where a squad player came from. Only the competition's organisers and admins.
create or replace function public.skor_set_player_transferred_from(p_player_id text, p_from text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare tp public.tournament_players%rowtype; v text := nullif(trim(coalesce(p_from, '')), '');
begin
  select * into tp from public.tournament_players where id::text = p_player_id;
  if not found then raise exception 'Player not found'; end if;
  if not (coalesce(private.can_manage_tournament(tp.tournament_id), false) or coalesce(private.current_user_is_admin(), false)) then
    raise exception 'Only the competition organisers can record a transfer';
  end if;
  if v is not null and length(v) not between 2 and 120 then raise exception 'Enter the previous team or department (2 to 120 characters)'; end if;
  update public.tournament_players set transferred_from_name = v,
    transfer_effective_at = case when v is null then transfer_effective_at else coalesce(transfer_effective_at, now()) end
  where id = tp.id;
  return jsonb_build_object('player_id', tp.id, 'from', v);
end $$;
revoke all on function public.skor_set_player_transferred_from(text, text) from public, anon;
grant execute on function public.skor_set_player_transferred_from(text, text) to authenticated;
