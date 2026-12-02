-- SKOR Africa V71.4 — Tournament Transfer Economy V1
-- Competition-scoped club credits, transfer windows, bidding, consent, organizer approval and player history.

create table if not exists public.tournament_transfer_settings (
  tournament_id text primary key,
  enabled boolean not null default false,
  currency_name text not null default 'Club Credits',
  currency_code text not null default 'CC',
  starting_balance bigint not null default 1000 check (starting_balance >= 0),
  win_reward bigint not null default 100 check (win_reward >= 0),
  draw_reward bigint not null default 40 check (draw_reward >= 0),
  goal_reward bigint not null default 20 check (goal_reward >= 0),
  clean_sheet_reward bigint not null default 30 check (clean_sheet_reward >= 0),
  max_incoming_per_window integer not null default 3 check (max_incoming_per_window >= 0),
  max_outgoing_per_window integer not null default 3 check (max_outgoing_per_window >= 0),
  minimum_reserve bigint not null default 0 check (minimum_reserve >= 0),
  max_spend_percent numeric(5,2) not null default 100 check (max_spend_percent > 0 and max_spend_percent <= 100),
  player_consent_required boolean not null default true,
  selling_club_approval_required boolean not null default true,
  allow_loans boolean not null default false,
  allow_free_agents boolean not null default false,
  allow_paid_topups boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tournament_club_wallets (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  club_id text not null,
  team_id text,
  balance bigint not null default 0 check (balance >= 0),
  reserved_balance bigint not null default 0 check (reserved_balance >= 0 and reserved_balance <= balance),
  lifetime_earned bigint not null default 0 check (lifetime_earned >= 0),
  lifetime_spent bigint not null default 0 check (lifetime_spent >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tournament_id, club_id)
);

create table if not exists public.tournament_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  club_id text not null,
  wallet_id uuid references public.tournament_club_wallets(id) on delete cascade,
  entry_type text not null check (entry_type in ('starting_allocation','match_reward','transfer_income','transfer_spend','manual_adjustment')),
  amount bigint not null,
  balance_after bigint not null check (balance_after >= 0),
  source_type text,
  source_id text,
  reward_code text,
  description text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists tournament_credit_ledger_reward_once
  on public.tournament_credit_ledger(tournament_id,club_id,source_type,source_id,reward_code)
  where source_type is not null and source_id is not null and reward_code is not null;
create index if not exists tournament_credit_ledger_wallet_idx on public.tournament_credit_ledger(wallet_id,created_at desc);

create table if not exists public.tournament_transfer_windows (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  name text not null default 'Transfer Window',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','open','closed','cancelled')),
  max_incoming integer,
  max_outgoing integer,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index if not exists tournament_transfer_windows_tournament_idx on public.tournament_transfer_windows(tournament_id,opens_at desc);

create table if not exists public.tournament_transfer_offers (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  window_id uuid not null references public.tournament_transfer_windows(id) on delete cascade,
  tournament_player_id text not null,
  player_profile_id text,
  player_user_id text,
  player_name text not null,
  from_club_id text not null,
  from_team_id text,
  to_club_id text not null,
  to_team_id text,
  amount bigint not null check (amount > 0),
  status text not null default 'submitted' check (status in ('submitted','seller_accepted','seller_rejected','player_accepted','player_declined','organizer_approved','organizer_rejected','cancelled','completed')),
  selling_club_status text not null default 'pending' check (selling_club_status in ('pending','accepted','rejected','waived')),
  player_consent_status text not null default 'pending' check (player_consent_status in ('pending','accepted','declined','waived')),
  organizer_status text not null default 'pending' check (organizer_status in ('pending','approved','rejected')),
  buyer_note text,
  seller_note text,
  organizer_note text,
  submitted_by uuid,
  seller_reviewed_by uuid,
  seller_reviewed_at timestamptz,
  player_responded_by uuid,
  player_responded_at timestamptz,
  organizer_reviewed_by uuid,
  organizer_reviewed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_club_id <> to_club_id)
);
create index if not exists tournament_transfer_offers_tournament_idx on public.tournament_transfer_offers(tournament_id,created_at desc);
create index if not exists tournament_transfer_offers_clubs_idx on public.tournament_transfer_offers(tournament_id,from_club_id,to_club_id,status);

create table if not exists public.tournament_player_transfer_history (
  id uuid primary key default gen_random_uuid(),
  tournament_id text not null,
  transfer_offer_id uuid not null unique references public.tournament_transfer_offers(id) on delete restrict,
  player_profile_id text,
  player_user_id text,
  player_name text not null,
  old_tournament_player_id text not null,
  new_tournament_player_id text not null,
  from_club_id text not null,
  from_team_id text,
  to_club_id text not null,
  to_team_id text,
  transfer_value bigint not null,
  currency_code text not null default 'CC',
  effective_at timestamptz not null default now(),
  old_club_stats jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists tournament_player_transfer_history_player_idx on public.tournament_player_transfer_history(player_profile_id,tournament_id,effective_at desc);
create index if not exists tournament_player_transfer_history_clubs_idx on public.tournament_player_transfer_history(tournament_id,from_club_id,to_club_id,effective_at desc);

-- Tournament registration lifecycle audit fields. Historical stats remain on the old row.
alter table public.tournament_players add column if not exists transferred_out_at timestamptz;
alter table public.tournament_players add column if not exists transferred_to_club_id text;
alter table public.tournament_players add column if not exists transfer_offer_id uuid;
alter table public.tournament_players add column if not exists transfer_effective_at timestamptz;
alter table public.tournament_players add column if not exists previous_tournament_player_id text;

create or replace function private.transfer_wallet_apply(
  p_tournament_id text,
  p_club_id text,
  p_amount bigint,
  p_entry_type text,
  p_source_type text,
  p_source_id text,
  p_reward_code text,
  p_description text,
  p_actor uuid default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.tournament_club_wallets%rowtype;
  new_balance bigint;
begin
  select * into w from public.tournament_club_wallets
  where tournament_id=p_tournament_id and club_id=p_club_id for update;
  if not found then raise exception 'Tournament club wallet not found'; end if;
  new_balance := w.balance + p_amount;
  if new_balance < 0 then raise exception 'Insufficient Club Credits'; end if;
  if w.reserved_balance > new_balance then raise exception 'Reserved balance exceeds available balance'; end if;

  update public.tournament_club_wallets
  set balance=new_balance,
      lifetime_earned=lifetime_earned + case when p_amount > 0 then p_amount else 0 end,
      lifetime_spent=lifetime_spent + case when p_amount < 0 then -p_amount else 0 end,
      updated_at=now()
  where id=w.id;

  insert into public.tournament_credit_ledger(
    tournament_id,club_id,wallet_id,entry_type,amount,balance_after,source_type,source_id,reward_code,description,created_by
  ) values (
    p_tournament_id,p_club_id,w.id,p_entry_type,p_amount,new_balance,p_source_type,p_source_id,p_reward_code,p_description,p_actor
  ) on conflict do nothing;

  return new_balance;
end;
$$;

create or replace function public.initialize_tournament_transfer_economy_v1(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tournament_transfer_settings%rowtype;
  r record;
  w public.tournament_club_wallets%rowtype;
  created_count int := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  insert into public.tournament_transfer_settings(tournament_id,enabled,created_by)
  values(p_tournament_id,true,auth.uid())
  on conflict(tournament_id) do update set enabled=true,updated_at=now()
  returning * into s;

  for r in
    select distinct tr.club_id,tr.team_id
    from public.team_registrations tr
    where tr.tournament_id=p_tournament_id
      and tr.club_id is not null
      and lower(coalesce(tr.registration_status,tr.status,'')) in ('approved','active','registered','confirmed')
  loop
    insert into public.tournament_club_wallets(tournament_id,club_id,team_id,balance,lifetime_earned)
    values(p_tournament_id,r.club_id,r.team_id,s.starting_balance,s.starting_balance)
    on conflict(tournament_id,club_id) do update set team_id=coalesce(excluded.team_id,public.tournament_club_wallets.team_id),updated_at=now()
    returning * into w;

    insert into public.tournament_credit_ledger(
      tournament_id,club_id,wallet_id,entry_type,amount,balance_after,source_type,source_id,reward_code,description,created_by
    ) values(
      p_tournament_id,r.club_id,w.id,'starting_allocation',s.starting_balance,w.balance,'tournament',p_tournament_id,'starting_allocation','Tournament starting Club Credits',auth.uid()
    ) on conflict do nothing;
    created_count := created_count + 1;
  end loop;

  return jsonb_build_object('ok',true,'tournament_id',p_tournament_id,'wallets',created_count,'currency_code',s.currency_code);
end;
$$;

create or replace function public.create_tournament_transfer_window_v1(
  p_tournament_id text,
  p_name text,
  p_opens_at timestamptz,
  p_closes_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare w public.tournament_transfer_windows%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if p_closes_at <= p_opens_at then raise exception 'Transfer window close time must be after opening'; end if;
  insert into public.tournament_transfer_windows(tournament_id,name,opens_at,closes_at,status,created_by)
  values(p_tournament_id,coalesce(nullif(trim(p_name),''),'Transfer Window'),p_opens_at,p_closes_at,
    case when now() between p_opens_at and p_closes_at then 'open' when now()>p_closes_at then 'closed' else 'scheduled' end,auth.uid())
  returning * into w;
  return to_jsonb(w);
end;
$$;

create or replace function public.place_tournament_transfer_bid_v1(
  p_tournament_id text,
  p_window_id uuid,
  p_tournament_player_id text,
  p_to_club_id text,
  p_amount bigint,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.tournament_transfer_settings%rowtype;
  win public.tournament_transfer_windows%rowtype;
  tp public.tournament_players%rowtype;
  buyer public.tournament_club_wallets%rowtype;
  seller public.tournament_club_wallets%rowtype;
  offer public.tournament_transfer_offers%rowtype;
  active_reserved bigint;
  spend_cap bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=p_tournament_id and enabled=true;
  if not found then raise exception 'Transfer market is not enabled for this tournament'; end if;
  select * into win from public.tournament_transfer_windows where id=p_window_id and tournament_id=p_tournament_id for update;
  if not found then raise exception 'Transfer window not found'; end if;
  if not (now() between win.opens_at and win.closes_at) or win.status in ('closed','cancelled') then raise exception 'Transfer window is not open'; end if;
  if p_amount <= 0 then raise exception 'Bid must be greater than zero'; end if;

  select * into tp from public.tournament_players where id=p_tournament_player_id and tournament_id=p_tournament_id for update;
  if not found then raise exception 'Tournament player not found'; end if;
  if lower(coalesce(tp.status,tp.registration_status,'')) in ('transferred_out','released','rejected','inactive') then raise exception 'Player is not currently transferable'; end if;
  if tp.club_id is null then raise exception 'Player has no current tournament club'; end if;
  if tp.club_id=p_to_club_id then raise exception 'Player is already registered to this club'; end if;
  if not private.can_manage_club(p_to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if;

  select * into buyer from public.tournament_club_wallets where tournament_id=p_tournament_id and club_id=p_to_club_id for update;
  if not found then raise exception 'Buying club has no tournament wallet'; end if;
  select * into seller from public.tournament_club_wallets where tournament_id=p_tournament_id and club_id=tp.club_id;
  if not found then raise exception 'Selling club has no tournament wallet'; end if;

  select coalesce(sum(amount),0) into active_reserved from public.tournament_transfer_offers
  where tournament_id=p_tournament_id and to_club_id=p_to_club_id
    and status in ('submitted','seller_accepted','player_accepted');
  spend_cap := floor((buyer.balance * s.max_spend_percent)/100.0)::bigint;
  if p_amount + active_reserved > greatest(0,spend_cap-s.minimum_reserve) then raise exception 'Bid exceeds available transfer budget'; end if;
  if buyer.balance-buyer.reserved_balance-s.minimum_reserve < p_amount then raise exception 'Insufficient available Club Credits'; end if;

  update public.tournament_club_wallets set reserved_balance=reserved_balance+p_amount,updated_at=now() where id=buyer.id;

  insert into public.tournament_transfer_offers(
    tournament_id,window_id,tournament_player_id,player_profile_id,player_user_id,player_name,
    from_club_id,from_team_id,to_club_id,to_team_id,amount,buyer_note,submitted_by,
    selling_club_status,player_consent_status
  ) values(
    p_tournament_id,p_window_id,tp.id,tp.profile_id,coalesce(tp.user_id,tp.claimed_by_user_id::text),tp.display_name,
    tp.club_id,tp.team_id,p_to_club_id,buyer.team_id,p_amount,p_note,auth.uid(),
    case when s.selling_club_approval_required then 'pending' else 'waived' end,
    case when s.player_consent_required then 'pending' else 'waived' end
  ) returning * into offer;

  return to_jsonb(offer) || jsonb_build_object('available_after_reserve',buyer.balance-(buyer.reserved_balance+p_amount));
end;
$$;

create or replace function private.release_transfer_offer_reserve(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare o public.tournament_transfer_offers%rowtype;
begin
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then return; end if;
  update public.tournament_club_wallets
  set reserved_balance=greatest(0,reserved_balance-o.amount),updated_at=now()
  where tournament_id=o.tournament_id and club_id=o.to_club_id;
end;
$$;

create or replace function public.review_tournament_transfer_bid_v1(p_offer_id uuid,p_decision text,p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare o public.tournament_transfer_offers%rowtype; s public.tournament_transfer_settings%rowtype; d text:=lower(trim(p_decision));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.status <> 'submitted' then raise exception 'Offer is not awaiting selling club review'; end if;
  if not private.can_manage_club(o.from_club_id) and not private.current_user_is_admin() then raise exception 'Selling club manager permission required'; end if;
  if d not in ('accept','reject') then raise exception 'Decision must be accept or reject'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=o.tournament_id;
  if d='reject' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status='seller_rejected',selling_club_status='rejected',seller_note=p_note,seller_reviewed_by=auth.uid(),seller_reviewed_at=now(),updated_at=now() where id=o.id returning * into o;
  else
    update public.tournament_transfer_offers set status=case when s.player_consent_required then 'seller_accepted' else 'player_accepted' end,selling_club_status='accepted',seller_note=p_note,seller_reviewed_by=auth.uid(),seller_reviewed_at=now(),updated_at=now() where id=o.id returning * into o;
  end if;
  return to_jsonb(o);
end;
$$;

create or replace function public.respond_tournament_transfer_player_v1(p_offer_id uuid,p_decision text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare o public.tournament_transfer_offers%rowtype; d text:=lower(trim(p_decision));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if o.selling_club_status not in ('accepted','waived') then raise exception 'Selling club has not accepted this offer'; end if;
  if o.player_consent_status <> 'pending' then raise exception 'Player consent already recorded'; end if;
  if coalesce(o.player_user_id,'') <> auth.uid()::text and not private.current_user_is_admin() then raise exception 'Only the linked player can respond'; end if;
  if d not in ('accept','decline') then raise exception 'Decision must be accept or decline'; end if;
  if d='decline' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status='player_declined',player_consent_status='declined',player_responded_by=auth.uid(),player_responded_at=now(),updated_at=now() where id=o.id returning * into o;
  else
    update public.tournament_transfer_offers set status='player_accepted',player_consent_status='accepted',player_responded_by=auth.uid(),player_responded_at=now(),updated_at=now() where id=o.id returning * into o;
  end if;
  return to_jsonb(o);
end;
$$;

create or replace function public.organizer_approve_tournament_transfer_v1(p_offer_id uuid,p_decision text,p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  o public.tournament_transfer_offers%rowtype;
  s public.tournament_transfer_settings%rowtype;
  oldp public.tournament_players%rowtype;
  newp public.tournament_players%rowtype;
  buyer public.tournament_club_wallets%rowtype;
  seller public.tournament_club_wallets%rowtype;
  d text:=lower(trim(p_decision));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into o from public.tournament_transfer_offers where id=p_offer_id for update;
  if not found then raise exception 'Transfer offer not found'; end if;
  if not private.can_manage_tournament(o.tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  if d not in ('approve','reject') then raise exception 'Decision must be approve or reject'; end if;
  if o.organizer_status <> 'pending' then raise exception 'Organizer has already reviewed this offer'; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=o.tournament_id;

  if d='reject' then
    perform private.release_transfer_offer_reserve(o.id);
    update public.tournament_transfer_offers set status='organizer_rejected',organizer_status='rejected',organizer_note=p_note,organizer_reviewed_by=auth.uid(),organizer_reviewed_at=now(),updated_at=now() where id=o.id returning * into o;
    return to_jsonb(o);
  end if;

  if o.selling_club_status not in ('accepted','waived') then raise exception 'Selling club approval is required'; end if;
  if o.player_consent_status not in ('accepted','waived') then raise exception 'Player consent is required'; end if;

  select * into buyer from public.tournament_club_wallets where tournament_id=o.tournament_id and club_id=o.to_club_id for update;
  select * into seller from public.tournament_club_wallets where tournament_id=o.tournament_id and club_id=o.from_club_id for update;
  if buyer.reserved_balance < o.amount or buyer.balance < o.amount then raise exception 'Buying club no longer has reserved funds'; end if;

  select * into oldp from public.tournament_players where id=o.tournament_player_id for update;
  if not found then raise exception 'Original tournament registration not found'; end if;
  if oldp.club_id <> o.from_club_id then raise exception 'Player club changed after bid submission'; end if;
  if lower(coalesce(oldp.status,oldp.registration_status,''))='transferred_out' then raise exception 'Player has already transferred'; end if;

  update public.tournament_club_wallets set reserved_balance=reserved_balance-o.amount,updated_at=now() where id=buyer.id;
  perform private.transfer_wallet_apply(o.tournament_id,o.to_club_id,-o.amount,'transfer_spend','transfer',o.id::text,'buyer_spend','Transfer fee for '||o.player_name,auth.uid());
  perform private.transfer_wallet_apply(o.tournament_id,o.from_club_id,o.amount,'transfer_income','transfer',o.id::text,'seller_income','Transfer income for '||o.player_name,auth.uid());

  update public.tournament_players
  set status='transferred_out',registration_status='transferred_out',transferred_out_at=now(),transferred_to_club_id=o.to_club_id,transfer_offer_id=o.id,transfer_effective_at=now()
  where id=oldp.id;

  insert into public.tournament_players(
    tournament_id,season_id,team_id,profile_id,display_name,jersey_number,position,
    height_cm,dominant_hand,nationality,player_email,player_phone,claim_status,claimed_by_user_id,
    photo_url,sport_person_id,identity_status,identity_confidence,identity_resolution_method,identity_resolved_at,
    club_id,team_player_id,competition_id,user_id,status,registration_status,source,
    transfer_offer_id,transfer_effective_at,previous_tournament_player_id
  ) values(
    oldp.tournament_id,oldp.season_id,coalesce(o.to_team_id,buyer.team_id),oldp.profile_id,oldp.display_name,oldp.jersey_number,oldp.position,
    oldp.height_cm,oldp.dominant_hand,oldp.nationality,oldp.player_email,oldp.player_phone,oldp.claim_status,oldp.claimed_by_user_id,
    oldp.photo_url,oldp.sport_person_id,oldp.identity_status,oldp.identity_confidence,'tournament_transfer',now(),
    o.to_club_id,oldp.team_player_id,oldp.competition_id,oldp.user_id,'active','approved','tournament_transfer',
    o.id,now(),oldp.id
  ) returning * into newp;

  insert into public.tournament_player_transfer_history(
    tournament_id,transfer_offer_id,player_profile_id,player_user_id,player_name,old_tournament_player_id,new_tournament_player_id,
    from_club_id,from_team_id,to_club_id,to_team_id,transfer_value,currency_code,effective_at,old_club_stats,created_by
  ) values(
    o.tournament_id,o.id,o.player_profile_id,o.player_user_id,o.player_name,oldp.id,newp.id,
    o.from_club_id,o.from_team_id,o.to_club_id,newp.team_id,o.amount,s.currency_code,now(),
    jsonb_build_object('appearances',coalesce(oldp.appearances,0),'goals',coalesce(oldp.goals,0),'assists',coalesce(oldp.assists,0),'yellow_cards',coalesce(oldp.yellow_cards,0),'red_cards',coalesce(oldp.red_cards,0),'motm_awards',coalesce(oldp.motm_awards,0),'avg_rating',coalesce(oldp.avg_rating,0)),auth.uid()
  );

  update public.tournament_transfer_offers
  set status='completed',organizer_status='approved',organizer_note=p_note,organizer_reviewed_by=auth.uid(),organizer_reviewed_at=now(),completed_at=now(),updated_at=now(),to_team_id=newp.team_id
  where id=o.id returning * into o;

  return to_jsonb(o) || jsonb_build_object('new_tournament_player_id',newp.id);
end;
$$;

create or replace function private.award_tournament_match_credits_v1(p_match_id text)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  m public.matches%rowtype;
  s public.tournament_transfer_settings%rowtype;
  hc text; ac text;
  result_code text;
  amt bigint;
  rec record;
begin
  select * into m from public.matches where id=p_match_id;
  if not found or m.tournament_id is null or lower(coalesce(m.status,'')) not in ('completed','finished','ended','closed') then return; end if;
  select * into s from public.tournament_transfer_settings where tournament_id=m.tournament_id and enabled=true;
  if not found then return; end if;
  select club_id into hc from public.teams where id=m.home_team_id limit 1;
  select club_id into ac from public.teams where id=m.away_team_id limit 1;
  if hc is null then select club_id into hc from public.team_registrations where tournament_id=m.tournament_id and team_id=m.home_team_id limit 1; end if;
  if ac is null then select club_id into ac from public.team_registrations where tournament_id=m.tournament_id and team_id=m.away_team_id limit 1; end if;
  if hc is null or ac is null then return; end if;

  -- ensure wallets exist with starting allocation if a club was registered after economy initialization
  for rec in select hc club_id,m.home_team_id team_id union all select ac,m.away_team_id loop
    if not exists(select 1 from public.tournament_club_wallets where tournament_id=m.tournament_id and club_id=rec.club_id) then
      insert into public.tournament_club_wallets(tournament_id,club_id,team_id,balance,lifetime_earned) values(m.tournament_id,rec.club_id,rec.team_id,s.starting_balance,s.starting_balance) on conflict do nothing;
      insert into public.tournament_credit_ledger(tournament_id,club_id,wallet_id,entry_type,amount,balance_after,source_type,source_id,reward_code,description)
      select m.tournament_id,rec.club_id,w.id,'starting_allocation',s.starting_balance,w.balance,'tournament',m.tournament_id,'starting_allocation','Tournament starting Club Credits'
      from public.tournament_club_wallets w where w.tournament_id=m.tournament_id and w.club_id=rec.club_id
      on conflict do nothing;
    end if;
  end loop;

  if coalesce(m.home_score,0)>coalesce(m.away_score,0) then
    perform private.transfer_wallet_apply(m.tournament_id,hc,s.win_reward,'match_reward','match',m.id,'win','Win reward',null);
  elsif coalesce(m.away_score,0)>coalesce(m.home_score,0) then
    perform private.transfer_wallet_apply(m.tournament_id,ac,s.win_reward,'match_reward','match',m.id,'win','Win reward',null);
  else
    perform private.transfer_wallet_apply(m.tournament_id,hc,s.draw_reward,'match_reward','match',m.id,'draw','Draw reward',null);
    perform private.transfer_wallet_apply(m.tournament_id,ac,s.draw_reward,'match_reward','match',m.id,'draw','Draw reward',null);
  end if;

  if coalesce(m.home_score,0)>0 and s.goal_reward>0 then
    perform private.transfer_wallet_apply(m.tournament_id,hc,s.goal_reward*coalesce(m.home_score,0),'match_reward','match',m.id,'goals','Goal rewards x'||coalesce(m.home_score,0),null);
  end if;
  if coalesce(m.away_score,0)>0 and s.goal_reward>0 then
    perform private.transfer_wallet_apply(m.tournament_id,ac,s.goal_reward*coalesce(m.away_score,0),'match_reward','match',m.id,'goals','Goal rewards x'||coalesce(m.away_score,0),null);
  end if;
  if coalesce(m.away_score,0)=0 and s.clean_sheet_reward>0 then
    perform private.transfer_wallet_apply(m.tournament_id,hc,s.clean_sheet_reward,'match_reward','match',m.id,'clean_sheet','Clean sheet reward',null);
  end if;
  if coalesce(m.home_score,0)=0 and s.clean_sheet_reward>0 then
    perform private.transfer_wallet_apply(m.tournament_id,ac,s.clean_sheet_reward,'match_reward','match',m.id,'clean_sheet','Clean sheet reward',null);
  end if;
end;
$$;

create or replace function public.sync_tournament_transfer_rewards_v1(p_tournament_id text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare r record; n int:=0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_tournament(p_tournament_id) and not private.current_user_is_admin() then raise exception 'Organizer permission required'; end if;
  for r in select id from public.matches where tournament_id=p_tournament_id and lower(coalesce(status,'')) in ('completed','finished','ended','closed') loop
    perform private.award_tournament_match_credits_v1(r.id); n:=n+1;
  end loop;
  return jsonb_build_object('ok',true,'matches_scanned',n);
end;
$$;

create or replace function private.tournament_transfer_match_reward_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if lower(coalesce(new.status,'')) in ('completed','finished','ended','closed')
     and lower(coalesce(old.status,'')) not in ('completed','finished','ended','closed') then
    perform private.award_tournament_match_credits_v1(new.id);
  end if;
  return new;
end; $$;

drop trigger if exists tournament_transfer_match_reward_after_complete on public.matches;
create trigger tournament_transfer_match_reward_after_complete
after update of status on public.matches
for each row execute function private.tournament_transfer_match_reward_trigger();

create or replace view public.tournament_player_market_values as
select
  tp.tournament_id,
  tp.id as tournament_player_id,
  tp.profile_id,
  tp.user_id,
  tp.club_id,
  tp.team_id,
  tp.display_name,
  greatest(100,
    100
    + coalesce(tp.appearances,0)*15
    + coalesce(tp.goals,0)*80
    + coalesce(tp.assists,0)*50
    + coalesce(tp.motm_awards,0)*60
    + floor(coalesce(tp.avg_rating,0)*20)::bigint
    - coalesce(tp.red_cards,0)*40
    - coalesce(tp.yellow_cards,0)*10
  )::bigint as market_value
from public.tournament_players tp
where lower(coalesce(tp.status,tp.registration_status,'active')) not in ('transferred_out','released','rejected','inactive');

-- Read policies. Writes are through guarded RPCs.
alter table public.tournament_transfer_settings enable row level security;
alter table public.tournament_club_wallets enable row level security;
alter table public.tournament_credit_ledger enable row level security;
alter table public.tournament_transfer_windows enable row level security;
alter table public.tournament_transfer_offers enable row level security;
alter table public.tournament_player_transfer_history enable row level security;

drop policy if exists transfer_settings_public_read on public.tournament_transfer_settings;
create policy transfer_settings_public_read on public.tournament_transfer_settings for select using (enabled=true or private.can_manage_tournament(tournament_id) or private.current_user_is_admin());
drop policy if exists transfer_wallets_tournament_read on public.tournament_club_wallets;
create policy transfer_wallets_tournament_read on public.tournament_club_wallets for select using (true);
drop policy if exists transfer_ledger_tournament_read on public.tournament_credit_ledger;
create policy transfer_ledger_tournament_read on public.tournament_credit_ledger for select using (true);
drop policy if exists transfer_windows_public_read on public.tournament_transfer_windows;
create policy transfer_windows_public_read on public.tournament_transfer_windows for select using (true);
drop policy if exists transfer_offers_public_read on public.tournament_transfer_offers;
create policy transfer_offers_public_read on public.tournament_transfer_offers for select using (true);
drop policy if exists transfer_history_public_read on public.tournament_player_transfer_history;
create policy transfer_history_public_read on public.tournament_player_transfer_history for select using (true);

grant select on public.tournament_transfer_settings,public.tournament_club_wallets,public.tournament_credit_ledger,public.tournament_transfer_windows,public.tournament_transfer_offers,public.tournament_player_transfer_history,public.tournament_player_market_values to anon,authenticated;
grant execute on function public.initialize_tournament_transfer_economy_v1(text) to authenticated;
grant execute on function public.create_tournament_transfer_window_v1(text,text,timestamptz,timestamptz) to authenticated;
grant execute on function public.place_tournament_transfer_bid_v1(text,uuid,text,text,bigint,text) to authenticated;
grant execute on function public.review_tournament_transfer_bid_v1(uuid,text,text) to authenticated;
grant execute on function public.respond_tournament_transfer_player_v1(uuid,text) to authenticated;
grant execute on function public.organizer_approve_tournament_transfer_v1(uuid,text,text) to authenticated;
grant execute on function public.sync_tournament_transfer_rewards_v1(text) to authenticated;
