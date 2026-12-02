-- Match-day shirt numbers. A team that changes kit for a match can wear different numbers; the lineup keeps
-- the match-day number (jersey_number) and remembers the registered number (registered_jersey_number), so
-- documents show "#14 (reg. #8)". The registration itself never changes.

alter table public.match_lineup_submissions add column if not exists kit text not null default 'home';
alter table public.match_lineup_players add column if not exists registered_jersey_number numeric;

-- Kit values: home, away, alternate, bibs.
create or replace function private.lineup_player_numbers()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.tournament_player_id is not null and (tg_op = 'INSERT' or new.registered_jersey_number is null
       or new.tournament_player_id is distinct from old.tournament_player_id) then
    select nullif(regexp_replace(coalesce(tp.jersey_number::text, ''), '[^0-9]', '', 'g'), '')::numeric into new.registered_jersey_number
    from public.tournament_players tp where tp.id = new.tournament_player_id;
  end if;
  if new.jersey_number is not null and (new.jersey_number < 0 or new.jersey_number > 99 or new.jersey_number <> trunc(new.jersey_number)) then
    raise exception 'Shirt number % is not valid. Use a whole number from 0 to 99.', new.jersey_number;
  end if;
  return new;
end $$;
drop trigger if exists trg_01_lineup_player_numbers on public.match_lineup_players;
create trigger trg_01_lineup_player_numbers before insert or update of jersey_number, tournament_player_id on public.match_lineup_players
  for each row execute function private.lineup_player_numbers();

-- Fill registered numbers on existing lineups (lineup rows only; registrations untouched).
update public.match_lineup_players lp set registered_jersey_number = nullif(regexp_replace(coalesce(tp.jersey_number::text, ''), '[^0-9]', '', 'g'), '')::numeric
from public.tournament_players tp
where tp.id = lp.tournament_player_id and lp.registered_jersey_number is null and tp.jersey_number is not null;

-- Team (before review) or organiser: which kit the team wears for this match.
create or replace function public.skor_set_lineup_kit(p_match text, p_team text, p_kit text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.match_lineup_submissions%rowtype; v_kit text := lower(coalesce(p_kit, 'home')); org boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if v_kit not in ('home', 'away', 'alternate', 'bibs') then raise exception 'Unknown kit'; end if;
  org := private.can_manage_match(p_match);
  if not (org or private.phase3_can_prepare_lineup(p_match, p_team)) then raise exception 'You do not manage this team'; end if;
  select * into s from public.match_lineup_submissions where match_id = p_match and team_id = p_team for update;
  if not found then raise exception 'Save the lineup draft first'; end if;
  if upper(s.status) not in ('DRAFT', 'CHANGES_REQUESTED', 'REJECTED') and not org then raise exception 'The lineup is with the organiser. Ask them to change the kit.'; end if;
  update public.match_lineup_submissions set kit = v_kit, updated_at = now() where id = s.id;
  return jsonb_build_object('success', true, 'kit', v_kit);
end $$;

-- Organiser: change one player's match-day number after submission or lock (player arrived in another shirt).
create or replace function public.skor_change_lineup_number(p_lineup_player text, p_number integer, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare lp public.match_lineup_players%rowtype; s public.match_lineup_submissions%rowtype; clash text; old_no numeric;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into lp from public.match_lineup_players where id = p_lineup_player for update;
  if not found then raise exception 'Player is not in this lineup'; end if;
  if not private.can_manage_match(lp.match_id) then raise exception 'Only the organiser can change numbers on a submitted lineup'; end if;
  select * into s from public.match_lineup_submissions where id::text = lp.lineup_id;
  if upper(coalesce(s.status, '')) = 'FINALIZED' then raise exception 'This match is finalised'; end if;
  if p_number is null or p_number < 0 or p_number > 99 then raise exception 'Use a whole number from 0 to 99'; end if;
  select display_name into clash from public.match_lineup_players where lineup_id = lp.lineup_id and id <> lp.id and jersey_number = p_number limit 1;
  if clash is not null then raise exception 'Number % is already worn by % in this lineup', p_number, clash; end if;
  old_no := lp.jersey_number;
  update public.match_lineup_players set jersey_number = p_number, updated_at = now() where id = lp.id;
  insert into public.match_lineup_audit (submission_id, match_id, team_id, action, actor_id, version_number, details)
  values (s.id, lp.match_id, lp.team_id, 'SHIRT_NUMBER_CHANGED', auth.uid(), s.current_version,
          jsonb_build_object('player', lp.display_name, 'tournament_player_id', lp.tournament_player_id, 'from', old_no, 'to', p_number,
                             'registered', lp.registered_jersey_number, 'reason', nullif(btrim(coalesce(p_reason, '')), '')));
  return jsonb_build_object('success', true, 'jersey_number', p_number, 'registered_jersey_number', lp.registered_jersey_number);
end $$;

-- Public: kit per team for a match (documents and match page).
create or replace function public.skor_lineup_kits(p_match text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(team_id, kit), '{}'::jsonb) from public.match_lineup_submissions where match_id = p_match
$$;

revoke all on function public.skor_set_lineup_kit(text, text, text), public.skor_change_lineup_number(text, integer, text) from public, anon;
grant execute on function public.skor_set_lineup_kit(text, text, text), public.skor_change_lineup_number(text, integer, text) to authenticated;
grant execute on function public.skor_lineup_kits(text) to anon, authenticated;
