-- v311: transfer market fixes (audit of 18 Nov 2026).
-- 1  Final approval no longer blocked by the "one club per competition" rule (transferred-out / withdrawn rows are ignored).
-- 2  Counter-offers work (missing statuses added).
-- 3  Offers no longer get stuck when selling-club approval and/or player consent are not needed.
-- 4  Withdrawn, pending and other non-active players cannot be listed, bid on or shown on the market.
-- 5  Notifications at every step (selling club, buying club, player, organiser).
-- 6  Squad size (max players per team) checked at bid and at approval; a taken shirt number is cleared.
-- 7  Window in/out limits checked when the bid is placed, not only at the end. One active bid per club per player.
-- 8  A player can move back to a team he left earlier in the same competition.
-- 9  Clubs without a wallet (joined after activation) get one automatically.
-- 11 Club wallets and credit history visible only to the club, the organiser and admins.
-- 14 Currency name / code can be changed.
-- 15 Score corrections after full time adjust the match rewards.
-- Safe to re-run.

/* ---------- 2. statuses ---------- */
alter table public.tournament_transfer_offers drop constraint if exists tournament_transfer_offers_status_check;
alter table public.tournament_transfer_offers add constraint tournament_transfer_offers_status_check check (status = any (array[
  'submitted','seller_accepted','seller_rejected','seller_countered','buyer_declined_counter','player_accepted','player_declined',
  'organizer_approved','organizer_rejected','cancelled','completed']));
alter table public.tournament_transfer_offers drop constraint if exists tournament_transfer_offers_selling_club_status_check;
alter table public.tournament_transfer_offers add constraint tournament_transfer_offers_selling_club_status_check check (selling_club_status = any (array[
  'pending','accepted','rejected','waived','countered']));

/* ---------- helpers ---------- */
-- A registration that is really on the team (not withdrawn, pending, rejected, moved...).
create or replace function private.tp_is_transferable(p_status text, p_reg text) returns boolean language sql immutable as $$
  select lower(coalesce(p_status, 'active')) not in ('transferred_out','released','rejected','inactive','withdrawn','pending_approval','declined')
     and lower(coalesce(p_reg, 'approved')) not in ('transferred_out','released','rejected','withdrawn','pending','pending_approval','submitted','declined');
$$;

-- People who run a club in a competition: owner, managers, coaches, and the manager of its team there.
create or replace function private.transfer_club_staff(p_tournament text, p_club text) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct u.id), '{}') from auth.users u
  where u.id::text in (
      select c.owner_user_id::text from public.clubs c where c.id = p_club
      union select c.manager_user_id::text from public.clubs c where c.id = p_club
      union select r.user_id::text from public.club_roles r where r.club_id = p_club and lower(coalesce(r.status, 'active')) = 'active' and lower(r.role) in ('owner','manager','admin','coach')
      union select t.manager_user_id::text from public.teams t where t.club_id = p_club and t.tournament_id = p_tournament)
    or lower(u.email) in (
      select lower(c.owner_email) from public.clubs c where c.id = p_club
      union select lower(c.manager_email) from public.clubs c where c.id = p_club
      union select lower(t.manager_email) from public.teams t where t.club_id = p_club and t.tournament_id = p_tournament);
$$;

-- People who run the competition.
create or replace function private.transfer_organisers(p_tournament text) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct u.id), '{}') from auth.users u
  where u.id::text in (
      select t.created_by::text from public.tournaments t where t.id = p_tournament
      union select c.created_by::text from public.tournaments t join public.competitions c on c.id = t.competition_id where t.id = p_tournament
      union select ca.user_id::text from public.tournaments t join public.competition_access ca on ca.competition_id = t.competition_id where t.id = p_tournament and ca.status = 'active'
      union select tm.user_id::text from public.tournament_moderators tm where tm.tournament_id = p_tournament and tm.status = 'active')
    or lower(u.email) in (
      select lower(ca.user_email) from public.tournaments t join public.competition_access ca on ca.competition_id = t.competition_id where t.id = p_tournament and ca.status = 'active'
      union select lower(tm.user_email) from public.tournament_moderators tm where tm.tournament_id = p_tournament and tm.status = 'active');
$$;

create or replace function private.transfer_notify(p_users uuid[], p_title text, p_body text, p_url text, p_offer uuid) returns void
language sql security definer set search_path to '' as $$
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
  select distinct x, 'transfer', p_title, p_body, p_url, 'transfer_offer', p_offer::text from unnest(coalesce(p_users, '{}'::uuid[])) x where x is not null;
$$;

