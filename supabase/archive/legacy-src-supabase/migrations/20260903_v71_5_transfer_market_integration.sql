-- SKOR Africa V71.5 — Transfer Market integration and negotiation

alter table public.tournament_transfer_offers
  add column if not exists counter_amount bigint,
  add column if not exists counter_note text,
  add column if not exists countered_by uuid,
  add column if not exists countered_at timestamptz,
  add column if not exists negotiation_status text not null default 'open',
  add column if not exists last_action_by text;

create table if not exists public.tournament_transfer_listings (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  window_id uuid references public.tournament_transfer_windows(id) on delete set null,
  tournament_player_id text not null,
  club_id text not null references public.clubs(id) on delete cascade,
  team_id text,
  listing_type text not null default 'transfer' check (listing_type in ('transfer','loan')),
  asking_price bigint not null default 0 check (asking_price >= 0),
  negotiable boolean not null default true,
  note text,
  status text not null default 'active' check (status in ('active','withdrawn','completed','expired')),
  listed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists tournament_transfer_listings_one_active_player_idx
  on public.tournament_transfer_listings(tournament_id,tournament_player_id)
  where status='active';
create index if not exists tournament_transfer_listings_market_idx
  on public.tournament_transfer_listings(tournament_id,status,listing_type,asking_price);

alter table public.tournament_transfer_listings enable row level security;
drop policy if exists transfer_listings_public_read on public.tournament_transfer_listings;
create policy transfer_listings_public_read on public.tournament_transfer_listings
  for select using (true);

create or replace function public.list_tournament_player_for_transfer_v1(
  p_tournament_id text,
  p_tournament_player_id text,
  p_listing_type text default 'transfer',
  p_asking_price bigint default 0,
  p_negotiable boolean default true,
  p_note text default null,
  p_window_id uuid default null
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare tp public.tournament_players%rowtype; s public.tournament_transfer_settings%rowtype; l public.tournament_transfer_listings%rowtype; lt text:=lower(trim(coalesce(p_listing_type,'transfer')));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=p_tournament_id and enabled=true;
  if not found then raise exception 'Transfer market is not enabled for this tournament'; end if;
  select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=p_tournament_id for update;
  if not found then raise exception 'Tournament player not found'; end if;
  if tp.club_id is null then raise exception 'Player has no current tournament club'; end if;
  if not private.can_manage_club(tp.club_id) and not private.current_user_is_admin() then raise exception 'Club manager permission required'; end if;
  if lower(coalesce(tp.status,tp.registration_status,'active')) in ('transferred_out','released','rejected','inactive') then raise exception 'Player is not currently transferable'; end if;
  if lt not in ('transfer','loan') then raise exception 'Listing type must be transfer or loan'; end if;
  if lt='loan' and not s.allow_loans then raise exception 'Loans are not enabled for this tournament'; end if;
  if coalesce(p_asking_price,0)<0 then raise exception 'Asking price cannot be negative'; end if;
  if p_window_id is not null and not exists(select 1 from public.tournament_transfer_windows w where w.id=p_window_id and w.tournament_id=p_tournament_id) then raise exception 'Transfer window not found'; end if;

  update public.tournament_transfer_listings set status='withdrawn',updated_at=now()
   where tournament_id=p_tournament_id and tournament_player_id=tp.id and status='active';
  insert into public.tournament_transfer_listings(tournament_id,window_id,tournament_player_id,club_id,team_id,listing_type,asking_price,negotiable,note,status,listed_by)
  values(p_tournament_id,p_window_id,tp.id,tp.club_id,tp.team_id,lt,coalesce(p_asking_price,0),coalesce(p_negotiable,true),p_note,'active',auth.uid()) returning * into l;
  return to_jsonb(l);
end; $$;
grant execute on function public.list_tournament_player_for_transfer_v1(text,text,text,bigint,boolean,text,uuid) to authenticated;

create or replace function public.withdraw_tournament_transfer_listing_v1(p_listing_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.tournament_transfer_listings%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into l from public.tournament_transfer_listings where id=p_listing_id for update;
  if not found then raise exception 'Transfer listing not found'; end if;
  if not private.can_manage_club(l.club_id) and not private.current_user_is_admin() then raise exception 'Club manager permission required'; end if;
  if l.status<>'active' then raise exception 'Listing is not active'; end if;
  update public.tournament_transfer_listings set status='withdrawn',updated_at=now() where id=l.id returning * into l;
  return to_jsonb(l);
end; $$;
grant execute on function public.withdraw_tournament_transfer_listing_v1(uuid) to authenticated;

create or replace function public.counter_tournament_transfer_bid_v1(p_offer_id uuid,p_amount bigint,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.status<>'submitted' then raise exception 'Only a new submitted bid can be countered'; end if;
  if not private.can_manage_club(o.from_club_id) and not private.current_user_is_admin() then raise exception 'Selling club manager permission required'; end if;
  if coalesce(p_amount,0)<=0 then raise exception 'Counteroffer must be greater than zero'; end if;
  update public.tournament_transfer_offers set
    status='seller_countered', selling_club_status='countered', counter_amount=p_amount,
    counter_note=p_note, countered_by=auth.uid(),countered_at=now(),negotiation_status='counter_pending_buyer',last_action_by='seller',updated_at=now()
  where id=o.id returning * into o;
  return to_jsonb(o);
end; $$;
grant execute on function public.counter_tournament_transfer_bid_v1(uuid,bigint,text) to authenticated;

create or replace function public.respond_tournament_transfer_counter_v1(p_offer_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype; s public.tournament_transfer_settings%rowtype; w public.tournament_club_wallets%rowtype; d text:=lower(trim(p_decision)); delta bigint; available bigint; spend_cap bigint; active_reserved bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.status<>'seller_countered' or o.counter_amount is null then raise exception 'Offer is not waiting for a buyer counteroffer decision'; end if;
  if not private.can_manage_club(o.to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;
  if d not in ('accept','decline') then raise exception 'Decision must be accept or decline'; end if;
  if d='decline' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status='buyer_declined_counter',negotiation_status='closed',last_action_by='buyer',updated_at=now() where id=o.id returning * into o;
    return to_jsonb(o);
  end if;

  select * into s from public.tournament_transfer_settings where tournament_id=o.tournament_id;
  select * into w from public.tournament_club_wallets where tournament_id=o.tournament_id and club_id=o.to_club_id for update;
  if not found then raise exception 'Buying club wallet not found'; end if;
  delta:=o.counter_amount-o.amount;
  available:=w.balance-w.reserved_balance-s.minimum_reserve;
  spend_cap:=floor((w.balance*s.max_spend_percent)/100.0)::bigint;
  select coalesce(sum(amount),0) into active_reserved from public.tournament_transfer_offers
   where tournament_id=o.tournament_id and to_club_id=o.to_club_id and id<>o.id and status in ('submitted','seller_countered','seller_accepted','player_accepted');
  if delta>0 and available<delta then raise exception 'Insufficient available Club Credits for counteroffer'; end if;
  if o.counter_amount+active_reserved>greatest(0,spend_cap-s.minimum_reserve) then raise exception 'Counteroffer exceeds tournament spending limit'; end if;
  update public.tournament_club_wallets set reserved_balance=greatest(0,reserved_balance+delta),updated_at=now() where id=w.id;
  update public.tournament_transfer_offers set
    amount=o.counter_amount,counter_amount=null,selling_club_status='accepted',
    status=case when s.player_consent_required then 'seller_accepted' else 'player_accepted' end,
    player_consent_status=case when s.player_consent_required then player_consent_status else 'waived' end,
    negotiation_status='agreed',last_action_by='buyer',updated_at=now()
  where id=o.id returning * into o;
  return to_jsonb(o);
end; $$;
grant execute on function public.respond_tournament_transfer_counter_v1(uuid,text) to authenticated;

create or replace function public.update_tournament_transfer_window_v1(
 p_window_id uuid,p_name text default null,p_opens_at timestamptz default null,p_closes_at timestamptz default null,p_status text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.tournament_transfer_windows%rowtype; ns text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into w from public.tournament_transfer_windows where id=p_window_id for update;
 if not found then raise exception 'Transfer window not found'; end if;
 if not private.can_manage_tournament(w.tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
 ns:=lower(trim(coalesce(p_status,w.status)));
 if ns not in ('scheduled','open','closed','cancelled') then raise exception 'Invalid transfer window status'; end if;
 if coalesce(p_closes_at,w.closes_at)<=coalesce(p_opens_at,w.opens_at) then raise exception 'Transfer window close time must be after opening'; end if;
 update public.tournament_transfer_windows set
   name=coalesce(nullif(trim(p_name),''),name), opens_at=coalesce(p_opens_at,opens_at), closes_at=coalesce(p_closes_at,closes_at), status=ns,updated_at=now()
 where id=w.id returning * into w;
 return to_jsonb(w);
end; $$;
grant execute on function public.update_tournament_transfer_window_v1(uuid,text,timestamptz,timestamptz,text) to authenticated;

-- Completed transfer closes an active listing for that registration.
create or replace function private.complete_tournament_transfer_listing_v1() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.tournament_transfer_listings set status='completed',updated_at=now()
 where tournament_id=new.tournament_id and tournament_player_id=new.old_tournament_player_id and status='active';
 return new;
end; $$;
drop trigger if exists complete_tournament_transfer_listing_v1 on public.tournament_player_transfer_history;
create trigger complete_tournament_transfer_listing_v1 after insert on public.tournament_player_transfer_history for each row execute function private.complete_tournament_transfer_listing_v1();

-- Public market view combines market value and listing information.
drop view if exists public.tournament_transfer_market_v1;
create view public.tournament_transfer_market_v1 as
select mv.*,l.id listing_id,l.listing_type,l.asking_price,l.negotiable,l.note listing_note,l.status listing_status,l.window_id,l.created_at listed_at,
       case when l.id is not null then 'transfer_listed' else 'approachable' end availability
from public.tournament_player_market_values mv
left join public.tournament_transfer_listings l on l.tournament_id=mv.tournament_id and l.tournament_player_id=mv.tournament_player_id and l.status='active';
grant select on public.tournament_transfer_market_v1 to anon,authenticated;

-- Safer withdrawal: allow buyer to withdraw a submitted bid or an unanswered seller counter.
create or replace function public.cancel_tournament_transfer_bid_v1(p_offer_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
 if not found then raise exception 'Transfer offer not found'; end if;
 if o.status not in ('submitted','seller_countered') then raise exception 'This transfer can no longer be withdrawn by the buying club'; end if;
 if not private.can_manage_club(o.to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;
 perform private.release_transfer_offer_reserve(o.id);
 update public.tournament_transfer_offers set status='cancelled',negotiation_status='closed',last_action_by='buyer',updated_at=now() where id=o.id returning * into o;
 return to_jsonb(o);
end; $$;
grant execute on function public.cancel_tournament_transfer_bid_v1(uuid) to authenticated;

-- Include countered offers when calculating live reserved exposure.
create or replace function private.release_transfer_offer_reserve(p_offer_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype;
begin
 select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
 if not found then return; end if;
 update public.tournament_club_wallets set reserved_balance=greatest(0,reserved_balance-o.amount),updated_at=now()
 where tournament_id=o.tournament_id and club_id=o.to_club_id;
end; $$;

-- Make transferred-out registrations explicitly ineligible in the matchday selector.
