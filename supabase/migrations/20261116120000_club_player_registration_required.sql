-- Club player registration: email, phone number and photo are required.
-- 1) skor_club_add_player (club dashboard "Register a player") now requires email and photo as well as phone.
--    The photo must be uploaded through SKOR (the signed-in manager's storage folder).
-- 2) Any club squad registration (manager-added or the player's own join request) is rejected without all three.
drop function if exists public.skor_club_add_player(text, text, text, text, integer, text);
create or replace function public.skor_club_add_player(p_club_id text, p_name text, p_phone text, p_position text default null,
  p_jersey integer default null, p_email text default null, p_photo text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_name text := nullif(trim(p_name), ''); v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), ''); prefix text; r public.team_players;
begin
  if not private.can_manage_club(p_club_id) then raise exception 'You do not manage this club' using errcode = '42501'; end if;
  if v_name is null or length(v_name) < 2 then raise exception 'Player name is required' using errcode = '22023'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'A valid email address is required' using errcode = '22023'; end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 10 then raise exception 'A valid phone (WhatsApp) number is required' using errcode = '22023'; end if;
  prefix := 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/' || auth.uid()::text || '/';
  if p_photo is null or left(p_photo, length(prefix)) <> prefix then raise exception 'A player photo is required' using errcode = '22023'; end if;
  if p_jersey is not null and (p_jersey < 0 or p_jersey > 99) then raise exception 'Shirt number must be 0-99' using errcode = '22023'; end if;
  if exists (select 1 from public.team_players x where x.club_id = p_club_id and lower(trim(x.display_name)) = lower(v_name)
               and lower(coalesce(x.status, 'active')) not in ('released', 'inactive', 'left', 'withdrawn', 'rejected')) then
    raise exception '% is already in your squad', v_name using errcode = '23505'; end if;
  if exists (select 1 from public.team_players x where x.club_id = p_club_id and lower(x.player_email) = v_email
               and lower(coalesce(x.status, 'active')) not in ('released', 'inactive', 'left', 'withdrawn', 'rejected')) then
    raise exception 'A player with this email is already in your squad' using errcode = '23505'; end if;
  insert into public.team_players (club_id, display_name, player_phone, player_email, photo_url, position, jersey_number, status, source, joined_date, created_by)
  values (p_club_id, v_name, v_phone, v_email, p_photo, nullif(trim(p_position), ''), p_jersey, 'active', 'manager_added', current_date, auth.uid())
  returning * into r;
  return jsonb_build_object('id', r.id, 'display_name', r.display_name);
end $function$;
grant execute on function public.skor_club_add_player(text, text, text, text, integer, text, text) to authenticated;
revoke execute on function public.skor_club_add_player(text, text, text, text, integer, text, text) from anon, public;

create or replace function private.require_club_player_contact() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.source in ('manager_added', 'club_player_invite_link') then
    if nullif(trim(coalesce(new.player_email, '')), '') is null then raise exception 'Email is required to register a player' using errcode = '22023'; end if;
    if length(regexp_replace(coalesce(new.player_phone, ''), '\D', '', 'g')) < 10 then raise exception 'A valid phone (WhatsApp) number is required to register a player' using errcode = '22023'; end if;
    if nullif(trim(coalesce(new.photo_url, '')), '') is null then raise exception 'A player photo is required to register a player' using errcode = '22023'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_00_require_club_player_contact on public.team_players;
create trigger trg_00_require_club_player_contact before insert on public.team_players
  for each row execute function private.require_club_player_contact();