-- 9. Wallet for a club that joined after the organiser activated transfers.
create or replace function private.transfer_ensure_wallet(p_tournament text, p_club text, p_team text) returns public.tournament_club_wallets
language plpgsql security definer set search_path to '' as $$
declare w public.tournament_club_wallets; s public.tournament_transfer_settings;
begin
  select * into w from public.tournament_club_wallets where tournament_id = p_tournament and club_id = p_club;
  if found then return w; end if;
  select * into s from public.tournament_transfer_settings where tournament_id = p_tournament;
  insert into public.tournament_club_wallets (tournament_id, club_id, team_id, balance, lifetime_earned)
  values (p_tournament, p_club, p_team, coalesce(s.starting_balance, 0), coalesce(s.starting_balance, 0)) on conflict (tournament_id, club_id) do nothing;
  select * into w from public.tournament_club_wallets where tournament_id = p_tournament and club_id = p_club;
  insert into public.tournament_credit_ledger (tournament_id, club_id, wallet_id, entry_type, amount, balance_after, source_type, source_id, reward_code, description)
  values (p_tournament, p_club, w.id, 'starting_allocation', coalesce(s.starting_balance, 0), w.balance, 'tournament', p_tournament, 'starting_allocation', 'Tournament starting Club Credits')
  on conflict do nothing;
  return w;
end $$;

-- The club's team in this competition.
create or replace function private.transfer_club_team(p_tournament text, p_club text) returns text
language sql stable security definer set search_path to '' as $$
  select t.id from public.teams t where t.tournament_id = p_tournament and t.club_id = p_club order by t.id limit 1;
$$;

/* ---------- 1. one club per competition: ignore moved / withdrawn registrations ---------- */
create or replace function private.guard_tournament_player_single_club() returns trigger
language plpgsql set search_path to 'public', 'private', 'pg_catalog' as $$
begin
  if new.profile_id is null then return new; end if;
  if lower(coalesce(new.status, '')) in ('rejected','declined','released','transferred_out','withdrawn') then return new; end if;
  if new.tournament_id is not null and new.tournament_id <> '' then
    if exists (select 1 from public.tournament_players tp
      where tp.id <> coalesce(new.id, '') and tp.tournament_id = new.tournament_id and tp.profile_id = new.profile_id
        and lower(coalesce(tp.status, '')) not in ('rejected','declined','released','transferred_out','withdrawn')
        and coalesce(tp.club_id, '') <> coalesce(new.club_id, '')) then
      raise exception 'Player is already registered to another club in this tournament';
    end if;
  elsif new.competition_id is not null and new.competition_id <> '' then
    if exists (select 1 from public.tournament_players tp
      where tp.id <> coalesce(new.id, '') and (tp.tournament_id is null or tp.tournament_id = '') and tp.competition_id = new.competition_id
        and tp.profile_id = new.profile_id and lower(coalesce(tp.status, '')) not in ('rejected','declined','released','transferred_out','withdrawn')
        and coalesce(tp.club_id, '') <> coalesce(new.club_id, '')) then
      raise exception 'Player is already registered to another club in this competition';
    end if;
  end if;
  return new;
end $$;

/* ---------- 4. market shows only players really on a team ---------- */
do $$
declare v text; o text[];
begin
  v := pg_get_viewdef('public.tournament_player_market_values'::regclass);
  if position('tp_is_transferable_inline' in v) = 0 then
    v := replace(v, $q$WHERE (lower(COALESCE(tp.status, tp.registration_status, 'active'::text)) <> ALL (ARRAY['transferred_out'::text, 'released'::text, 'rejected'::text, 'inactive'::text]))$q$,
      $q$WHERE ((lower(COALESCE(tp.status, 'active'::text)) <> ALL (ARRAY['transferred_out'::text, 'released'::text, 'rejected'::text, 'inactive'::text, 'withdrawn'::text, 'pending_approval'::text, 'declined'::text])) AND (lower(COALESCE(tp.registration_status, 'approved'::text)) <> ALL (ARRAY['transferred_out'::text, 'released'::text, 'rejected'::text, 'withdrawn'::text, 'pending'::text, 'pending_approval'::text, 'submitted'::text, 'declined'::text, 'tp_is_transferable_inline'::text])))$q$);
    if position('tp_is_transferable_inline' in v) = 0 then raise exception 'Market view has changed; filter not applied'; end if;
    select reloptions into o from pg_class where oid = 'public.tournament_player_market_values'::regclass;
    execute 'create or replace view public.tournament_player_market_values as ' || v;
    if o is not null then execute format('alter view public.tournament_player_market_values set (%s)', array_to_string(o, ',')); end if;
  end if;
end $$;

