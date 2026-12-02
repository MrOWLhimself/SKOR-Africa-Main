-- Player contact privacy.
-- Clubs register players with email and WhatsApp so SKOR can link each registration to a player profile.
-- Those details must not be readable by the public or by other users of the site (rival clubs, agents, scouts).
--
-- Before: anyone with the public key (signed in or not) could read every registered player's phone and email
-- straight from the tables (team_players, tournament_players, player_profiles.whatsapp, sport_people, players).
-- After:  the contact columns are not readable through the API at all. SKOR's own database functions still use them
--         (profile linking, claim invites, notifications), and:
--           * the club that registered the player (club staff / team manager) and SKOR admins see them in full
--           * the competition organiser sees them masked (080•••••123, jo•••@gmail.com) plus "contact on file"
--           * the player sees their own
--         via public.skor_player_contacts / public.skor_my_player_contact.
-- Part A: functions, masking and the squad-contact trigger. Part B (20261118100000) locks the columns.

-- This view runs with the caller's rights and listed the contact columns in an inner step (never in its output).
do $$ declare def text; begin
  def := pg_get_viewdef('public.tournament_player_market_values'::regclass);
  if position('tp.player_email' in def) = 0 then return; end if;
  def := replace(def, E'            tp.player_email,\n', '');
  def := replace(def, E'            tp.player_phone,\n', '');
  def := replace(def, E'            tp.claim_requester_email,\n', '');
  if position('tp.player_email' in def) > 0 or position('tp.claim_requester_email' in def) > 0 then raise exception 'market values view: contact columns still present'; end if;
  execute 'create or replace view public.tournament_player_market_values with (security_invoker = true) as ' || def;
end $$;

create or replace function private.mask_email(e text) returns text language sql immutable set search_path to '' as $$
  select case when e is null or position('@' in e) = 0 then null
    else left(split_part(e, '@', 1), 2) || '•••@' || split_part(e, '@', 2) end
$$;
create or replace function private.mask_phone(p text) returns text language sql immutable set search_path to '' as $$
  select case when coalesce(length(regexp_replace(p, '\D', '', 'g')), 0) < 6 then null
    else left(regexp_replace(p, '\s', '', 'g'), 3) || '•••••' || right(regexp_replace(p, '\D', '', 'g'), 3) end
$$;

-- Contacts for registrations the caller is allowed to see. p_kind: 'tournament_players' | 'team_players'.
-- access = 'full' (club that registered the player, the player, SKOR admin) or 'masked' (competition organiser).
-- Rows the caller has no right to are left out.
create or replace function public.skor_player_contacts(p_kind text, p_ids text[])
returns table(id text, email text, phone text, access text, has_email boolean, has_phone boolean)
language plpgsql stable security definer set search_path to '' as $$
declare uid uuid := auth.uid(); adm boolean;
begin
  if uid is null then return; end if;
  if coalesce(cardinality(p_ids), 0) > 5000 then raise exception 'Ask for at most 5000 players at a time'; end if;
  adm := coalesce(public.is_admin(), false);
  if p_kind = 'tournament_players' then
    return query
    with r as (
      select tp.id, tp.player_email e, tp.player_phone ph,
        case when adm or tp.user_id = uid::text or tp.claimed_by_user_id = uid
               or tm.manager_user_id::text = uid::text
               or private.can_manage_club(coalesce(tp.club_id, tm.club_id)::text) then 'full'
             when private.can_manage_tournament(tp.tournament_id) then 'masked' end acc
      from public.tournament_players tp left join public.teams tm on tm.id = tp.team_id
      where tp.id = any(p_ids))
    select r.id, case when r.acc = 'full' then r.e else private.mask_email(r.e) end,
           case when r.acc = 'full' then r.ph else private.mask_phone(r.ph) end, r.acc,
           nullif(trim(coalesce(r.e, '')), '') is not null, nullif(trim(coalesce(r.ph, '')), '') is not null
    from r where r.acc is not null;
  elsif p_kind = 'team_players' then
    return query
    with r as (
      select tp.id, tp.player_email e, tp.player_phone ph,
        case when adm or tp.user_id = uid::text
               or tm.manager_user_id::text = uid::text
               or private.can_manage_club(coalesce(tp.club_id, tm.club_id)::text) then 'full'
             when tp.tournament_id is not null and private.can_manage_tournament(tp.tournament_id) then 'masked' end acc
      from public.team_players tp left join public.teams tm on tm.id = tp.team_id
      where tp.id = any(p_ids))
    select r.id, case when r.acc = 'full' then r.e else private.mask_email(r.e) end,
           case when r.acc = 'full' then r.ph else private.mask_phone(r.ph) end, r.acc,
           nullif(trim(coalesce(r.e, '')), '') is not null, nullif(trim(coalesce(r.ph, '')), '') is not null
    from r where r.acc is not null;
  else
    raise exception 'Unknown player list %', p_kind;
  end if;
end $$;
revoke all on function public.skor_player_contacts(text, text[]) from public, anon;
grant execute on function public.skor_player_contacts(text, text[]) to authenticated;

-- The signed-in player's own contact fields on their player profile (to edit them or prefill forms).
create or replace function public.skor_my_player_contact() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce((select jsonb_build_object('profile_id', pp.id, 'whatsapp', pp.whatsapp, 'phone_e164', pp.phone_e164,
            'agent_email', pp.agent_email, 'agent_phone', pp.agent_phone)
          from public.player_profiles pp where pp.user_id = auth.uid()::text order by pp.updated_at desc nulls last limit 1), '{}'::jsonb)
$$;
revoke all on function public.skor_my_player_contact() from public, anon;
grant execute on function public.skor_my_player_contact() to authenticated;

-- The signed-in player's competition registrations (linked to their account, or registered with their email).
create or replace function public.skor_my_competition_entries(p_limit int default 50) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'player_email' - 'player_phone' - 'claim_requester_email' - 'pass_code' order by x.created_at desc), '[]'::jsonb)
  from (select tp.* from public.tournament_players tp
        where auth.uid() is not null
          and (tp.user_id = auth.uid()::text or tp.claimed_by_user_id = auth.uid()
               or (nullif(auth.jwt() ->> 'email', '') is not null and lower(tp.player_email) = lower(auth.jwt() ->> 'email')))
        order by tp.created_at desc limit greatest(1, least(coalesce(p_limit, 50), 500))) x
$$;
revoke all on function public.skor_my_competition_entries(int) from public, anon;
grant execute on function public.skor_my_competition_entries(int) to authenticated;

-- A competition entry made from a squad player keeps the squad contact even though the browser can no longer read it.
create or replace function private.tp_copy_squad_contact() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_email text; v_phone text;
begin
  if new.team_player_id is not null and (nullif(trim(coalesce(new.player_email, '')), '') is null or nullif(trim(coalesce(new.player_phone, '')), '') is null) then
    select tp.player_email, tp.player_phone into v_email, v_phone from public.team_players tp where tp.id = new.team_player_id;
    if nullif(trim(coalesce(new.player_email, '')), '') is null and v_email is not null then new.player_email := v_email; end if;
    if nullif(trim(coalesce(new.player_phone, '')), '') is null and v_phone is not null then new.player_phone := v_phone; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_05_copy_squad_contact on public.tournament_players;
create trigger trg_05_copy_squad_contact before insert or update of team_player_id on public.tournament_players
  for each row execute function private.tp_copy_squad_contact();
