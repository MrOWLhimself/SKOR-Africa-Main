-- V71.4 post-base integrity hardening.
create or replace function private.transfer_wallet_apply(
  p_tournament_id text,p_club_id text,p_amount bigint,p_entry_type text,p_source_type text,p_source_id text,p_reward_code text,p_description text,p_actor uuid default null
) returns bigint language plpgsql security definer set search_path='' as $$
declare w public.tournament_club_wallets%rowtype; new_balance bigint;
begin
  select * into w from public.tournament_club_wallets where tournament_id=p_tournament_id and club_id=p_club_id for update;
  if not found then raise exception 'Tournament club wallet not found'; end if;
  if p_source_type is not null and p_source_id is not null and p_reward_code is not null and exists(
    select 1 from public.tournament_credit_ledger where tournament_id=p_tournament_id and club_id=p_club_id and source_type=p_source_type and source_id=p_source_id and reward_code=p_reward_code
  ) then return w.balance; end if;
  new_balance:=w.balance+p_amount;
  if new_balance<0 then raise exception 'Insufficient Club Credits'; end if;
  if w.reserved_balance>new_balance then raise exception 'Reserved balance exceeds available balance'; end if;
  update public.tournament_club_wallets set balance=new_balance,lifetime_earned=lifetime_earned+case when p_amount>0 then p_amount else 0 end,lifetime_spent=lifetime_spent+case when p_amount<0 then -p_amount else 0 end,updated_at=now() where id=w.id;
  insert into public.tournament_credit_ledger(tournament_id,club_id,wallet_id,entry_type,amount,balance_after,source_type,source_id,reward_code,description,created_by)
  values(p_tournament_id,p_club_id,w.id,p_entry_type,p_amount,new_balance,p_source_type,p_source_id,p_reward_code,p_description,p_actor);
  return new_balance;
end; $$;