/* ---------- bid ---------- */
create or replace function public.place_tournament_transfer_bid_v1(p_tournament_id text, p_window_id uuid, p_tournament_player_id text, p_to_club_id text, p_amount bigint, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  s public.tournament_transfer_settings%rowtype; win public.tournament_transfer_windows%rowtype; tp public.tournament_players%rowtype;
  buyer public.tournament_club_wallets%rowtype; seller public.tournament_club_wallets%rowtype; offer public.tournament_transfer_offers%rowtype;
  active_reserved bigint; spend_cap bigint; linked_player_user text; v_team text; v_max int; v_count int; v_lim int; v_done int; v_sell text; v_cons text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id = p_tournament_id and enabled = true;
  if not found then raise exception 'Transfer market is not enabled for this tournament'; end if;
  select * into win from public.tournament_transfer_windows where id = p_window_id and tournament_id = p_tournament_id for update;
  if not found then raise exception 'Transfer window not found'; end if;
  if not (now() between win.opens_at and win.closes_at) or win.status in ('closed','cancelled') then raise exception 'Transfer window is not open'; end if;
  if p_amount <= 0 then raise exception 'Bid must be greater than zero'; end if;

  select * into tp from public.tournament_players where id = p_tournament_player_id and tournament_id = p_tournament_id for update;
  if not found then raise exception 'Tournament player not found'; end if;
  if not private.tp_is_transferable(tp.status, tp.registration_status) then raise exception 'This player is not an active, approved member of a squad, so he cannot be signed'; end if;
  if tp.club_id is null then raise exception 'Player has no current tournament club'; end if;
  if tp.club_id = p_to_club_id then raise exception 'Player is already registered to this club'; end if;
  if not private.can_manage_club(p_to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;
  if exists (select 1 from public.tournament_transfer_offers x where x.tournament_player_id = tp.id and x.to_club_id = p_to_club_id
    and x.status in ('submitted','seller_countered','seller_accepted','player_accepted')) then
    raise exception 'Your club already has an active bid for this player. Withdraw it first to make a new one';
  end if;

  v_team := private.transfer_club_team(p_tournament_id, p_to_club_id);
  if v_team is null then raise exception 'Your club has no team in this competition'; end if;
  buyer := private.transfer_ensure_wallet(p_tournament_id, p_to_club_id, v_team);
  seller := private.transfer_ensure_wallet(p_tournament_id, tp.club_id, tp.team_id);
  select * into buyer from public.tournament_club_wallets where id = buyer.id for update;

  -- squad size
  select max_players_per_team into v_max from public.tournaments where id = p_tournament_id;
  select count(*) into v_count from public.tournament_players x where x.tournament_id = p_tournament_id and x.team_id = v_team and private.tp_is_transferable(x.status, x.registration_status);
  if coalesce(v_max, 0) > 0 and v_count >= v_max then
    raise exception 'Your squad already has % players, the most this competition allows. Release a player before signing another', v_count;
  end if;
  -- window limits, checked now instead of at the very end
  v_lim := coalesce(win.max_incoming, s.max_incoming_per_window, 0);
  select count(*) into v_done from public.tournament_player_transfer_history h join public.tournament_transfer_offers x on x.id = h.transfer_offer_id
    where h.tournament_id = p_tournament_id and h.to_club_id = p_to_club_id and x.window_id = p_window_id;
  if v_lim > 0 and v_done >= v_lim then raise exception 'Your club has already signed % players in this window, the limit', v_done; end if;
  v_lim := coalesce(win.max_outgoing, s.max_outgoing_per_window, 0);
  select count(*) into v_done from public.tournament_player_transfer_history h join public.tournament_transfer_offers x on x.id = h.transfer_offer_id
    where h.tournament_id = p_tournament_id and h.from_club_id = tp.club_id and x.window_id = p_window_id;
  if v_lim > 0 and v_done >= v_lim then raise exception 'The selling club has already sold % players in this window, the limit', v_done; end if;

  select coalesce(sum(amount), 0) into active_reserved from public.tournament_transfer_offers
  where tournament_id = p_tournament_id and to_club_id = p_to_club_id and status in ('submitted','seller_countered','seller_accepted','player_accepted');
  spend_cap := floor((buyer.balance * coalesce(s.max_spend_percent, 100)) / 100.0)::bigint;
  if p_amount + active_reserved > greatest(0, spend_cap - coalesce(s.minimum_reserve, 0)) then raise exception 'Bid exceeds available transfer budget'; end if;
  if buyer.balance - buyer.reserved_balance - coalesce(s.minimum_reserve, 0) < p_amount then raise exception 'Insufficient available Club Credits'; end if;

  linked_player_user := coalesce(tp.user_id, tp.claimed_by_user_id::text);
  v_sell := case when s.selling_club_approval_required then 'pending' else 'waived' end;
  v_cons := case when s.player_consent_required and linked_player_user is not null then 'pending' else 'waived' end;
  update public.tournament_club_wallets set reserved_balance = reserved_balance + p_amount, updated_at = now() where id = buyer.id;

  insert into public.tournament_transfer_offers (tournament_id, window_id, tournament_player_id, player_profile_id, player_user_id, player_name,
    from_club_id, from_team_id, to_club_id, to_team_id, amount, buyer_note, submitted_by, selling_club_status, player_consent_status, status)
  values (p_tournament_id, p_window_id, tp.id, tp.profile_id, linked_player_user, tp.display_name, tp.club_id, tp.team_id, p_to_club_id, v_team,
    p_amount, p_note, auth.uid(), v_sell, v_cons,
    case when v_sell = 'pending' then 'submitted' when v_cons = 'pending' then 'seller_accepted' else 'player_accepted' end)
  returning * into offer;
  return to_jsonb(offer) || jsonb_build_object('available_after_reserve', buyer.balance - (buyer.reserved_balance + p_amount));
end $$;

/* ---------- selling club accepts / rejects ---------- */
create or replace function public.review_tournament_transfer_bid_v1(p_offer_id uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.tournament_transfer_offers%rowtype; d text := lower(trim(p_decision));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id = p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.status <> 'submitted' then raise exception 'Offer is not awaiting selling club review'; end if;
  if not private.can_manage_club(o.from_club_id) and not private.current_user_is_admin() then raise exception 'Selling club manager permission required'; end if;
  if d not in ('accept','reject') then raise exception 'Decision must be accept or reject'; end if;
  if d = 'reject' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status = 'seller_rejected', selling_club_status = 'rejected', seller_note = p_note, seller_reviewed_by = auth.uid(),
      seller_reviewed_at = now(), negotiation_status = 'closed', last_action_by = 'seller', updated_at = now() where id = o.id returning * into o;
  else
    update public.tournament_transfer_offers set status = case when player_consent_status = 'pending' then 'seller_accepted' else 'player_accepted' end,
      selling_club_status = 'accepted', seller_note = p_note, seller_reviewed_by = auth.uid(), seller_reviewed_at = now(), negotiation_status = 'agreed',
      last_action_by = 'seller', updated_at = now() where id = o.id returning * into o;
  end if;
  return to_jsonb(o);
end $$;

/* ---------- buying club answers a counter-offer ---------- */
create or replace function public.respond_tournament_transfer_counter_v1(p_offer_id uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.tournament_transfer_offers%rowtype; s public.tournament_transfer_settings%rowtype; w public.tournament_club_wallets%rowtype;
  d text := lower(trim(p_decision)); delta bigint; available bigint; spend_cap bigint; active_reserved bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id = p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.status <> 'seller_countered' or o.counter_amount is null then raise exception 'Offer is not waiting for a buyer counteroffer decision'; end if;
  if not private.can_manage_club(o.to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;
  if d not in ('accept','decline') then raise exception 'Decision must be accept or decline'; end if;
  if d = 'decline' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status = 'buyer_declined_counter', negotiation_status = 'closed', last_action_by = 'buyer', updated_at = now()
    where id = o.id returning * into o;
    return to_jsonb(o);
  end if;
  select * into s from public.tournament_transfer_settings where tournament_id = o.tournament_id;
  select * into w from public.tournament_club_wallets where tournament_id = o.tournament_id and club_id = o.to_club_id for update;
  if not found then raise exception 'Buying club wallet not found'; end if;
  delta := o.counter_amount - o.amount;
  available := w.balance - w.reserved_balance - coalesce(s.minimum_reserve, 0);
  spend_cap := floor((w.balance * coalesce(s.max_spend_percent, 100)) / 100.0)::bigint;
  select coalesce(sum(amount), 0) into active_reserved from public.tournament_transfer_offers
   where tournament_id = o.tournament_id and to_club_id = o.to_club_id and id <> o.id and status in ('submitted','seller_countered','seller_accepted','player_accepted');
  if delta > 0 and available < delta then raise exception 'Insufficient available Club Credits for counteroffer'; end if;
  if o.counter_amount + active_reserved > greatest(0, spend_cap - coalesce(s.minimum_reserve, 0)) then raise exception 'Counteroffer exceeds tournament spending limit'; end if;
  update public.tournament_club_wallets set reserved_balance = greatest(0, reserved_balance + delta), updated_at = now() where id = w.id;
  update public.tournament_transfer_offers set amount = o.counter_amount, counter_amount = null, selling_club_status = 'accepted',
    status = case when player_consent_status = 'pending' then 'seller_accepted' else 'player_accepted' end,
    negotiation_status = 'agreed', last_action_by = 'buyer', updated_at = now()
  where id = o.id returning * into o;
  return to_jsonb(o);
end $$;

/* ---------- competing bids closed when a player moves (include countered bids) ---------- */
create or replace function private.close_competing_transfer_bids_v1() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  for r in select id from public.tournament_transfer_offers
    where tournament_id = new.tournament_id and tournament_player_id = new.old_tournament_player_id and id <> new.transfer_offer_id
      and status in ('submitted','seller_countered','seller_accepted','player_accepted') for update
  loop
    perform private.release_transfer_offer_reserve(r.id);
    update public.tournament_transfer_offers set status = 'cancelled', negotiation_status = 'closed',
      organizer_note = coalesce(organizer_note, 'Player transferred through another accepted offer'), updated_at = now() where id = r.id;
  end loop;
  return new;
end $$;

/* ---------- organiser final approval ---------- */
create or replace function public.organizer_approve_tournament_transfer_v1(p_offer_id uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.tournament_transfer_offers%rowtype; s public.tournament_transfer_settings%rowtype; oldp public.tournament_players%rowtype;
  newp public.tournament_players%rowtype; buyer public.tournament_club_wallets%rowtype; d text := lower(trim(p_decision));
  v_team text; v_max int; v_count int; v_num int; v_back text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id = p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if not private.can_manage_tournament(o.tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if d not in ('approve','reject') then raise exception 'Decision must be approve or reject'; end if;
  if o.organizer_status <> 'pending' then raise exception 'Organizer has already reviewed this offer'; end if;
  if o.status not in ('seller_accepted','player_accepted') then raise exception 'This offer is not waiting for organiser approval'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id = o.tournament_id;
  if d = 'reject' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status = 'organizer_rejected', organizer_status = 'rejected', organizer_note = p_note, organizer_reviewed_by = auth.uid(),
      organizer_reviewed_at = now(), negotiation_status = 'closed', updated_at = now() where id = o.id returning * into o;
    return to_jsonb(o);
  end if;
  if o.selling_club_status not in ('accepted','waived') then raise exception 'Selling club approval is required'; end if;
  if o.player_consent_status not in ('accepted','waived') then raise exception 'Player consent is required'; end if;

  select * into buyer from public.tournament_club_wallets where tournament_id = o.tournament_id and club_id = o.to_club_id for update;
  if buyer.reserved_balance < o.amount or buyer.balance < o.amount then raise exception 'Buying club no longer has reserved funds'; end if;
  select * into oldp from public.tournament_players where id = o.tournament_player_id for update;
  if not found then raise exception 'Original tournament registration not found'; end if;
  if oldp.club_id <> o.from_club_id then raise exception 'Player club changed after bid submission'; end if;
  if not private.tp_is_transferable(oldp.status, oldp.registration_status) then raise exception 'Player is no longer an active member of the selling squad'; end if;

  v_team := coalesce(o.to_team_id, buyer.team_id, private.transfer_club_team(o.tournament_id, o.to_club_id));
  if v_team is null then raise exception 'The buying club has no team in this competition'; end if;
  select max_players_per_team into v_max from public.tournaments where id = o.tournament_id;
  select count(*) into v_count from public.tournament_players x where x.tournament_id = o.tournament_id and x.team_id = v_team and private.tp_is_transferable(x.status, x.registration_status);
  if coalesce(v_max, 0) > 0 and v_count >= v_max then
    raise exception 'The buying team already has % players, the most this competition allows. It must release a player first', v_count;
  end if;
  v_num := oldp.jersey_number;
  if v_num is not null and exists (select 1 from public.tournament_players x where x.tournament_id = o.tournament_id and x.team_id = v_team
      and x.jersey_number = v_num and private.tp_is_transferable(x.status, x.registration_status)) then
    v_num := null; -- number taken at the new club; the club picks a new one
  end if;

  update public.tournament_club_wallets set reserved_balance = reserved_balance - o.amount, updated_at = now() where id = buyer.id;
  perform private.transfer_wallet_apply(o.tournament_id, o.to_club_id, -o.amount, 'transfer_spend', 'transfer', o.id::text, 'buyer_spend', 'Transfer fee for ' || o.player_name, auth.uid());
  perform private.transfer_ensure_wallet(o.tournament_id, o.from_club_id, o.from_team_id);
  perform private.transfer_wallet_apply(o.tournament_id, o.from_club_id, o.amount, 'transfer_income', 'transfer', o.id::text, 'seller_income', 'Transfer income for ' || o.player_name, auth.uid());
  update public.tournament_players set status = 'transferred_out', registration_status = 'transferred_out', transferred_out_at = now(),
    transferred_to_club_id = o.to_club_id, transfer_offer_id = o.id, transfer_effective_at = now() where id = oldp.id;

  -- Moving back to a team he left earlier in this competition: reuse that registration.
  if oldp.profile_id is not null then
    select x.id into v_back from public.tournament_players x where x.tournament_id = o.tournament_id and x.team_id = v_team and x.profile_id = oldp.profile_id and x.id <> oldp.id limit 1;
  end if;
  if v_back is not null then
    update public.tournament_players set status = 'active', registration_status = 'approved', club_id = o.to_club_id, jersey_number = v_num,
      position = coalesce(oldp.position, position), transferred_out_at = null, transferred_to_club_id = null, transfer_offer_id = o.id,
      transfer_effective_at = now(), previous_tournament_player_id = oldp.id, source = 'tournament_transfer'
    where id = v_back returning * into newp;
  else
    insert into public.tournament_players (tournament_id, season_id, team_id, profile_id, display_name, jersey_number, position, height_cm, dominant_hand, nationality,
      player_email, player_phone, claim_status, claimed_by_user_id, photo_url, sport_person_id, identity_status, identity_confidence, identity_resolution_method,
      identity_resolved_at, club_id, team_player_id, competition_id, user_id, status, registration_status, source, transfer_offer_id, transfer_effective_at, previous_tournament_player_id)
    values (oldp.tournament_id, oldp.season_id, v_team, oldp.profile_id, oldp.display_name, v_num, oldp.position, oldp.height_cm, oldp.dominant_hand, oldp.nationality,
      oldp.player_email, oldp.player_phone, oldp.claim_status, oldp.claimed_by_user_id, oldp.photo_url, oldp.sport_person_id, oldp.identity_status, oldp.identity_confidence,
      'tournament_transfer', now(), o.to_club_id, oldp.team_player_id, oldp.competition_id, oldp.user_id, 'active', 'approved', 'tournament_transfer', o.id, now(), oldp.id)
    returning * into newp;
  end if;

  insert into public.tournament_player_transfer_history (tournament_id, transfer_offer_id, player_profile_id, player_user_id, player_name, old_tournament_player_id,
    new_tournament_player_id, from_club_id, from_team_id, to_club_id, to_team_id, transfer_value, currency_code, effective_at, old_club_stats, created_by)
  values (o.tournament_id, o.id, o.player_profile_id, o.player_user_id, o.player_name, oldp.id, newp.id, o.from_club_id, o.from_team_id, o.to_club_id, newp.team_id,
    o.amount, s.currency_code, now(), jsonb_build_object('appearances', coalesce(oldp.appearances, 0), 'goals', coalesce(oldp.goals, 0), 'assists', coalesce(oldp.assists, 0),
      'yellow_cards', coalesce(oldp.yellow_cards, 0), 'red_cards', coalesce(oldp.red_cards, 0), 'motm_awards', coalesce(oldp.motm_awards, 0), 'avg_rating', coalesce(oldp.avg_rating, 0)), auth.uid());
  update public.tournament_transfer_offers set status = 'completed', organizer_status = 'approved', organizer_note = p_note, organizer_reviewed_by = auth.uid(),
    organizer_reviewed_at = now(), completed_at = now(), negotiation_status = 'closed', updated_at = now(), to_team_id = newp.team_id where id = o.id returning * into o;
  return to_jsonb(o) || jsonb_build_object('new_tournament_player_id', newp.id, 'jersey_number', newp.jersey_number, 'number_cleared', oldp.jersey_number is not null and newp.jersey_number is null);
end $$;

/* ---------- 5. notifications at every step ---------- */
create or replace function private.transfer_offer_notify() returns trigger
language plpgsql security definer set search_path to '' as $$
declare buyer uuid[]; seller uuid[]; org uuid[]; pl uuid[] := '{}'; fromn text; ton text; cur text; amt text; tname text; comp text;
  club_url text := '/club-manager-dashboard?section=competitions'; org_url text; who text := coalesce(new.player_name, 'the player'); extra text := '';
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  select coalesce(c.name, new.from_club_id) into fromn from public.clubs c where c.id = new.from_club_id; fromn := coalesce(fromn, 'The selling club');
  select coalesce(c.name, new.to_club_id) into ton from public.clubs c where c.id = new.to_club_id; ton := coalesce(ton, 'The buying club');
  select coalesce(s.currency_code, 'CC') into cur from public.tournament_transfer_settings s where s.tournament_id = new.tournament_id;
  select t.name, t.competition_id into tname, comp from public.tournaments t where t.id = new.tournament_id;
  amt := to_char(new.amount, 'FM999,999,999,990') || ' ' || coalesce(cur, 'CC');
  org_url := case when comp is not null then '/organizer/competition?id=' || comp || '&section=transfers' else club_url end;
  buyer := private.transfer_club_staff(new.tournament_id, new.to_club_id);
  seller := private.transfer_club_staff(new.tournament_id, new.from_club_id);
  if new.player_user_id ~ '^[0-9a-fA-F-]{36}$' then pl := array[new.player_user_id::uuid]; end if;

  if new.status = 'submitted' then
    perform private.transfer_notify(seller, format('Transfer bid for %s', who), format('%s bid %s for %s. Accept, counter or reject it.', ton, amt, who), club_url, new.id);
  elsif new.status = 'seller_accepted' then
    perform private.transfer_notify(buyer, format('Bid accepted: %s', who), format('%s accepted your %s bid. Waiting for %s to agree.', fromn, amt, who), club_url, new.id);
    perform private.transfer_notify(pl, 'A transfer needs your answer', format('%s and %s have agreed to move you from %s to %s in %s. Accept or decline it.', fromn, ton, fromn, ton, coalesce(tname, 'the competition')), '/player-transfer-consent', new.id);
  elsif new.status = 'player_accepted' then
    perform private.transfer_notify(buyer || seller, format('Transfer agreed: %s', who), format('%s from %s to %s for %s is agreed and waiting for the organiser to approve it.', who, fromn, ton, amt), club_url, new.id);
    perform private.transfer_notify(org, 'Transfer waiting for your approval', format('%s: %s to %s for %s. Approve or reject it.%s', who, fromn, ton, amt,
      case when new.player_user_id is null then ' The player has no SKOR account, so confirm he agrees before approving.' else '' end), org_url, new.id);
  elsif new.status = 'seller_rejected' then
    perform private.transfer_notify(buyer, format('Bid rejected: %s', who), format('%s rejected your %s bid for %s. Your credits have been released.', fromn, amt, who), club_url, new.id);
  elsif new.status = 'seller_countered' then
    perform private.transfer_notify(buyer, format('Counter-offer for %s', who), format('%s want %s %s for %s (you bid %s). Accept or decline it.', fromn,
      to_char(new.counter_amount, 'FM999,999,999,990'), coalesce(cur, 'CC'), who, amt), club_url, new.id);
  elsif new.status = 'buyer_declined_counter' then
    perform private.transfer_notify(seller, format('Counter-offer declined: %s', who), format('%s declined your counter-offer for %s.', ton, who), club_url, new.id);
  elsif new.status = 'player_declined' then
    perform private.transfer_notify(buyer || seller, format('%s declined the transfer', who), format('%s does not want to move from %s to %s. The bid is closed.', who, fromn, ton), club_url, new.id);
  elsif new.status = 'cancelled' then
    if coalesce(new.organizer_note, '') like 'Player transferred%' then
      perform private.transfer_notify(buyer, format('%s signed elsewhere', who), format('%s moved to another club, so your %s bid is closed and your credits are released.', who, amt), club_url, new.id);
    else
      perform private.transfer_notify(seller, format('Bid withdrawn: %s', who), format('%s withdrew their %s bid for %s.', ton, amt, who), club_url, new.id);
    end if;
  elsif new.status = 'organizer_rejected' then
    perform private.transfer_notify(buyer || seller || pl, format('Transfer rejected: %s', who), format('The organiser rejected the move of %s from %s to %s.%s', who, fromn, ton,
      case when coalesce(new.organizer_note, '') <> '' then ' Note: ' || new.organizer_note else '' end), club_url, new.id);
  elsif new.status = 'completed' then
    if exists (select 1 from public.tournament_player_transfer_history h join public.tournament_players a on a.id = h.old_tournament_player_id
      join public.tournament_players b on b.id = h.new_tournament_player_id where h.transfer_offer_id = new.id and a.jersey_number is not null and b.jersey_number is null) then
      extra := ' His old shirt number is already taken, so give him a new number in your squad.';
    end if;
    perform private.transfer_notify(buyer, format('Signed: %s', who), format('%s has joined you from %s for %s.%s', who, fromn, amt, extra), club_url, new.id);
    perform private.transfer_notify(seller, format('Sold: %s', who), format('%s has moved to %s. %s has been added to your wallet.', who, ton, amt), club_url, new.id);
    perform private.transfer_notify(pl, 'Your transfer is complete', format('You are now registered for %s in %s. Your stats at %s stay on your career record.', ton, coalesce(tname, 'the competition'), fromn), '/player-transfer-consent', new.id);
  end if;
  return new;
exception when others then
  raise warning 'transfer_offer_notify: %', sqlerrm; -- never block a transfer step
  return new;
end $$;
drop trigger if exists zz_transfer_offer_notify on public.tournament_transfer_offers;
create trigger zz_transfer_offer_notify after insert or update of status on public.tournament_transfer_offers
  for each row execute function private.transfer_offer_notify();

/* ---------- 11. wallets and credit history are private to the club and organiser ---------- */
drop policy if exists transfer_wallets_tournament_read on public.tournament_club_wallets;
drop policy if exists transfer_wallets_scoped_read on public.tournament_club_wallets;
create policy transfer_wallets_scoped_read on public.tournament_club_wallets for select to authenticated
  using (private.current_user_is_admin() or private.can_manage_tournament(tournament_id) or private.can_manage_club(club_id));
drop policy if exists transfer_ledger_tournament_read on public.tournament_credit_ledger;
drop policy if exists transfer_ledger_scoped_read on public.tournament_credit_ledger;
create policy transfer_ledger_scoped_read on public.tournament_credit_ledger for select to authenticated
  using (private.current_user_is_admin() or private.can_manage_tournament(tournament_id) or private.can_manage_club(club_id));
revoke select, insert, update, delete on public.tournament_club_wallets, public.tournament_credit_ledger from anon;

/* ---------- 14. currency name / code ---------- */
create or replace function public.skor_transfer_currency_save(p_tournament_id text, p_currency_name text, p_currency_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.tournament_transfer_settings;
begin
  if not private.can_manage_tournament(p_tournament_id) and not coalesce(private.current_user_is_admin(), false) then raise exception 'Organizer permission required'; end if;
  update public.tournament_transfer_settings set currency_name = coalesce(nullif(left(trim(p_currency_name), 40), ''), currency_name),
    currency_code = coalesce(nullif(upper(left(trim(p_currency_code), 6)), ''), currency_code), updated_at = now()
  where tournament_id = p_tournament_id returning * into s;
  if s.tournament_id is null then raise exception 'Activate transfers first'; end if;
  return to_jsonb(s);
end $$;
grant execute on function public.skor_transfer_currency_save(text, text, text) to authenticated;
revoke execute on function public.skor_transfer_currency_save(text, text, text) from anon;

/* ---------- 15. score corrections adjust match rewards ---------- */
create or replace function private.transfer_match_rewards_reconcile(p_match_id text) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; s public.tournament_transfer_settings%rowtype; hc text; ac text; r record; want bigint; have bigint; done boolean;
begin
  select * into m from public.matches where id = p_match_id;
  if not found or m.tournament_id is null then return; end if;
  select * into s from public.tournament_transfer_settings where tournament_id = m.tournament_id and enabled = true;
  if not found then return; end if;
  select club_id into hc from public.teams where id = m.home_team_id; select club_id into ac from public.teams where id = m.away_team_id;
  if hc is null then select club_id into hc from public.team_registrations where tournament_id = m.tournament_id and team_id = m.home_team_id limit 1; end if;
  if ac is null then select club_id into ac from public.team_registrations where tournament_id = m.tournament_id and team_id = m.away_team_id limit 1; end if;
  if hc is null or ac is null then return; end if;
  done := lower(coalesce(m.status, '')) in ('completed','finished','ended','closed') and lower(coalesce(m.result_type, '')) <> 'walkover';
  for r in select hc as club_id, m.home_team_id as team_id, coalesce(m.home_score, 0) as gf, coalesce(m.away_score, 0) as ga
           union all select ac, m.away_team_id, coalesce(m.away_score, 0), coalesce(m.home_score, 0) loop
    want := case when not done then 0 else
      (case when r.gf > r.ga then s.win_reward when r.gf = r.ga then s.draw_reward else 0 end) + r.gf * s.goal_reward + (case when r.ga = 0 then s.clean_sheet_reward else 0 end) end;
    select coalesce(sum(amount), 0) into have from public.tournament_credit_ledger
      where tournament_id = m.tournament_id and club_id = r.club_id and source_type in ('match','match_correction') and (source_id = m.id or source_id like m.id || '@%');
    if want <> have then
      begin
        perform private.transfer_ensure_wallet(m.tournament_id, r.club_id, r.team_id);
        perform private.transfer_wallet_apply(m.tournament_id, r.club_id, want - have, 'match_correction', 'match_correction',
          m.id || '@' || floor(extract(epoch from clock_timestamp()) * 1000)::text, 'adjust',
          format('Result corrected to %s-%s: reward adjusted', coalesce(m.home_score, 0), coalesce(m.away_score, 0)), null);
      exception when others then raise warning 'transfer reward correction for %: %', r.club_id, sqlerrm;
      end;
    end if;
  end loop;
end $$;

create or replace function private.tournament_transfer_match_reward_trigger() returns trigger
language plpgsql security definer set search_path to '' as $$
declare now_done boolean; was_done boolean;
begin
  if new.waug_event_id is not null then return new; end if;
  now_done := lower(coalesce(new.status, '')) in ('completed','finished','ended','closed');
  was_done := lower(coalesce(old.status, '')) in ('completed','finished','ended','closed');
  if not now_done then return new; end if;
  if not exists (select 1 from public.tournament_transfer_settings where tournament_id = new.tournament_id and enabled = true) then return new; end if;
  begin
    if not was_done and not exists (select 1 from public.tournament_credit_ledger where source_type = 'match' and source_id = new.id) then
      perform private.award_tournament_match_credits_v1(new.id);
    elsif (not was_done or (old.home_score, old.away_score, old.result_type) is distinct from (new.home_score, new.away_score, new.result_type))
      and exists (select 1 from public.tournament_credit_ledger where source_type = 'match' and source_id = new.id) then
      -- only matches that already paid rewards are corrected (matches played before transfers were switched on stay unpaid)
      perform private.transfer_match_rewards_reconcile(new.id);
    end if;
  exception when others then raise warning 'transfer match rewards: %', sqlerrm; -- never block saving a result
  end;
  return new;
end $$;
drop trigger if exists tournament_transfer_match_reward_after_complete on public.matches;
create trigger tournament_transfer_match_reward_after_complete after update of status, home_score, away_score, result_type on public.matches
  for each row execute function private.tournament_transfer_match_reward_trigger();

-- Check: should show the new statuses and the private wallet policy.
select (select pg_get_constraintdef(oid) from pg_constraint where conname = 'tournament_transfer_offers_status_check') as statuses,
  (select count(*) from pg_policies where policyname in ('transfer_wallets_scoped_read','transfer_ledger_scoped_read')) as private_policies,
  (select count(*) from pg_trigger where tgname = 'zz_transfer_offer_notify') as notify_trigger;