create or replace function public.update_tournament_transfer_settings_v1(
  p_tournament_id text,p_starting_balance bigint,p_win_reward bigint,p_draw_reward bigint,p_goal_reward bigint,p_clean_sheet_reward bigint,
  p_max_incoming integer,p_max_outgoing integer,p_minimum_reserve bigint,p_max_spend_percent numeric,p_player_consent_required boolean,p_selling_club_approval_required boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.tournament_transfer_settings%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if least(p_starting_balance,p_win_reward,p_draw_reward,p_goal_reward,p_clean_sheet_reward,p_minimum_reserve)<0 then raise exception 'Credit values cannot be negative'; end if;
  if p_max_incoming<0 or p_max_outgoing<0 then raise exception 'Transfer limits cannot be negative'; end if;
  if p_max_spend_percent<=0 or p_max_spend_percent>100 then raise exception 'Maximum spend percent must be between 0 and 100'; end if;
  insert into public.tournament_transfer_settings(tournament_id,enabled,starting_balance,win_reward,draw_reward,goal_reward,clean_sheet_reward,max_incoming_per_window,max_outgoing_per_window,minimum_reserve,max_spend_percent,player_consent_required,selling_club_approval_required,created_by)
  values(p_tournament_id,true,p_starting_balance,p_win_reward,p_draw_reward,p_goal_reward,p_clean_sheet_reward,p_max_incoming,p_max_outgoing,p_minimum_reserve,p_max_spend_percent,p_player_consent_required,p_selling_club_approval_required,auth.uid())
  on conflict(tournament_id) do update set enabled=true,starting_balance=excluded.starting_balance,win_reward=excluded.win_reward,draw_reward=excluded.draw_reward,goal_reward=excluded.goal_reward,clean_sheet_reward=excluded.clean_sheet_reward,max_incoming_per_window=excluded.max_incoming_per_window,max_outgoing_per_window=excluded.max_outgoing_per_window,minimum_reserve=excluded.minimum_reserve,max_spend_percent=excluded.max_spend_percent,player_consent_required=excluded.player_consent_required,selling_club_approval_required=excluded.selling_club_approval_required,updated_at=now()
  returning * into s; return to_jsonb(s);
end; $$;
grant execute on function public.update_tournament_transfer_settings_v1(text,bigint,bigint,bigint,bigint,bigint,integer,integer,bigint,numeric,boolean,boolean) to authenticated;

-- Replace the original bid function so player consent is waived only for legacy/unlinked players.
create or replace function public.place_tournament_transfer_bid_v1(
  p_tournament_id text,p_window_id uuid,p_tournament_player_id text,p_to_club_id text,p_amount bigint,p_note text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.tournament_transfer_settings%rowtype; win public.tournament_transfer_windows%rowtype; tp public.tournament_players%rowtype; buyer public.tournament_club_wallets%rowtype; seller public.tournament_club_wallets%rowtype; offer public.tournament_transfer_offers%rowtype; active_reserved bigint; spend_cap bigint; linked_player_user text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=p_tournament_id and enabled=true; if not found then raise exception 'Transfer market is not enabled for this tournament'; end if;
  select * into win from public.tournament_transfer_windows where id=p_window_id and tournament_id=p_tournament_id for update; if not found then raise exception 'Transfer window not found'; end if;
  if not(now() between win.opens_at and win.closes_at) or win.status in ('closed','cancelled') then raise exception 'Transfer window is not open'; end if;
  select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=p_tournament_id for update; if not found then raise exception 'Tournament player not found'; end if;
  if p_amount<=0 then raise exception 'Bid must be greater than zero'; end if;
  if lower(coalesce(tp.status,tp.registration_status,'')) in ('transferred_out','released','rejected','inactive') then raise exception 'Player is not currently transferable'; end if;
  if tp.club_id is null or tp.club_id=p_to_club_id then raise exception 'Invalid player club for this bid'; end if;
  if not private.can_manage_club(p_to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;
  select * into buyer from public.tournament_club_wallets where tournament_id=p_tournament_id and club_id=p_to_club_id for update; if not found then raise exception 'Buying club has no tournament wallet'; end if;
  select * into seller from public.tournament_club_wallets where tournament_id=p_tournament_id and club_id=tp.club_id; if not found then raise exception 'Selling club has no tournament wallet'; end if;
  select coalesce(sum(amount),0) into active_reserved from public.tournament_transfer_offers where tournament_id=p_tournament_id and to_club_id=p_to_club_id and status in ('submitted','seller_accepted','player_accepted');
  spend_cap:=floor((buyer.balance*s.max_spend_percent)/100.0)::bigint;
  if p_amount+active_reserved>greatest(0,spend_cap-s.minimum_reserve) or buyer.balance-buyer.reserved_balance-s.minimum_reserve<p_amount then raise exception 'Insufficient available Club Credits'; end if;
  linked_player_user:=coalesce(tp.user_id,tp.claimed_by_user_id::text);
  update public.tournament_club_wallets set reserved_balance=reserved_balance+p_amount,updated_at=now() where id=buyer.id;
  insert into public.tournament_transfer_offers(tournament_id,window_id,tournament_player_id,player_profile_id,player_user_id,player_name,from_club_id,from_team_id,to_club_id,to_team_id,amount,buyer_note,submitted_by,selling_club_status,player_consent_status)
  values(p_tournament_id,p_window_id,tp.id,tp.profile_id,linked_player_user,tp.display_name,tp.club_id,tp.team_id,p_to_club_id,buyer.team_id,p_amount,p_note,auth.uid(),case when s.selling_club_approval_required then 'pending' else 'waived' end,case when s.player_consent_required and linked_player_user is not null then 'pending' else 'waived' end)
  returning * into offer; return to_jsonb(offer)||jsonb_build_object('available_after_reserve',buyer.balance-(buyer.reserved_balance+p_amount));
end; $$;
